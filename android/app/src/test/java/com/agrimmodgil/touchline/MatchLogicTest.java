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

    // The same readings and steps are checked against dist/live-alerts.js in test_results.js.
    @Test public void quickScoresGiveTheSameStepsAsTheWebsite() throws Exception {
        JSONArray cases;
        try (java.io.InputStream in=MatchLogicTest.class.getResourceAsStream("/score-steps.json")) {
            cases=new JSONArray(new String(in.readAllBytes(),java.nio.charset.StandardCharsets.UTF_8));
        }
        long kickoff=1_798_000_000_000L;
        for (int i=0;i<cases.length();i++) {
            JSONObject test=cases.getJSONObject(i),state=new JSONObject();
            JSONArray readings=test.getJSONArray("readings");
            for (int j=0;j<readings.length();j++) {
                JSONObject reading=readings.getJSONObject(j);
                JSONArray scores=reading.getJSONArray("scores");
                long at=kickoff+(long)(reading.getDouble("minute")*60000);
                QuickScores.Row row=new QuickScores.Row(scores.getInt(0),scores.getInt(1),
                    reading.isNull("period")?"":reading.getString("period"),0,at,at);
                long since=kickoff+test.getLong("followed")*60000L;
                String name=test.getString("name")+" at "+reading.getDouble("minute");
                assertEquals(name,reading.getJSONArray("steps").toString(),
                    new JSONArray(QuickScores.step(state,row,since,kickoff,at)).toString());
                assertTrue(name+" again",QuickScores.step(state,row,since,kickoff,at+5000).isEmpty());
            }
        }
    }

    @Test public void leaguesSharingAnAllowanceTakeTurns() {
        assertFalse(QuickScores.due(94000L,0L,95000L,1));
        assertTrue(QuickScores.due(95000L,0L,95000L,1));
        assertFalse(QuickScores.due(284000L,0L,95000L,3));
        assertTrue(QuickScores.due(285000L,0L,95000L,3));
        assertTrue("a long wait is for the next kickoff",QuickScores.due(3600000L,0L,3600000L,3));
    }

    private static final String MATCH="5868133";
    private static android.content.Context phone() { return org.robolectric.RuntimeEnvironment.getApplication(); }
    private static android.app.NotificationManager notices() {
        return phone().getSystemService(android.app.NotificationManager.class);
    }

    private static JSONObject follow(long kickoff,String league) throws Exception {
        JSONObject watch=new JSONObject().put("title","Barcelona vs Villarreal").put("league",league)
            .put("codes",new JSONArray("[8634,10205]")).put("8634","Barcelona").put("10205","Villarreal")
            .put("since",kickoff-86400000L).put("kickoff",kickoff);
        MatchAlerts.store(phone()).edit().clear().putString(MATCH,watch.toString()).commit();
        return watch;
    }

    private static java.util.List<String> shown() {
        java.util.List<String> out=new java.util.ArrayList<>();
        for (android.service.notification.StatusBarNotification n:notices().getActiveNotifications())
            out.add(n.getNotification().extras.getString("android.title")+" · "+n.getNotification().extras.getString("android.text"));
        java.util.Collections.sort(out);
        return out;
    }

    private static void waitFor(String text) throws Exception {
        for (int i=0;i<60 && !shown().contains(text);i++) Thread.sleep(100);
        assertTrue(text+" in "+shown(),shown().contains(text));
    }

    @Test public void aQuickGoalAlertGainsTheScorerWithoutASecondAlert() throws Exception {
        long now=System.currentTimeMillis();
        JSONObject watch=follow(now-20*60000L,"laliga");
        LeaguePage.follow(MATCH,watch);
        JSONObject quick=new JSONObject().put("eventType","GOAL").put("teamId","8634").put("scores",new JSONArray("[1,0]"))
            .put("clock","19′").put("quick",true);
        MatchAlerts.goal(phone(),MATCH,MatchAlerts.scoreKey(quick),quick,null,"Goal · Barcelona","Barcelona vs Villarreal");
        waitFor("Barcelona 1 – 0 Villarreal · Goal · Barcelona");
        assertEquals(android.app.Notification.VISIBILITY_PUBLIC,notices().getActiveNotifications()[0].getNotification().visibility);
        // FotMob's page brings the same goal later, under its own key.
        JSONObject named=event("GOAL","8634","77",17,0,"1").put("playerName","Lamine Yamal").put("scores",new JSONArray("[1,0]"));
        String key="Goal|1|17|8634|77";
        MatchAlerts.goal(phone(),MATCH,key,named,MatchBoard.later(MATCH),"Goal · Barcelona","Barcelona vs Villarreal");
        for (int i=0;i<80 && !shown().toString().contains("Yamal");i++) Thread.sleep(100);
        assertEquals(1,shown().size());
        assertTrue(shown().toString(),shown().get(0).contains("Lamine Yamal"));
        // A dismissed alert stays dismissed, and the same goal never comes back.
        notices().cancelAll();
        MatchAlerts.goal(phone(),MATCH,key,named,null,"Goal · Barcelona","Barcelona vs Villarreal");
        MatchAlerts.goal(phone(),MATCH,"score|1-0",quick,null,"Goal · Barcelona","Barcelona vs Villarreal");
        Thread.sleep(500);
        assertTrue(shown().isEmpty());
        // After the goal is taken away, the next 1–0 is a new goal.
        MatchAlerts.release(phone(),MATCH,0,0);
        MatchAlerts.goal(phone(),MATCH,"score|1-0",quick,null,"Goal · Barcelona","Barcelona vs Villarreal");
        waitFor("Barcelona 1 – 0 Villarreal · Goal · Barcelona");
    }

    @Test public void aReminderComesLateRatherThanNever() throws Exception {
        long now=System.currentTimeMillis(),kickoff=now+6*60000L;
        JSONObject watch=follow(kickoff,"premier-league");
        MatchAlerts.remind(phone(),MATCH,watch.put("since",now-60000L),now);
        assertTrue("followed after the reminder was due",shown().isEmpty());
        MatchAlerts.remind(phone(),MATCH,watch.put("since",now-86400000L),now);
        MatchAlerts.remind(phone(),MATCH,watch,now+60000L);
        assertEquals(1,shown().size());
        assertTrue(shown().get(0).startsWith("Kickoff in 6 minutes"));
    }

    @Test public void trackingIsOnByDefaultAndWakesThePhoneForEachMatch() throws Exception {
        long now=System.currentTimeMillis();
        android.app.AlarmManager manager=phone().getSystemService(android.app.AlarmManager.class);
        org.robolectric.shadows.ShadowAlarmManager alarms=org.robolectric.Shadows.shadowOf(manager);
        org.robolectric.shadows.ShadowAlarmManager.setCanScheduleExactAlarms(true);
        follow(now+10*3600000L,"premier-league");
        assertTrue(MatchTracker.ready(phone()));
        assertEquals("battery",MatchTracker.status(phone()));
        MatchTracker.plan(phone());
        assertEquals("lineups, two hours before",now+8*3600000L,alarms.getNextScheduledAlarm().getTriggerAtMs(),5000);
        follow(now-600000L,"premier-league");
        MatchTracker.plan(phone());
        assertEquals("at once for a live match",now+1000L,alarms.getNextScheduledAlarm().getTriggerAtMs(),5000);
        MatchTracker.running=true;
        try {
            MatchTracker.plan(phone());
            assertEquals("and again if the phone closes it",now+600000L,alarms.getNextScheduledAlarm().getTriggerAtMs(),5000);
        } finally { MatchTracker.running=false; }
        MatchAlerts.store(phone()).edit().putBoolean("liveTracker",false).commit();
        MatchTracker.plan(phone());
        assertEquals("off",MatchTracker.status(phone()));
        assertNull(alarms.getNextScheduledAlarm());
    }

    @Test public void kickoffTimesAreReadFromBothSources() throws Exception {
        assertEquals(java.time.Instant.parse("2027-01-01T20:00:00Z").toEpochMilli(),MatchAlerts.kickoff(new JSONObject()
            .put("kickoff","2027-01-01 20:00:00").put("kickoffTimezoneString","Europe/London")));
        assertEquals(java.time.Instant.parse("2026-08-22T19:00:00Z").toEpochMilli(),MatchAlerts.kickoff(new JSONObject()
            .put("kickoff","2026-08-22 20:00:00").put("kickoffTimezoneString","Europe/London")));
        assertEquals(java.time.Instant.parse(leaguePage().getJSONObject("header").getJSONObject("status").getString("utcTime")).toEpochMilli(),
            MatchAlerts.kickoff(LeaguePage.board(leaguePage())));
        assertEquals(0L,MatchAlerts.kickoff(new JSONObject()));
    }

    @Test public void theLockedTestSendsSeparateAlertsThroughTheTracker() throws Exception {
        MatchAlerts.store(phone()).edit().clear().commit();
        android.app.Application app=(android.app.Application)phone();
        org.robolectric.shadows.ShadowAlarmManager.setCanScheduleExactAlarms(true);
        org.robolectric.shadows.ShadowAlarmManager alarms=
            org.robolectric.Shadows.shadowOf(phone().getSystemService(android.app.AlarmManager.class));
        for (int round=1;round<=2;round++) {
            MatchTracker.test(phone());
            assertEquals(0,notices().getActiveNotifications().length);
            android.app.PendingIntent alarm=alarms.getScheduledAlarms().get(0).operation;
            Intent wake=org.robolectric.Shadows.shadowOf(alarm).getSavedIntent();
            new MatchTracker.Kickoff().onReceive(phone(),wake);
            Intent start=org.robolectric.Shadows.shadowOf(app).getNextStartedService();
            org.robolectric.android.controller.ServiceController<MatchTracker> tracker=
                org.robolectric.Robolectric.buildService(MatchTracker.class,start).create().startCommand(0,round);
            waitFor("Test alert 1 of 3 · The next ones come after one and three minutes.");
            // Nothing is followed, but the tracker stays until the last alert has gone out.
            MatchTracker.plan(phone());
            Thread.sleep(300);
            assertTrue(MatchTracker.running);
            assertFalse(org.robolectric.Shadows.shadowOf(tracker.get()).isStoppedBySelf());
            tracker.destroy();
            notices().cancelAll();
        }
        String log=MatchAlerts.history(phone()).getJSONArray("rows").toString();
        assertEquals(3,log.split("Test alert 1 of 3").length);
        assertFalse(log,log.contains("after the phone closed it"));
    }

    @Test public void newSoundsKeepWhatSomeoneChoseForTheOldOnes() {
        android.app.NotificationManager manager=notices();
        for (android.app.NotificationChannel channel:manager.getNotificationChannels()) manager.deleteNotificationChannel(channel.getId());
        android.app.NotificationChannel kickoff=new android.app.NotificationChannel("whistle_kickoff","Kickoff whistle",
            android.app.NotificationManager.IMPORTANCE_LOW);
        kickoff.setSound(Uri.parse("android.resource://com.agrimmodgil.touchline/raw/whistle_kickoff"),null);
        android.app.NotificationChannel full=new android.app.NotificationChannel("whistle_fulltime","Full time whistle",
            android.app.NotificationManager.IMPORTANCE_HIGH);
        full.setSound(Uri.parse("content://media/my-tone"),null);
        manager.createNotificationChannels(java.util.Arrays.asList(kickoff,full));
        assertEquals("alert_kickoff",MatchAlerts.eventChannel(phone(),manager,"FIRST_HALF_START"));
        assertEquals(android.app.NotificationManager.IMPORTANCE_LOW,manager.getNotificationChannel("alert_kickoff").getImportance());
        assertTrue(manager.getNotificationChannel("alert_kickoff").getSound().toString().endsWith("/raw/alert_kickoff"));
        assertEquals("content://media/my-tone",manager.getNotificationChannel("alert_full_time").getSound().toString());
        assertNull(manager.getNotificationChannel("whistle_kickoff"));
        assertNull(manager.getNotificationChannel("whistle_fulltime"));
        assertEquals("alert_red_card",MatchAlerts.eventChannel(phone(),manager,"SECOND_YELLOW"));
        assertEquals("alert_lineups",MatchAlerts.eventChannel(phone(),manager,"LINEUPS"));
        assertEquals(MatchAlerts.CHANNEL,MatchAlerts.eventChannel(phone(),manager,"MATCH_SUSPENDED"));
        for (MatchAlerts.MatchSound alert:MatchAlerts.MatchSound.values())
            for (String event:alert.events) if (!"LINEUPS".equals(event) && !"REMINDER".equals(event)) assertNotNull(event,MatchAlerts.label(event));
    }
}
