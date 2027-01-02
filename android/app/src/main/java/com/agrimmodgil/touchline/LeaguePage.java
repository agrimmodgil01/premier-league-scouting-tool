package com.agrimmodgil.touchline;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Live data for watched matches outside the Premier League, in the shapes of the Premier League's feeds.
 * Keep the event types, minutes and periods the same as pageTimeline in dist/leagues.js, because both
 * sides build the key that stops an alert from arriving twice.
 */
final class LeaguePage {
    private static final Map<String,Long> matches=new ConcurrentHashMap<>();
    private static final Map<String,LeaguePage> pages=new HashMap<>();
    // FotMob writes the start and end of each half as Norwegian local time.
    private static final DateTimeFormatter HALF=DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm:ss",Locale.ROOT)
        .withZone(ZoneId.of("Europe/Oslo"));
    private static final DateTimeFormatter GOAL_TIME=DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmssZ",Locale.ROOT)
        .withZone(ZoneOffset.UTC);
    private long next;
    private JSONObject page,newest;

    static void follow(String id,JSONObject watch) {
        String league=watch.optString("league");
        if (!league.isEmpty() && !"premier-league".equals(league)) matches.put(id,watch.optLong("kickoff"));
        else matches.remove(id);
    }
    static boolean covers(String id) { return matches.containsKey(id); }

    /** Answers the Premier League path that the alert code asks for. */
    static String fetch(String id,String part) throws Exception {
        JSONObject page=page(id);
        switch (part) {
            case "": return board(page).toString();
            case "/timeline": return timeline(page).toString();
            case "/events": return goals(page).toString();
            case "/lineups": return sheets(page).toString();
            default: throw new IOException("Not published");
        }
    }

    /** FotMob keeps a match page for ten minutes. Leave it alone just before kickoff, like pageQuiet in leagues.js. */
    static boolean quiet(long kickoff,long now) { return now>=kickoff-600000L && now<kickoff+120000L; }

    /** When FotMob's own cache will renew this copy, or 0 if a newer one may already be there. */
    static long freshUntil(HttpURLConnection conn,long now) {
        return freshUntil(conn.getHeaderField("Cache-Control"),conn.getHeaderField("Age"),now);
    }
    static long freshUntil(String control,String age,long now) {
        java.util.regex.Matcher life=java.util.regex.Pattern.compile("max-age=(\\d{1,6})").matcher(control==null?"":control);
        if (!life.find()) return 0L;
        long left=Long.parseLong(life.group(1))-(age!=null && age.matches("\\d{1,6}")?Long.parseLong(age):0L);
        return left>0?now+Math.min(left,3600L)*1000L:0L;
    }

    private static JSONObject page(String id) throws Exception {
        LeaguePage saved;
        synchronized (pages) { saved=pages.computeIfAbsent(id,key->new LeaguePage()); }
        // The scoreboard, timeline and goals all come from this page, so one download serves them.
        synchronized (saved) {
            long now=System.currentTimeMillis(),kickoff=matches.getOrDefault(id,0L);
            if (now>=saved.next && !quiet(kickoff,now)) {
                saved.next=now+20000L;
                saved.page=null;
                JSONObject found=download(id,saved);
                // A request can reach an older copy than last time. Keep the newest, like newestPage in leagues.js.
                if (saved.newest==null || written(found)>=written(saved.newest)) saved.newest=found;
                saved.page=saved.newest;
            }
            if (saved.page==null) throw new IOException("Match page unavailable");
            return saved.page;
        }
    }

    /** When the newest page held for a match was written, or 0 without one. */
    static long writtenAt(String id) {
        LeaguePage saved;
        synchronized (pages) { saved=pages.get(id); }
        if (saved==null) return 0L;
        synchronized (saved) {
            try { return saved.newest==null?0L:written(saved.newest); }
            catch (JSONException unreadable) { return 0L; }
        }
    }

