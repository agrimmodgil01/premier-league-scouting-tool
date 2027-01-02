package com.agrimmodgil.touchline;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * What the home screen widgets show for one club: the match that matters now, its place and form, and the other matches
 * of that day. It is worked out from schedule-v1.json and the scores saved by ClubWidget, without the network.
 */
final class ClubDay {
    /** No match lasts longer than this, with every delay counted. */
    static final long MATCH=3*MatchAlerts.HOUR+1800000L;

    static final class Game {
        final String id;
        final int week,home,away;
        final long kickoff;
        int homeScore=-1,awayScore=-1;
        boolean live,done,published;
        String clock="";
        JSONArray homeGoals=new JSONArray(),awayGoals=new JSONArray();

        Game(JSONArray row,JSONObject seen,long now) throws JSONException {
            id=row.getString(0);
            week=row.getInt(1);
            home=row.getInt(2);
            away=row.getInt(3);
            kickoff=row.isNull(4)?0L:Instant.parse(row.getString(4)).toEpochMilli();
            if (row.length()>7) {
                homeScore=row.getInt(6);
                awayScore=row.getInt(7);
                done=published=true;
            }
            if (seen!=null) {
                // A corrected result comes with the schedule. Its scorers do not.
                if (!done) {
                    homeScore=seen.getInt("home");
                    awayScore=seen.getInt("away");
                    clock=seen.optString("clock");
                    done="FT".equals(clock);
                }
                homeGoals=seen.optJSONArray("homeGoals")==null?homeGoals:seen.getJSONArray("homeGoals");
                awayGoals=seen.optJSONArray("awayGoals")==null?awayGoals:seen.getJSONArray("awayGoals");
            }
            live=!done && kickoff>0 && now>=kickoff && now<kickoff+MATCH;
        }
        boolean has(int club) { return home==club || away==club; }
        boolean scored() { return homeScore>=0; }
        /** The score with this club's goals first. */
        int own(int club) { return home==club?homeScore:awayScore; }
        int theirs(int club) { return home==club?awayScore:homeScore; }
    }

    final int club;
    final Map<Integer,String> names=new HashMap<>();
    final List<Game> games=new ArrayList<>();
    final Game main;
    int place,points;
    final String form;
    private final ZoneId zone;

    static JSONObject league(JSONObject schedule,String league) throws JSONException {
        JSONArray leagues=schedule.getJSONArray("leagues");
        for (int i=0;i<leagues.length();i++)
            if (league.equals(leagues.getJSONObject(i).getString("id"))) return leagues.getJSONObject(i);
        throw new JSONException("Missing league");
    }

    ClubDay(JSONObject schedule,String league,int club,JSONObject seen,long now,ZoneId zone) throws JSONException {
        this.club=club;
        this.zone=zone;
        JSONObject source=league(schedule,league);
        JSONArray clubs=source.getJSONArray("clubs"),rows=source.getJSONArray("matches");
        for (int i=0;i<clubs.length();i++) names.put(clubs.getJSONArray(i).getInt(0),clubs.getJSONArray(i).getString(1));
        if (!names.containsKey(club)) throw new JSONException("Missing club");
        for (int i=0;i<rows.length();i++) games.add(new Game(rows.getJSONArray(i),seen.optJSONObject(rows.getJSONArray(i).getString(0)),now));
        games.sort(Comparator.comparingLong(g->g.kickoff==0?Long.MAX_VALUE:g.kickoff));
        Game playing=null,next=null,last=null;
        StringBuilder results=new StringBuilder();
        for (Game g:games) {
            if (!g.has(club)) continue;
            if (g.done) {
                last=g;
                results.append(g.own(club)>g.theirs(club)?'W':g.own(club)<g.theirs(club)?'L':'D');
            } else if (g.live) playing=g;
            else if (next==null && (g.kickoff==0 || g.kickoff>now)) next=g;
        }
        form=results.substring(Math.max(0,results.length()-5));
        // A result stays for the rest of its day, and for twelve hours after a late kickoff.
        boolean fresh=last!=null && (sameDay(last.kickoff,now) || now<last.kickoff+12*MatchAlerts.HOUR);
        main=playing!=null?playing:fresh || next==null?last:next;
        if (main==null) throw new JSONException("No match");
        if (!published(source.optJSONArray("table"))) rank();
    }

    private LocalDate day(long time) { return Instant.ofEpochMilli(time).atZone(zone).toLocalDate(); }
    boolean sameDay(long a,long b) { return a>0 && b>0 && day(a).equals(day(b)); }
    long nextMidnight(long now) { return day(now).plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli(); }

    private boolean published(JSONArray table) throws JSONException {
        for (int i=0;table!=null && i<table.length();i++) {
            JSONArray row=table.getJSONArray(i);
            if (row.getInt(0)!=club) continue;
            place=row.getInt(1);
            points=row.getInt(2);
            return true;
        }
        return false;
    }

