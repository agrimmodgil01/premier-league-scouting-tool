package com.agrimmodgil.touchline;

import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.service.notification.StatusBarNotification;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** League scoreboard and scorer presentation shared by the tracker and fixture bells. */
final class MatchBoard {
    private static final ScheduledExecutorService alerts=Executors.newScheduledThreadPool(4);
    private static final ExecutorService reads=Executors.newCachedThreadPool();
    // The league's goal list can be two minutes old when first asked for, and is renewed by asking.
    private static final int[] RETRIES={1500,4000,10000,25000,60000};
    private static final Map<String,String> names=new HashMap<>();
    private static final Map<String,Bitmap> badges=new HashMap<>();
    private static final DateTimeFormatter GOAL_TIME=DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmssZ",Locale.ROOT)
        .withZone(ZoneOffset.UTC);
    final String id,clock;
    final JSONObject home,away;
    final String score;

    MatchBoard(String id,JSONObject data) throws Exception {
        this.id=id;
        if (!id.equals(data.getString("matchId")) || !"8".equals(data.getString("competitionId")) ||
            !BuildConfig.SEASON_ID.equals(data.getString("seasonId"))) throw new IllegalArgumentException("Wrong fixture");
        home=data.getJSONObject("homeTeam");
        away=data.getJSONObject("awayTeam");
        int minute=data.optInt("clock",0);
        String period=data.getString("period");
        switch (period) {
            case "FullTime": clock="FT"; break;
            case "HalfTime": clock="HT"; break;
            case "FirstHalf": case "SecondHalf": case "Live":
                clock=minute>0?minute(minute,"FirstHalf".equals(period)):"Live"; break;
            default: clock="Soon";
        }
        score=clock.equals("Soon") || home.isNull("score") || away.isNull("score")?"vs":
            home.getInt("score")+" – "+away.getInt("score");
    }

    static MatchBoard read(String id) {
        try { return new MatchBoard(id,new JSONObject(MatchAlerts.fetch("v2/matches/"+id))); }
        catch (Exception unavailable) { return null; }
    }

    static String minute(int m,boolean first) {
        int half=first?45:90;
        return (m>half?half+"+"+(m-half):String.valueOf(m))+"′";
    }

    String title() { return home.optString("name")+" "+score+" "+away.optString("name"); }

    static Future<MatchBoard> later(String id) { return reads.submit(()->read(id)); }

    private MatchBoard(MatchBoard live,String clock,int h,int a) {
        id=live.id; this.clock=clock; home=live.home; away=live.away;
        score=h+" – "+a;
    }

    private MatchBoard(String id,JSONObject home,JSONObject away,JSONArray scores,String clock) {
        this.id=id; this.clock=clock; this.home=home; this.away=away;
        score=scores==null?"vs":scores.optInt(0)+" – "+scores.optInt(1);
    }

    /** A scoreboard from the followed match itself, for a source that gives only the score. */
    static MatchBoard of(String id,JSONObject watch,JSONObject event) throws org.json.JSONException {
        JSONObject[] sides=new JSONObject[2];
        for (int i=0;i<2;i++) {
            String code=watch.getJSONArray("codes").getString(i),name=watch.optString(code);
            sides[i]=new JSONObject().put("id",code).put("name",name).put("shortName",name);
        }
        return new MatchBoard(id,sides[0],sides[1],event.optJSONArray("scores"),event.optString("clock","Live"));
    }

    /** The newer of a page's score and the quicker source's, like latestScore in dist/live-alerts.js. */
    static MatchBoard newest(String id,JSONObject watch,MatchBoard page) {
        QuickScores.Row row=QuickScores.latest(id);
        if (row==null || row.changed<watch.optLong("kickoff")) return page;
        if (page!=null && (page.clock.equals("FT") || LeaguePage.writtenAt(id)>=row.changed)) return page;
        try {
            String clock=row.period.isEmpty() && page!=null && !page.clock.equals("Soon")?page.clock:row.clock();
            if (page!=null) return new MatchBoard(page,clock,row.home,row.away);
            return of(id,watch,new JSONObject().put("scores",new JSONArray().put(row.home).put(row.away)).put("clock",clock));
        } catch (org.json.JSONException incomplete) { return page; }
    }