    private static JSONObject download(String id,LeaguePage saved) throws Exception {
        HttpURLConnection conn=(HttpURLConnection)new URL("https://www.fotmob.com/match/"+id).openConnection();
        conn.setRequestProperty("User-Agent","Touchline-Scouting/1.7");
        conn.setUseCaches(false);
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(5000);
        conn.setReadTimeout(9000);
        ByteArrayOutputStream text=new ByteArrayOutputStream();
        long fresh;
        try (InputStream in=conn.getInputStream()) {
            fresh=Math.min(freshUntil(conn,System.currentTimeMillis()),System.currentTimeMillis()+600000L);
            byte[] part=new byte[16384];
            for (int n;(n=in.read(part))>0;) text.write(part,0,n);
        } finally { conn.disconnect(); }
        JSONObject page=parse(text.toString("UTF-8"));
        if (!id.equals(page.getJSONObject("general").getString("matchId"))) throw new IOException("Wrong match");
        saved.next=Math.max(saved.next,fresh);
        return page;
    }

    static JSONObject parse(String html) throws Exception {
        int tag=html.indexOf("<script id=\"__NEXT_DATA__\""), from=html.indexOf('>',tag)+1, to=html.indexOf("</script>",from);
        if (tag<0 || to<0) throw new IOException("Missing match data");
        return new JSONObject(html.substring(from,to)).getJSONObject("props").getJSONObject("pageProps");
    }

    private static JSONObject status(JSONObject page) throws JSONException {
        return page.getJSONObject("header").getJSONObject("status");
    }
    private static JSONObject halves(JSONObject page) throws JSONException {
        JSONObject halves=status(page).optJSONObject("halfs");
        return halves==null?new JSONObject():halves;
    }
    private static long stamp(JSONObject halves,String key) {
        try { return LocalDateTime.parse(halves.optString(key),HALF).atZone(HALF.getZone()).toInstant().toEpochMilli(); }
        catch (java.time.DateTimeException missing) { return 0L; }
    }

    static String period(JSONObject page) throws JSONException {
        JSONObject status=status(page),halves=halves(page);
        if (status.optBoolean("cancelled") || !status.optBoolean("started")) return "PreMatch";
        if (status.optBoolean("finished")) return "FullTime";
        if (stamp(halves,"secondHalfStarted")>0) return "SecondHalf";
        JSONObject clock=status.optJSONObject("liveTime");
        if (stamp(halves,"firstHalfEnded")>0 || (clock!=null && "HT".equalsIgnoreCase(clock.optString("short")))) return "HalfTime";
        return stamp(halves,"firstHalfStarted")>0?"FirstHalf":"Live";
    }

    private static final java.util.regex.Pattern CLOCK=java.util.regex.Pattern.compile("^(\\d{1,3})(?:\\+(\\d{1,2}))?:(\\d\\d)");
    /** When a page was written, the same way as pageTime in leagues.js. */
    static long written(JSONObject page) throws JSONException {
        JSONObject status=status(page),halves=halves(page),shown=status.optJSONObject("liveTime");
        String period=period(page);
        if ("PreMatch".equals(period)) return 0L;
        long first=stamp(halves,"firstHalfStarted");
        if (first==0) first=Instant.parse(status.getString("utcTime")).toEpochMilli();
        if ("FullTime".equals(period)) {
            long end=Math.max(stamp(halves,"gameEnded"),stamp(halves,"secondHalfEnded"));
            return end>0?end:first+4*3600000L;
        }
        if ("HalfTime".equals(period)) return stamp(halves,"firstHalfEnded")>0?stamp(halves,"firstHalfEnded"):first+45*60000L;
        java.util.regex.Matcher clock=CLOCK.matcher(shown==null?"":shown.optString("long"));
        long played=clock.find()?(Long.parseLong(clock.group(1))+(clock.group(2)==null?0L:Long.parseLong(clock.group(2))))*60000L
            +Long.parseLong(clock.group(3))*1000L:board(page).getInt("clock")*60000L;
        return "SecondHalf".equals(period)?stamp(halves,"secondHalfStarted")+Math.max(0L,played-45*60000L):first+played;
    }

    private static JSONObject side(JSONObject page,int index) throws JSONException {
        JSONObject team=page.getJSONObject("general").getJSONObject(index==0?"homeTeam":"awayTeam");
        JSONObject shown=page.getJSONObject("header").getJSONArray("teams").getJSONObject(index);
        String name=team.optString("name");
        return new JSONObject().put("id",team.getString("id")).put("name",name).put("shortName",name)
            .put("score",shown.opt("score"));
    }