    /** Points, goal difference and goals scored, for a schedule without the league's own table. */
    private void rank() {
        Map<Integer,long[]> table=new HashMap<>();
        for (int code:names.keySet()) table.put(code,new long[3]);
        for (Game g:games) {
            if (!g.done || !table.containsKey(g.home) || !table.containsKey(g.away)) continue;
            for (int code:new int[]{g.home,g.away}) {
                long[] row=table.get(code);
                row[0]+=g.own(code)>g.theirs(code)?3:g.own(code)==g.theirs(code)?1:0;
                row[1]+=g.own(code)-g.theirs(code);
                row[2]+=g.own(code);
            }
        }
        long[] ours=table.get(club);
        place=1;
        for (long[] row:table.values())
            if (row[0]>ours[0] || row[0]==ours[0] && (row[1]>ours[1] || row[1]==ours[1] && row[2]>ours[2])) place++;
        points=(int)ours[0];
    }

    /**
     * The club's match first, then up to this many others of the same day: those nearest to now, in order of kickoff.
     * A day with fewer is filled up with the matches around it in the same matchweek.
     */
    List<Game> matchday(int others,long now) {
        List<Game> day=new ArrayList<>();
        for (Game g:games) if (g!=main && g.kickoff>0 && main.kickoff>0 && (sameDay(g.kickoff,main.kickoff) ||
            g.week==main.week && Math.abs(g.kickoff-main.kickoff)<96*MatchAlerts.HOUR)) day.add(g);
        day.sort(Comparator.<Game,Boolean>comparing(g->!sameDay(g.kickoff,main.kickoff)).thenComparing(g->!g.live)
            .thenComparingLong(g->Math.abs(g.kickoff-now)));
        day=new ArrayList<>(day.subList(0,Math.min(others,day.size())));
        day.sort(Comparator.<Game>comparingLong(g->g.kickoff).thenComparing(g->g.id));
        day.add(0,main);
        return day;
    }

    /** When the widgets have something new to say without any news from a match. */
    long nextChange(long now) {
        long next=Math.min(now+3*MatchAlerts.HOUR,nextMidnight(now)+30000L);
        for (Game g:matchday(6,now)) {
            if (g.kickoff<=now) continue;
            next=Math.min(next,g.kickoff+20000L);
            if (g==main && g.kickoff-MatchAlerts.HOUR>now) next=Math.min(next,g.kickoff-MatchAlerts.HOUR);
        }
        return next;
    }

    private static final Pattern JOINING=Pattern.compile("(?iu)van|von|der|den|de|del|della|da|di|do|dos|du|el|al|le|la|ter|ten|mac|ben|aït|ait");
    /** The name on a shirt, the same way as surname in dist/clubs.js. */
    static String surname(String name) {
        String[] words=name.trim().split("\\s+");
        int last=words.length-1,from=last;
        while (from>0 && JOINING.matcher(words[from-1]).matches()) from--;
        if (words[last].matches("(?iu)j[uú]nior|jr\\.?|neto|filho")) from=Math.min(from,Math.max(0,last-1));
        return String.join(" ",java.util.Arrays.copyOfRange(words,from,words.length));
    }

    /** One line for each scorer, such as "Havertz 14′, 33′ (pen)". With too many, the last line counts the rest, and a single line has only names. */
    static List<String> scorers(JSONArray goals,int limit) throws JSONException {
        Map<String,StringBuilder> lines=new java.util.LinkedHashMap<>();
        for (int i=0;i<goals.length();i++) {
            JSONObject g=goals.getJSONObject(i);
            String name=surname(g.optString("name")),kind=g.optString("kind"),key=name+("Own".equals(kind)?"|own":"");
            // A space that cannot break keeps the note beside its minute.
            String minute=g.optString("minute")+("Penalty".equals(kind)?"\u00a0(pen)":"Own".equals(kind)?"\u00a0(OG)":"");
            if (name.isEmpty()) lines.put("|"+i,new StringBuilder("Goal ").append(minute));
            else if (lines.containsKey(key)) lines.get(key).append(", ").append(minute);
            else lines.put(key,new StringBuilder(name).append('\u00a0').append(minute));
        }
        List<String> out=new ArrayList<>();
        for (StringBuilder line:lines.values()) out.add(line.toString());
        if (out.size()<=limit) return out;
        if (limit==1) {
            List<String> names=new ArrayList<>();
            for (String key:lines.keySet()) names.add(key.startsWith("|")?"Goal":key.replace("|own","\u00a0(OG)"));
            return java.util.Collections.singletonList(String.join(", ",names));
        }
        int rest=out.size()-limit+1;
        out=new ArrayList<>(out.subList(0,Math.max(0,limit-1)));
        out.add("+"+rest+" more");
        return out;
    }

    static String ordinal(int n) {
        return n+(n%100>10 && n%100<14?"th":n%10==1?"st":n%10==2?"nd":n%10==3?"rd":"th");
    }

    /** The shortest clear name: as it is when short, or the first one the press uses that fits. */
    static String shortName(String name,JSONArray press) {
        if (name.length()<=11 || press==null) return name;
        String shorter=name;
        for (int i=0;i<press.length();i++) {
            String other=press.optString(i);
            if (other.length()<=12) return other;
            if (other.length()<shorter.length()) shorter=other;
        }
        return shorter;
    }
}
