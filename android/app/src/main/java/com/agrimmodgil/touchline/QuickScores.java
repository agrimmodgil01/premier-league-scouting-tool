package com.agrimmodgil.touchline;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Alerts from a league's quicker score source, which names no scorers. FotMob's page adds them later to the same
 * notification. Keep step() the same as scoreSteps in dist/live-alerts.js, because both sides share the alert keys.
 */
final class QuickScores {
    private static final List<String> PERIODS=Arrays.asList("PreMatch","FirstHalf","HalfTime","SecondHalf","FullTime");
    private static final String[] MARKS={"","FIRST_HALF_START","FIRST_HALF_END","SECOND_HALF_START","SECOND_HALF_END"};
    private static final Map<String,QuickScores> leagues=new HashMap<>();
    private static final Map<String,Row> newest=new ConcurrentHashMap<>();
    private long at,until,asked;
    private JSONArray matches=new JSONArray();

    static final class Row {
        final int home,away,minute;
        final String period;
        /** When the source was read, and when this score was first seen or last changed. */
        final long read,changed;
        Row(int home,int away,String period,int minute,long read,long changed) {
            this.home=home; this.away=away; this.period=period; this.minute=minute; this.read=read; this.changed=changed;
        }
        private String mark() { return period+minute+"|"+home+"|"+away; }
        String clock() {
            if ("FullTime".equals(period)) return "FT";
            if ("HalfTime".equals(period)) return "HT";
            return minute>0?MatchBoard.minute(minute,"FirstHalf".equals(period)):"Live";
        }
    }

    static Row latest(String id) { return newest.get(id); }

    /** Leagues that share one daily allowance take turns, like pollScores in dist/leagues.js. */
    static boolean due(long now,long at,long until,int sharing) {
        long wait=until-at;
        return now>=(wait<300000L?Math.max(until,at+wait*Math.max(1,sharing)):until);
    }

    static boolean shared(JSONObject watch) {
        return Arrays.asList(BuildConfig.SHARED_SCORES.split(",")).contains(watch.optString("league"));
    }

    static boolean covers(JSONObject watch) throws JSONException { return new JSONObject(BuildConfig.SCORE_LEAGUES).has(watch.optString("league")); }

    static Row find(String id,JSONObject watch,int sharing) throws Exception {
        int number=new JSONObject(BuildConfig.SCORE_LEAGUES).optInt(watch.optString("league"));
        JSONArray codes=watch.optJSONArray("codes");
        if (number==0 || codes==null || codes.length()!=2) return null;
        QuickScores league;
        synchronized (leagues) { league=leagues.computeIfAbsent(watch.optString("league"),key->new QuickScores()); }
        synchronized (league) {
            long now=System.currentTimeMillis();
            // The clock can be set back, so never wait for a time more than an hour after the last request.
            if (due(now,league.at,league.until,shared(watch)?sharing:1) || now<league.asked || now>league.asked+3600000L) {
                league.asked=league.at=now;
                league.until=now+60000L; // Also the wait after a failed request.
                JSONObject data=new JSONObject(download(number));
                league.matches=data.getJSONArray("matches");
                league.at=Math.min(data.optLong("at",now),now);
                league.until=Math.max(now+3000L,Math.min(data.optLong("until"),now+3600000L));
            }
            for (int i=0;i<league.matches.length();i++) {
                JSONObject m=league.matches.getJSONObject(i);
                if (m.optInt("home")!=codes.getInt(0) || m.optInt("away")!=codes.getInt(1)) continue;
                JSONArray scores=m.getJSONArray("scores");
                Row row=new Row(scores.getInt(0),scores.getInt(1),m.isNull("period")?"":m.optString("period"),
                    m.optInt("minute"),league.at,0L);
                Row last=newest.get(id);
                long changed=m.optLong("changed");
                if (changed==0L) changed=last!=null && last.mark().equals(row.mark())?last.changed:league.at;
                row=new Row(row.home,row.away,row.period,row.minute,row.read,changed);
                newest.put(id,row);
                return row;
            }
            return null;
        }
    }

    private static String download(int league) throws IOException {
        // The website holds the key of one of the sources.
        HttpURLConnection conn=(HttpURLConnection)new URL(ScoutingActivity.WEBSITE+"scores/"+league).openConnection();
        conn.setUseCaches(false);
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(5000);
        conn.setReadTimeout(12000);
        StringBuilder text=new StringBuilder();
        try (BufferedReader in=new BufferedReader(new InputStreamReader(conn.getInputStream(),"UTF-8"))) {
            for (String line;(line=in.readLine())!=null;) text.append(line);
        } finally { conn.disconnect(); }
        return text.toString();
    }