    static JSONObject board(JSONObject page) throws JSONException {
        JSONObject clock=status(page).optJSONObject("liveTime");
        String minute=clock==null?"":clock.optString("short").replaceAll("^\\D*(\\d{1,3}).*$","$1");
        return new JSONObject().put("matchId",page.getJSONObject("general").getString("matchId")).put("competitionId","8")
            .put("seasonId",BuildConfig.SEASON_ID).put("period",period(page))
            .put("kickoff",status(page).optString("utcTime").replaceAll("(\\.\\d+)?Z$","")).put("kickoffTimezoneString","UTC")
            .put("clock",minute.matches("\\d{1,3}")?Integer.parseInt(minute):0)
            .put("homeTeam",side(page,0)).put("awayTeam",side(page,1));
    }

    private static JSONArray events(JSONObject page) {
        JSONObject found=page;
        for (String key:new String[]{"content","matchFacts","events"}) if (found!=null) found=found.optJSONObject(key);
        JSONArray events=found==null?null:found.optJSONArray("events");
        return events==null?new JSONArray():events;
    }

    // Events carry only a match minute. Their time of day comes from the start of that half.
    private static long at(JSONObject page,int minute,int extra) throws JSONException {
        JSONObject halves=halves(page);
        long first=stamp(halves,"firstHalfStarted"),second=stamp(halves,"secondHalfStarted");
        if (first==0) first=Instant.parse(status(page).getString("utcTime")).toEpochMilli();
        if (second==0) second=first+62*60000L;
        return (minute>45?second+(minute+extra-46)*60000L:first+(minute+extra-1)*60000L)+30000L;
    }

    private static String type(JSONObject event) {
        switch (event.optString("type")) {
            case "Goal":
                if (own(event)) return "OWN_GOAL";
                return event.optString("goalDescription").toLowerCase(Locale.ROOT).contains("penalty")?"PENALTY_SCORED":"GOAL";
            case "MissedPenalty": return "PENALTY_MISSED";
            case "Card":
                switch (event.optString("card")) {
                    case "Red": return "RED_CARD";
                    case "YellowRed": return "SECOND_YELLOW";
                    default: return null;
                }
            case "VAR":
                JSONObject decision=event.optJSONObject("VAR");
                decision=decision==null?null:decision.optJSONObject("decision");
                JSONArray keys=decision==null?null:decision.optJSONArray("key");
                switch (keys==null?"":keys.optString(0)) {
                    case "var_goal_cancelled": return "VAR_GOAL_DISALLOWED";
                    case "var_goal_awarded": return "VAR_GOAL_AWARDED";
                    case "var_penalty_awarded": return "VAR_PENALTY_AWARDED";
                    case "var_penalty_cancelled": return "VAR_PENALTY_OVERTURNED";
                    case "var_red_card_cancelled": case "var_red_card_removed": return "VAR_RED_CARD_OVERTURNED";
                    default: return null;
                }
            default: return null;
        }
    }
    private static boolean own(JSONObject event) { return !event.isNull("ownGoal") && event.optBoolean("ownGoal"); }
    private static String player(JSONObject event) {
        JSONObject player=event.optJSONObject("player");
        if (player!=null && !player.isNull("id")) return player.optString("id");
        return event.isNull("playerId")?"":event.optString("playerId");
    }
    private static String text(JSONObject event,String key) { return event.isNull(key)?"":event.optString(key).trim(); }