    /** Both scores, or null without one. */
    int[] scores() {
        String[] parts=score.split(" – ");
        return parts.length==2?new int[]{Integer.parseInt(parts[0]),Integer.parseInt(parts[1])}:null;
    }
    private int goals() {
        int[] both=scores();
        return both==null?-1:both[0]+both[1];
    }

    /** Every goal so far under the side it counts for, with the scorer, minute and kind. Null when it cannot be read. */
    static JSONArray[] scorers(Context c,String id) {
        try {
            JSONObject ledger=new JSONObject(MatchAlerts.fetch("v1/matches/"+id+"/events"));
            JSONArray[] out={new JSONArray(),new JSONArray()};
            boolean asked=LeaguePage.covers(id);
            for (int side=0;side<2;side++) {
                JSONArray goals=ledger.getJSONObject(side==0?"homeTeam":"awayTeam").optJSONArray("goals");
                for (int i=0;goals!=null && i<goals.length();i++) {
                    JSONObject g=goals.getJSONObject(i);
                    String player=g.optString("playerId"),name=name(c,id,g.optString("playerName"),player);
                    if (name.isEmpty() && !asked) {
                        loadLineups(id);
                        asked=true;
                        name=name(c,player);
                    }
                    out[side].put(new JSONObject().put("name",name).put("minute",minute(g.optInt("time"),"FirstHalf".equals(g.optString("period"))))
                        .put("kind",g.optString("goalType")).put("at",g.optString("timestamp")));
                }
            }
            return out;
        } catch (Exception unavailable) { return null; }
    }

    // A device reconnecting after two goals must show each goal's score, even on a later assist update.
    MatchBoard atGoal(JSONObject ledger,JSONObject record) {
        String until=record.optString("timestamp","");
        if (until.isEmpty()) return this;
        int[] totals={0,0};
        for (int i=0;i<2;i++) {
            JSONObject team=ledger.optJSONObject(i==0?"homeTeam":"awayTeam");
            if (team==null || !team.optString("id").equals((i==0?home:away).optString("id"))) return this;
            JSONArray goals=team.optJSONArray("goals");
            if (goals==null) return this;
            for (int j=0;j<goals.length();j++) {
                String stamp=goals.optJSONObject(j).optString("timestamp","");
                if (stamp.isEmpty()) return this;
                if (stamp.compareTo(until)<=0) totals[i]++;
            }
        }
        return new MatchBoard(this,clock,totals[0],totals[1]);
    }

    private static synchronized Bitmap crest(Context c,JSONObject team) {
        String code=team.optString("id");
        if (!code.matches("[0-9]+")) return null;
        if (!badges.containsKey(code)) {
            try (InputStream stream=c.getAssets().open("team-assets/"+code+".png")) {
                // Notifications cap their image data, so send the size they show: 23dp on the densest phones.
                badges.put(code,Bitmap.createScaledBitmap(BitmapFactory.decodeStream(stream),92,92,true));
            } catch (Exception ignored) { return null; }
        }
        return badges.get(code);
    }

