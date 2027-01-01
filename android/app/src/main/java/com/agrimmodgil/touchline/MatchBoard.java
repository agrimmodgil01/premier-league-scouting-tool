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
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** League scoreboard and scorer presentation shared by the tracker and fixture bells. */
final class MatchBoard {
    private static final ScheduledExecutorService alerts=Executors.newScheduledThreadPool(2);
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

    private static String minute(int m,boolean first) {
        int half=first?45:90;
        return (m>half?half+"+"+(m-half):String.valueOf(m))+"′";
    }

    String title() { return home.optString("name")+" "+score+" "+away.optString("name"); }

    private MatchBoard(MatchBoard live,int h,int a) {
        id=live.id; clock=live.clock; home=live.home; away=live.away;
        score=h+" – "+a;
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
        return new MatchBoard(this,totals[0],totals[1]);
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
    private static String name(Context c,String id,String given,String player) {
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

    static void goal(Context c,String id,String key,JSONObject event,MatchBoard board,String fallback,String body) {
        alerts.execute(()->post(c,id,key,event,board,fallback,body,0));
    }

    private static void post(Context c,String id,String key,JSONObject e,MatchBoard cached,String fallback,String body,int attempt) {
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return;
        MatchBoard live=cached==null?read(id):cached;
        String player=e.optString("playerId"),assistant="";
        boolean own="OWN_GOAL".equals(e.optString("eventType"));
        JSONObject record=null,ledger=null;
        try {
            ledger=new JSONObject(MatchAlerts.fetch("v1/matches/"+id+"/events"));
            record=findGoal(ledger,e);
            if (record!=null && !own && !record.isNull("assistPlayerId")) assistant=record.optString("assistPlayerId");
        } catch (Exception ignored) { /* Retry below without delaying the next timeline poll. */ }
        if (!LeaguePage.covers(id) && ((!player.isEmpty() && name(c,player).isEmpty()) ||
                (!assistant.isEmpty() && name(c,assistant).isEmpty())))
            loadLineups(id);
        String scorer=name(c,id,e.optString("playerName"),player);
        String assist=name(c,id,record==null?"":record.optString("assistName"),assistant);
        int minute=e.optInt("minutes")+(e.optInt("seconds",-1)==0?0:1);
        String time=minute(record==null?minute:record.optInt("time",minute),"1".equals(e.optString("periodId")));
        String kind=own?"Own goal":"PENALTY_SCORED".equals(e.optString("eventType"))?"Penalty":"Goal";
        String who=scorer.isEmpty()?fallback:scorer+(own?" (OG)":kind.equals("Penalty")?" (pen)":"");
        MatchBoard board=live!=null && record!=null?live.atGoal(ledger,record):live;
        String summary=board==null?body:board.title();
        String headline=kind+" · "+time;
        if (board!=null) {
            boolean homeScored=board.home.optString("id").equals(e.optString("teamId"))!=own;
            headline=kind+" · "+(homeScored?board.home:board.away).optString("name");
        }
        if (attempt>0) {
            boolean active=false;
            for (StatusBarNotification n:manager.getActiveNotifications())
                if (id.equals(n.getTag()) && n.getId()==key.hashCode()) active=true;
            if (!active) return; // Respect a dismissed notification.
        }
        // All goal cards, including own goals and scored penalties, share the same sound.
        String channel=MatchAlerts.eventChannel(c,manager,"GOAL");
        Notification.Builder b=new Notification.Builder(c,channel).setSmallIcon(R.drawable.alert_icon)
            .setVisibility(Notification.VISIBILITY_PUBLIC).setOnlyAlertOnce(true).setAutoCancel(true)
            .setContentIntent(MatchAlerts.openMatch(c,id)).setSubText(headline)
            .setContentTitle(summary).setContentText(who+(assist.isEmpty()?"":" · Assist by "+assist))
            .setGroup("fixture-"+id).setTimeoutAfter(4*MatchAlerts.HOUR);
        if (board!=null) {
            RemoteViews card=board.row(c,time,who,assist);
            b.setStyle(new Notification.DecoratedCustomViewStyle()).setCustomContentView(card)
                .setCustomHeadsUpContentView(card).setCustomBigContentView(card);
        }
        try { manager.notify(id,key.hashCode(),b.build()); } catch (SecurityException ignored) { return; }
        if (attempt<2 && (board==null || record==null || (!own && assist.isEmpty()))) {
            alerts.schedule(()->post(c,id,key,e,board,fallback,body,attempt+1),attempt==0?8:20,TimeUnit.SECONDS);
        }
    }
}