    static JSONArray timeline(JSONObject page) throws JSONException {
        JSONArray out=new JSONArray();
        JSONObject halves=halves(page);
        long end=stamp(halves,"gameEnded");
        long[] marks={stamp(halves,"firstHalfStarted"),stamp(halves,"firstHalfEnded"),stamp(halves,"secondHalfStarted"),
            end>0?end:stamp(halves,"secondHalfEnded")};
        String[] names={"FIRST_HALF_START","FIRST_HALF_END","SECOND_HALF_START","SECOND_HALF_END"};
        JSONArray events=events(page);
        for (int i=0;i<3;i++) if (marks[i]>0) out.put(mark(names[i],marks[i]));
        for (int i=0;i<events.length();i++) {
            JSONObject event=events.getJSONObject(i);
            String type=type(event);
            if (type==null) continue;
            int minute=event.optInt("time"),extra=event.optInt("overloadTime");
            // The page credits an own goal to the side that gains it.
            boolean home=event.optBoolean("isHome")!=own(event);
            JSONObject row=mark(type,at(page,minute,extra)).put("teamId",side(page,home?0:1).getString("id"))
                .put("playerId",player(event)).put("playerName",text(event,"nameStr"))
                .put("minutes",minute+extra-1).put("periodId",minute>45?"2":"1");
            JSONArray scores=event.optJSONArray("newScore");
            if ("Goal".equals(event.optString("type")) && scores!=null && scores.length()==2) row.put("scores",scores);
            out.put(row);
        }
        if (marks[3]>0) out.put(mark(names[3],marks[3]));
        return out;
    }
    private static JSONObject mark(String type,long at) throws JSONException {
        return new JSONObject().put("eventType",type).put("isoTimestampUtc",Instant.ofEpochMilli(at).toString());
    }

    /** Each side's goals with the scorer and assist, used for goal cards. */
    static JSONObject goals(JSONObject page) throws JSONException {
        JSONArray events=events(page);
        JSONArray[] goals={new JSONArray(),new JSONArray()};
        for (int i=0;i<events.length();i++) {
            JSONObject event=events.getJSONObject(i);
            if (!"Goal".equals(event.optString("type"))) continue;
            int minute=event.optInt("time"),extra=event.optInt("overloadTime");
            goals[event.optBoolean("isHome")?0:1].put(new JSONObject().put("playerId",player(event))
                .put("period",minute>45?"SecondHalf":"FirstHalf").put("goalType",own(event)?"Own":"PENALTY_SCORED".equals(type(event))?"Penalty":"Goal").put("time",minute+extra)
                .put("playerName",text(event,"nameStr"))
                .put("timestamp",GOAL_TIME.format(Instant.ofEpochMilli(at(page,minute,extra))))
                .put("assistName",text(event,"assistInput")));
        }
        return new JSONObject().put("homeTeam",side(page,0).put("goals",goals[0])).put("awayTeam",side(page,1).put("goals",goals[1]));
    }

    /** Team sheets count only once the clubs have confirmed them. */
    static JSONObject sheets(JSONObject page) throws JSONException {
        JSONObject content=page.optJSONObject("content"),lineup=content==null?null:content.optJSONObject("lineup");
        JSONObject out=new JSONObject();
        if (lineup==null || !"standard".equals(lineup.optString("lineupType"))) return out;
        return out.put("home_team",sheet(lineup.optJSONObject("homeTeam"))).put("away_team",sheet(lineup.optJSONObject("awayTeam")));
    }
    private static JSONObject sheet(JSONObject team) throws JSONException {
        JSONArray starters=team==null?null:team.optJSONArray("starters"),subs=team==null?null:team.optJSONArray("subs");
        String formation=team==null?"":team.optString("formation");
        if (starters==null || starters.length()!=11 || !formation.matches("\\d(-\\d)+")) return null;
        JSONArray rows=new JSONArray(),players=new JSONArray();
        int next=0;
        for (String size:("1-"+formation).split("-")) {
            JSONArray row=new JSONArray();
            for (int i=0;i<Integer.parseInt(size) && next<11;i++) row.put(starters.getJSONObject(next++).getString("id"));
            rows.put(row);
        }
        for (JSONArray group:new JSONArray[]{starters,subs}) for (int i=0;group!=null && i<group.length();i++) {
            JSONObject p=group.getJSONObject(i);
            players.put(new JSONObject().put("id",p.getString("id")).put("knownName",p.optString("name"))
                .put("shirtNum",p.optString("shirtNumber")).put("isCaptain",p.optBoolean("isCaptain")));
        }
        return new JSONObject().put("teamId",team.getString("id")).put("players",players)
            .put("formation",new JSONObject().put("formation",formation).put("lineup",rows));
    }
}