    RemoteViews row(Context c,String time,String scorer,String assist) {
        RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.score_card);
        v.setTextViewText(R.id.home_name,home.optString("abbr",home.optString("shortName")));
        v.setTextViewText(R.id.away_name,away.optString("abbr",away.optString("shortName")));
        v.setImageViewBitmap(R.id.home_crest,crest(c,home));
        v.setImageViewBitmap(R.id.away_crest,crest(c,away));
        v.setTextViewText(R.id.score,score);
        v.setTextViewText(R.id.match_time,time);
        if (!scorer.isEmpty()) {
            v.setViewVisibility(R.id.scoring_line,View.VISIBLE);
            v.setTextViewText(R.id.scorer,scorer);
            if (assist.isEmpty()) v.setViewVisibility(R.id.assistant,View.GONE);
            else v.setTextViewText(R.id.assistant,assist);
        }
        return v;
    }

    static boolean isGoal(JSONObject event) {
        if (event==null) return false;
        String type=event.optString("eventType");
        return "GOAL".equals(type) || "PENALTY_SCORED".equals(type) || "OWN_GOAL".equals(type);
    }

    /** Read the player list before the first goal needs it. */
    static void warm(Context c) { reads.execute(()->name(c,"0")); }

    private static synchronized String name(Context c,String player) {
        if (player.isEmpty() || player.equals("null")) return "";
        if (names.isEmpty()) {
            try (BufferedReader in=new BufferedReader(new InputStreamReader(c.getAssets().open("season-v1.json"),"UTF-8"))) {
                StringBuilder json=new StringBuilder();
                String line;
                while ((line=in.readLine())!=null) json.append(line);
                JSONArray players=new JSONObject(json.toString()).getJSONArray("players");
                for (int i=0;i<players.length();i++) {
                    JSONObject p=players.getJSONObject(i);
                    names.put(p.getString("kit"),p.getString("name"));
                }
            } catch (Exception ignored) { /* The match lineup can supply missing names. */ }
        }
        return names.getOrDefault(player,"");
    }

    // Player numbers mean different people in other leagues, so those pages name each player themselves.
    static String name(Context c,String id,String given,String player) {
        return LeaguePage.covers(id)?given:name(c,player);
    }

    private static void loadLineups(String id) {
        try {
            JSONObject data=new JSONObject(MatchAlerts.fetch("v3/matches/"+id+"/lineups"));
            for (String key:new String[]{"home_team","away_team"}) {
                JSONArray players=data.getJSONObject(key).getJSONArray("players");
                for (int i=0;i<players.length();i++) {
                    JSONObject p=players.getJSONObject(i);
                    String name=p.isNull("knownName")?"":p.optString("knownName");
                    if (name.isEmpty()) name=(p.optString("firstName")+" "+p.optString("lastName")).trim();
                    synchronized (MatchBoard.class) { names.put(p.getString("id"),name); }
                }
            }
        } catch (Exception ignored) { /* Retain bundled names. */ }
    }

    // Match the exact second first. A goal at 74:00 is recorded as 74' in both feeds.
    static JSONObject findGoal(JSONObject ledger,JSONObject event) {
        boolean own="OWN_GOAL".equals(event.optString("eventType"));
        String timestamp="";
        try { timestamp=GOAL_TIME.format(Instant.parse(event.optString("isoTimestampUtc"))); }
        catch (java.time.DateTimeException ignored) { /* Use the match clock. */ }
        int displayed=event.optInt("minutes")+(event.optInt("seconds",-1)==0?0:1);
        JSONObject candidate=null;
        for (String key:new String[]{"homeTeam","awayTeam"}) {
            JSONObject side=ledger.optJSONObject(key);
            if (side==null || (side.optString("id").equals(event.optString("teamId"))==own)) continue;
            JSONArray goals=side.optJSONArray("goals");
            if (goals==null) continue;
            for (int i=0;i<goals.length();i++) {
                JSONObject g=goals.optJSONObject(i);
                if (g==null || !g.optString("playerId").equals(event.optString("playerId")) ||
                    "FirstHalf".equals(g.optString("period"))!="1".equals(event.optString("periodId")) ||
                    "Own".equals(g.optString("goalType"))!=own) continue;
                if (!timestamp.isEmpty() && timestamp.equals(g.optString("timestamp"))) return g;
                if (g.optInt("time")==displayed) candidate=g;
            }
        }
        return candidate;
    }

    /** Posts a goal at once. With told, the alert is already out and only gains the scorer. */
    static void goal(Context c,String id,String key,JSONObject event,Future<MatchBoard> board,String fallback,String body,boolean told) {
        alerts.execute(()->post(c,id,key,event,board,fallback,body,told,0,""));
    }

    private static <T> T within(Future<T> answer,long until) {
        try { return answer.get(Math.max(1L,until-System.currentTimeMillis()),TimeUnit.MILLISECONDS); }
        catch (Exception unavailable) { return null; }
    }

    private static void post(Context c,String id,String key,JSONObject e,Future<MatchBoard> given,String fallback,String body,
            boolean told,int attempt,String last) {
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return;
        boolean quick=e.optBoolean("quick"),own="OWN_GOAL".equals(e.optString("eventType"));
        JSONArray scores=e.optJSONArray("scores");
        MatchBoard live=null;
        JSONObject ledger=null,record=null;
        if (quick) {
            try { live=of(id,new JSONObject(MatchAlerts.store(c).getString(id,"{}")),e); }
            catch (org.json.JSONException incomplete) { /* The text still names the match. */ }
        } else {
            // The first alert waits two seconds at most. Whatever arrives later is added to it.
            long until=System.currentTimeMillis()+(attempt==0?2000L:12000L);
            Future<JSONObject> goals=reads.submit(()->new JSONObject(MatchAlerts.fetch("v1/matches/"+id+"/events")));
            live=within(attempt==0 && given!=null?given:later(id),until);
            ledger=within(goals,until);
            if (ledger!=null) record=findGoal(ledger,e);
        }
        String player=e.optString("playerId"),assistant="";
        if (record!=null && !own && !record.isNull("assistPlayerId")) assistant=record.optString("assistPlayerId");
        if (attempt>0 && !LeaguePage.covers(id) && ((!player.isEmpty() && name(c,player).isEmpty()) ||
                (!assistant.isEmpty() && name(c,assistant).isEmpty())))
            loadLineups(id);
        String scorer=name(c,id,e.optString("playerName"),player);
        String assist=name(c,id,record==null?"":record.optString("assistName"),assistant);
        int minute=e.optInt("minutes")+(e.optInt("seconds",-1)==0?0:1);
        String time=quick?e.optString("clock","Live"):
            minute(record==null?minute:record.optInt("time",minute),"1".equals(e.optString("periodId")));
        String kind=own?"Own goal":"PENALTY_SCORED".equals(e.optString("eventType"))?"Penalty":"Goal";
        String who=scorer.isEmpty()?fallback:scorer+(own?" (OG)":kind.equals("Penalty")?" (pen)":"");
        MatchBoard board=live;
        if (live!=null && scores!=null) board=new MatchBoard(live,live.clock,scores.optInt(0),scores.optInt(1));
        else if (live!=null && record!=null) board=live.atGoal(ledger,record);
        // Never show a score from before this goal, or one that already includes a later goal.
        else if (live!=null && e.has("total") && live.goals()!=e.optInt("total")) board=null;
        String summary=board==null?body:board.title();
        String headline=kind+" · "+time;
        if (live!=null && !e.optString("teamId").isEmpty()) {
            boolean homeScored=live.home.optString("id").equals(e.optString("teamId"))!=own;
            headline=kind+" · "+(homeScored?live.home:live.away).optString("name");
        }
        if (told || attempt>0) {
            boolean active=false;
            for (StatusBarNotification n:manager.getActiveNotifications())
                if (id.equals(n.getTag()) && n.getId()==key.hashCode()) active=true;
            if (!active) return; // Respect a dismissed notification.
        }
        String shown=String.join("|",summary,headline,who,assist,time);
        if (!shown.equals(last)) {
            // All goal cards, including own goals and scored penalties, share the same sound.
            String channel=MatchAlerts.eventChannel(c,manager,"GOAL");
            Notification.Builder b=new Notification.Builder(c,channel).setSmallIcon(R.drawable.alert_icon)
                .setVisibility(Notification.VISIBILITY_PUBLIC).setCategory(Notification.CATEGORY_EVENT)
                .setOnlyAlertOnce(true).setAutoCancel(true)
                .setContentIntent(MatchAlerts.openMatch(c,id)).setSubText(headline)
                .setContentTitle(summary).setContentText(who+(assist.isEmpty()?"":" · Assist by "+assist))
                .setGroup("fixture-"+id).setTimeoutAfter(4*MatchAlerts.HOUR);
            if (board!=null) {
                RemoteViews card=board.row(c,time,who,assist);
                b.setStyle(new Notification.DecoratedCustomViewStyle()).setCustomContentView(card)
                    .setCustomHeadsUpContentView(card).setCustomBigContentView(card);
            }
            try { manager.notify(id,key.hashCode(),b.build()); } catch (SecurityException ignored) { return; }
            if (attempt==0 && !told) MatchAlerts.record(c,channel,headline+" · "+summary);
        }
        if (!quick && attempt<RETRIES.length && (board==null || record==null || (!own && assist.isEmpty())))
            alerts.schedule(()->post(c,id,key,e,given,fallback,body,told,attempt+1,shown),RETRIES[attempt],TimeUnit.MILLISECONDS);
    }
}
