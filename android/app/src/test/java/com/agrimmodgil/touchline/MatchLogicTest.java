package com.agrimmodgil.touchline;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.content.Intent;
import android.net.Uri;
import android.provider.CalendarContract;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

/** The native decisions that have no browser counterpart to catch a mistake. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk=35)
public class MatchLogicTest {
    private static JSONObject team(String id,String name,int score,String goals) throws Exception {
        return new JSONObject().put("id",id).put("name",name).put("score",score).put("goals",new JSONArray(goals));
    }

    private static JSONObject match(String period,int clock,int home,int away) throws Exception {
        return new JSONObject().put("matchId","2645380").put("competitionId","8").put("seasonId",BuildConfig.SEASON_ID)
            .put("period",period).put("clock",clock)
            .put("homeTeam",team("2","Leeds",home,"[]")).put("awayTeam",team("11","Everton",away,"[]"));
    }

    private static JSONObject event(String type,String team,String player,int minutes,int seconds,String period) throws Exception {
        return new JSONObject().put("eventType",type).put("teamId",team).put("playerId",player)
            .put("minutes",minutes).put("seconds",seconds).put("periodId",period);
    }

    @Test public void scoreboardShowsStoppageTimeAndHidesScoresBeforeKickoff() throws Exception {
        assertEquals("45+2′",new MatchBoard("2645380",match("FirstHalf",47,1,0)).clock);
        assertEquals("47′",new MatchBoard("2645380",match("SecondHalf",47,1,0)).clock);
        assertEquals("90+4′",new MatchBoard("2645380",match("SecondHalf",94,1,0)).clock);
        assertEquals("Leeds 1 – 0 Everton",new MatchBoard("2645380",match("FullTime",90,1,0)).title());
        assertEquals("Leeds vs Everton",new MatchBoard("2645380",match("PreMatch",0,0,0)).title());
    }

    @Test(expected=IllegalArgumentException.class)
    public void scoreboardRejectsAnotherFixture() throws Exception {
        new MatchBoard("2645381",match("FirstHalf",10,0,0));
    }

    @Test(expected=IllegalArgumentException.class)
    public void scoreboardRejectsAnotherSeason() throws Exception {
        new MatchBoard("2645380",match("FirstHalf",10,0,0).put("seasonId","1999"));
    }

    @Test public void goalsMatchByPlayerHalfAndMinute() throws Exception {
        JSONObject ledger=new JSONObject()
            .put("homeTeam",team("2","Leeds",2,"[{playerId:'7',period:'FirstHalf',goalType:'Goal',time:12},"+
                "{playerId:'7',period:'SecondHalf',goalType:'Goal',time:74}]"))
            .put("awayTeam",team("11","Everton",0,"[]"));
        // 74:00 exactly is the 74th minute. 73:20 is as well.
        assertEquals(74,MatchBoard.findGoal(ledger,event("GOAL","2","7",74,0,"2")).getInt("time"));
        assertEquals(74,MatchBoard.findGoal(ledger,event("GOAL","2","7",73,20,"2")).getInt("time"));
        assertEquals(12,MatchBoard.findGoal(ledger,event("GOAL","2","7",11,5,"1")).getInt("time"));
        assertNull(MatchBoard.findGoal(ledger,event("GOAL","2","9",73,20,"2")));
        assertNull(MatchBoard.findGoal(ledger,event("GOAL","11","7",73,20,"2")));
    }

    @Test public void ownGoalsAreFoundOnTheOpponentsSide() throws Exception {
        JSONObject ledger=new JSONObject()
            .put("homeTeam",team("2","Leeds",1,"[{playerId:'5',period:'FirstHalf',goalType:'Own',time:30}]"))
            .put("awayTeam",team("11","Everton",0,"[]"));
        assertNotNull(MatchBoard.findGoal(ledger,event("OWN_GOAL","11","5",29,10,"1")));
        assertNull(MatchBoard.findGoal(ledger,event("GOAL","2","5",29,10,"1")));
    }

    @Test public void aLateAlertShowsTheScoreAtThatGoal() throws Exception {
        JSONObject ledger=new JSONObject()
            .put("homeTeam",team("2","Leeds",2,"[{timestamp:'20270101T201000+0000'},{timestamp:'20270101T205000+0000'}]"))
            .put("awayTeam",team("11","Everton",1,"[{timestamp:'20270101T203000+0000'}]"));
        MatchBoard live=new MatchBoard("2645380",match("SecondHalf",60,2,1));
        assertEquals("Leeds 1 – 1 Everton",
            live.atGoal(ledger,new JSONObject().put("timestamp","20270101T203000+0000")).title());
        assertEquals("Leeds 2 – 1 Everton",live.atGoal(ledger,new JSONObject()).title());
    }

    // The same saved page and expected events are checked against dist/leagues.js in test_results.js.
    private static JSONObject leaguePage() throws Exception {
        try (java.io.InputStream in=MatchLogicTest.class.getResourceAsStream("/league-page.json")) {
            return new JSONObject(new String(in.readAllBytes(),java.nio.charset.StandardCharsets.UTF_8));
        }
    }

    @Test public void otherLeaguesGiveTheSameEventsAsTheWebsite() throws Exception {
        JSONObject page=leaguePage();
        JSONArray expected=page.getJSONArray("expected"),events=LeaguePage.timeline(page);
        java.util.List<String> want=new java.util.ArrayList<>(),found=new java.util.ArrayList<>();
        for (int i=0;i<expected.length();i++)
            if (!expected.getString(i).startsWith("YELLOW_CARD")) want.add(expected.getString(i)); // Never an alert.
        for (int i=0;i<events.length();i++) {
            JSONObject e=events.getJSONObject(i);
            found.add(String.join("|",e.getString("eventType"),e.optString("teamId"),e.optString("playerId"),e.optString("playerName"),
                e.optString("minutes"),e.optString("periodId"),java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'")
                    .withZone(java.time.ZoneOffset.UTC).format(java.time.Instant.parse(e.getString("isoTimestampUtc")))));
        }
        java.util.Comparator<String> byTime=java.util.Comparator.comparing(row->row.substring(row.lastIndexOf('|')));
        found.sort(byTime);
        assertEquals(want,found);
    }

    @Test public void otherLeaguesFillTheScoreboardAndGoalCards() throws Exception {
        JSONObject page=leaguePage();
        MatchBoard board=new MatchBoard("5868133",LeaguePage.board(page));
        assertEquals("FT",board.clock);
        assertEquals("Barcelona 3 – 2 Villarreal",board.title());
        JSONObject ledger=LeaguePage.goals(page),events=new JSONObject();
        JSONArray timeline=LeaguePage.timeline(page);
        for (int i=0;i<timeline.length();i++) events.put(timeline.getJSONObject(i).getString("eventType"),timeline.getJSONObject(i));
        JSONObject goal=MatchBoard.findGoal(ledger,events.getJSONObject("GOAL"));
        assertEquals("Lamine Yamal",goal.getString("assistName"));
        assertEquals("Barcelona 2 – 2 Villarreal",board.atGoal(ledger,goal).title());
        JSONObject own=MatchBoard.findGoal(ledger,events.getJSONObject("OWN_GOAL"));
        assertEquals(67,own.getInt("time"));
        assertEquals("Barcelona 3 – 2 Villarreal",board.atGoal(ledger,own).title());
    }

    @Test public void otherLeaguesLiveClockFollowsEachHalf() throws Exception {
        JSONObject page=leaguePage(),status=page.getJSONObject("header").getJSONObject("status"),halves=status.getJSONObject("halfs");
        status.put("finished",false).put("liveTime",new JSONObject().put("short","90+2’"));
        assertEquals("SecondHalf",LeaguePage.period(page));
        assertEquals(90,LeaguePage.board(page).getInt("clock"));
        halves.put("secondHalfStarted","");
        assertEquals("HalfTime",LeaguePage.period(page));
        halves.put("firstHalfEnded","");
        assertEquals("FirstHalf",LeaguePage.period(page));
        status.put("started",false);
        assertEquals("PreMatch",LeaguePage.period(page));
        assertEquals("Barcelona vs Villarreal",new MatchBoard("5868133",LeaguePage.board(page)).title());
    }

    @Test public void otherLeaguesPagesAreDatedByTheirClock() throws Exception {
        JSONObject page=leaguePage(),status=page.getJSONObject("header").getJSONObject("status"),halves=status.getJSONObject("halfs");
        assertEquals(java.time.Instant.parse("2026-11-22T15:00:34Z").toEpochMilli(),LeaguePage.written(page));
        status.put("finished",false).put("liveTime",new JSONObject().put("short","67’").put("long","66:30"));
        assertEquals(java.time.Instant.parse("2026-11-22T14:31:24Z").toEpochMilli(),LeaguePage.written(page));
        halves.put("secondHalfStarted","");
        assertEquals(java.time.Instant.parse("2026-11-22T13:51:34Z").toEpochMilli(),LeaguePage.written(page));
        halves.put("firstHalfEnded","");
        status.getJSONObject("liveTime").put("long","5:39");
        assertEquals(java.time.Instant.parse("2026-11-22T13:08:51Z").toEpochMilli(),LeaguePage.written(page));
        status.put("started",false);
        assertEquals(0L,LeaguePage.written(page));
    }

    @Test public void otherLeaguesPagesAreReadWhenFotMobRenewsThem() {
        assertEquals(401000L,LeaguePage.freshUntil("public, max-age=600, s-maxage=600","200",1000L));
        assertEquals(601000L,LeaguePage.freshUntil("public, max-age=600",null,1000L));
        assertEquals(0L,LeaguePage.freshUntil("public, max-age=600","700",1000L));
        assertEquals(0L,LeaguePage.freshUntil(null,null,1000L));
        long kickoff=10000000L;
        assertFalse(LeaguePage.quiet(kickoff,kickoff-600001L));
        assertTrue(LeaguePage.quiet(kickoff,kickoff-600000L));
        assertTrue(LeaguePage.quiet(kickoff,kickoff+119999L));
        assertFalse(LeaguePage.quiet(kickoff,kickoff+120000L));
    }

    @Test public void otherLeaguesLineupsWaitForConfirmation() throws Exception {
        JSONObject page=leaguePage(),watch=new JSONObject().put("8634","Barcelona").put("10205","Villarreal");
        JSONObject sheets=LeaguePage.sheets(page);
        assertTrue(MatchAlerts.completeSheet(sheets.getJSONObject("home_team"),watch));
        assertTrue(MatchAlerts.completeSheet(sheets.getJSONObject("away_team"),watch));
        page.getJSONObject("content").getJSONObject("lineup").put("lineupType","predicted");
        assertFalse(LeaguePage.sheets(page).has("home_team"));
    }

    private static JSONObject sheet(String formation,String rows,int players) throws Exception {
        JSONArray squad=new JSONArray();
        for (int i=1;i<=players;i++) squad.put(new JSONObject().put("id",String.valueOf(i)).put("lastName","Player "+i));
        return new JSONObject().put("teamId","2").put("players",squad)
            .put("formation",new JSONObject().put("formation",formation).put("lineup",new JSONArray(rows)));
    }

    @Test public void lineupAlertsNeedElevenListedStartersInTheStatedShape() throws Exception {
        JSONObject watch=new JSONObject().put("2","Leeds");
        String rows="[[1],[2,3,4,5],[6,7,8],[9,10,11]]";
        assertTrue(MatchAlerts.completeSheet(sheet("4-3-3",rows,20),watch));
        assertFalse(MatchAlerts.completeSheet(null,watch));
        assertFalse(MatchAlerts.completeSheet(sheet("4-4-2",rows,20),watch));
        assertFalse(MatchAlerts.completeSheet(sheet("4-3-3",rows,10),watch));
        assertFalse(MatchAlerts.completeSheet(sheet("4-3-3","[[1],[2,3,4,5],[6,7,8],[9,10,10]]",20),watch));
        assertFalse(MatchAlerts.completeSheet(sheet("4-3-3",rows,20),new JSONObject().put("11","Everton")));
    }

    @Test public void calendarEventUsesTheExactKickoffAndRejectsBadLinks() {
        long now=1_798_000_000_000L,start=now+86400000L;
        String link="touchline-calendar://kickoff?home=Leeds&away=Everton&start="+start;
        Intent event=ScoutingActivity.kickoffEvent(Uri.parse(link+"&venue=Elland%20Road&provisional=1"),now);
        assertEquals("Leeds vs Everton",event.getStringExtra(CalendarContract.Events.TITLE));
        assertEquals(start,event.getLongExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME,0));
        assertEquals(start+2*60*60*1000L,event.getLongExtra(CalendarContract.EXTRA_EVENT_END_TIME,0));
        assertEquals("Elland Road",event.getStringExtra(CalendarContract.Events.EVENT_LOCATION));
        assertTrue(event.getStringExtra(CalendarContract.Events.DESCRIPTION).contains("Provisional"));
        assertNull(ScoutingActivity.kickoffEvent(Uri.parse(link),start));
        assertNull(ScoutingActivity.kickoffEvent(Uri.parse("touchline-calendar://kickoff?home=Leeds&start="+start),now));
        assertNull(ScoutingActivity.kickoffEvent(Uri.parse("touchline-calendar://kickoff?home=Leeds&away=Everton&start=soon"),now));
        assertNull(ScoutingActivity.kickoffEvent(Uri.parse("https://kickoff/?home=Leeds&away=Everton&start="+start),now));
    }
}