    /**
     * What happened since the last reading: event types, and "HOME", "AWAY" or "CORRECTED" for the score.
     * After a gap of 20 minutes, or for a match followed after kickoff, the first reading only sets the starting point.
     */
    static List<String> step(JSONObject state,Row row,long since,long kickoff,long now) throws JSONException {
        List<String> out=new ArrayList<>();
        if (now<kickoff || (state.has("read") && state.getLong("read")>=row.read)) return out;
        boolean known=state.has("read") && now-state.getLong("read")<=20*60000L;
        boolean opening=!state.has("read") && since<=kickoff && now<kickoff+15*60000L;
        state.put("read",row.read);
        String seen=known?state.optString("period","PreMatch"):"PreMatch";
        int home=known?state.optInt("home"):0,away=known?state.optInt("away"):0;
        int period=PERIODS.indexOf(row.period),before=PERIODS.indexOf(seen);
        if (!known && !opening) {
            state.put("home",row.home).put("away",row.away).put("period",period<0?seen:row.period).remove("low");
            return out;
        }
        String score=row.home+"-"+row.away;
        // A source can drop a goal by mistake, so a lower score counts only when the next reading repeats it.
        boolean lower=row.home<home || row.away<away,settled=!lower || score.equals(state.optString("low"));
        if (settled) {
            if (lower) out.add("CORRECTED");
            else {
                if (row.home>home) out.add("HOME");
                if (row.away>away) out.add("AWAY");
            }
            state.put("home",row.home).put("away",row.away).remove("low");
        } else state.put("home",home).put("away",away).put("low",score);
        if (period>before) {
            if (period==1) out.add(0,MARKS[period]);
            else out.add(MARKS[period]);
            state.put("period",row.period);
        } else state.put("period",seen);
        return out;
    }

    static void check(Context c,String id,JSONObject watch,int sharing) throws Exception {
        long now=System.currentTimeMillis(),kickoff=watch.optLong("kickoff");
        if (now<kickoff || kickoff<=0) return;
        Row row=find(id,watch,sharing);
        if (row==null) return;
        JSONObject state=new JSONObject(MatchAlerts.store(c).getString("quick"+id,"{}"));
        int home=state.optInt("home"),away=state.optInt("away");
        List<String> steps=step(state,row,watch.optLong("since"),kickoff,now);
        if (steps.contains("CORRECTED")) {
            state.put("corrected",now);
            MatchAlerts.release(c,id,row.home,row.away);
        }
        MatchAlerts.store(c).edit().putString("quick"+id,state.toString()).commit();
        JSONArray codes=watch.getJSONArray("codes"),scores=new JSONArray().put(row.home).put(row.away);
        boolean scored=false;
        for (String step:steps) {
            boolean goal=step.equals("HOME") || step.equals("AWAY");
            if (goal && scored) continue; // Both sides scored since the last reading. One alert shows the new score.
            JSONObject event=new JSONObject().put("eventType",goal?"GOAL":"CORRECTED".equals(step)?"VAR_GOAL_DISALLOWED":step)
                .put("scores",scores).put("clock",row.clock()).put("quick",true);
            if (goal) {
                scored=true;
                String team=steps.contains("HOME") && steps.contains("AWAY")?"":codes.getString(step.equals("HOME")?0:1);
                event.put("teamId",team);
                MatchAlerts.claimBetween(c,id,home,away,row.home,row.away);
                MatchAlerts.goal(c,id,MatchAlerts.scoreKey(event),event,null,
                    team.isEmpty()?"Goals":"Goal · "+watch.optString(team),watch.optString("title"));
            } else if ("CORRECTED".equals(step)) {
                MatchAlerts.send(c,id,"corrected|"+home+"-"+away+"|"+row.home+"-"+row.away,"Score corrected",
                    MatchBoard.of(id,watch,event).title(),"VAR_GOAL_DISALLOWED");
            } else MatchAlerts.send(c,id,MatchAlerts.label(step)+"||||",MatchAlerts.label(step),
                    MatchBoard.of(id,watch,event).title(),step);
        }
    }

    /** A page written before a goal was taken away still lists that goal. */
    static boolean outdated(Context c,String id) {
        try {
            long corrected=new JSONObject(MatchAlerts.store(c).getString("quick"+id,"{}")).optLong("corrected");
            return corrected>0 && LeaguePage.writtenAt(id)<corrected;
        } catch (JSONException invalid) { return false; }
    }
}
