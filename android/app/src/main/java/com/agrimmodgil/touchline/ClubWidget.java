package com.agrimmodgil.touchline;

import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.Shader;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.SizeF;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.RemoteViews;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;

/**
 * Three home screen widgets for the club chosen on the My club page. They are drawn from saved data. A small job reads
 * new scores once a minute during their matches, and MatchTracker passes on what it reads for followed ones.
 * Android lets a phone that is asleep put such jobs off, which saves battery while nobody can see the widget.
 */
public abstract class ClubWidget extends AppWidgetProvider {
    public static final class Scoreboard extends ClubWidget {}
    public static final class Club extends ClubWidget {}
    public static final class Matchday extends ClubWidget {}

    /** Two numbers in turn, because planning a job under the number of the running one would stop it. */
    private static final int JOB=347, NEXT=348;
    private static final int LIGHT=0xFFF4F8F3, INK=0xFF0D1512, SOFT=0xFFDCE6DF, LIME=0xFFC2FA68;
    private static final String SCHEDULE="schedule-v1.json";
    private static final String SOURCE="https://raw.githubusercontent.com/agrimmodgil01/premier-league-scouting-tool/main/static/leagues/"+SCHEDULE;
    private static final ExecutorService work=Executors.newSingleThreadExecutor();
    private static final DateTimeFormatter TIME=DateTimeFormatter.ofPattern("HH:mm",Locale.UK);
    private static final DateTimeFormatter DAY=DateTimeFormatter.ofPattern("EEE d MMM",Locale.UK);
    /** The matches on the widgets now, so that the tracker's other matches cost nothing. Null until the first drawing. */
    private static volatile Set<String> shown;

    static Class<? extends ClubWidget> kind(String name) {
        switch (name) {
            case "scoreboard": return Scoreboard.class;
            case "club": return Club.class;
            case "matchday": return Matchday.class;
            default: return null;
        }
    }

    private static SharedPreferences store(Context c) { return c.getSharedPreferences("club-widget",Context.MODE_PRIVATE); }

    private static int[] ids(Context c,Class<?> kind) {
        int[] ids=AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c,kind));
        return ids==null?new int[0]:ids;
    }
    private static boolean placed(Context c) {
        return ids(c,Scoreboard.class).length+ids(c,Club.class).length+ids(c,Matchday.class).length>0;
    }

    /* What the page and the launcher ask for */

    static void handle(Context c,JSONObject data) throws JSONException {
        if ("club".equals(data.getString("type"))) {
            String league=data.getString("league");
            int code=data.getInt("code");
            SharedPreferences prefs=store(c);
            if (!league.matches("[a-z0-9-]{0,40}") || code==prefs.getInt("code",0) && league.equals(prefs.getString("league",""))) return;
            prefs.edit().putInt("code",code).putString("league",league).remove("live").apply();
            Context app=c.getApplicationContext();
            if (placed(app)) work.execute(()->refresh(app,JOB));
            return;
        }
        Class<? extends ClubWidget> kind=kind(data.getString("kind"));
        if (kind==null) return;
        AppWidgetManager manager=AppWidgetManager.getInstance(c);
        // The phone shows the widget and asks where it goes.
        if (!manager.isRequestPinAppWidgetSupported() || !manager.requestPinAppWidget(new ComponentName(c,kind),null,null))
            Toast.makeText(c,"Hold a finger on your home screen, then choose Widgets and Farpost.",Toast.LENGTH_LONG).show();
    }

    @Override public void onUpdate(Context c,AppWidgetManager manager,int[] ids) {
        drawSoon(c,true);
    }
    /** Not on the reading thread: a slow network must not hold up a broadcast. */
    private void drawSoon(Context c,boolean read) {
        PendingResult result=goAsync();
        Context app=c.getApplicationContext();
        new Thread(()->{
            try {
                draw(app);
                if (read) plan(app,2000L,JOB);
            } finally { if (result!=null) result.finish(); }
        }).start();
    }
    @Override public void onAppWidgetOptionsChanged(Context c,AppWidgetManager manager,int id,Bundle options) {
        // From Android 12 the launcher picks from the sizes it already has. Only the large crest depends on the height.
        drawSoon(c,false);
    }
    @Override public void onDisabled(Context c) {
        if (!placed(c)) cancel(c);
    }

    public static final class Refresh extends JobService {
        @Override public boolean onStartJob(JobParameters params) {
            Context app=getApplicationContext();
            work.execute(()->{
                refresh(app,params.getJobId()==JOB?NEXT:JOB);
                jobFinished(params,false);
            });
            return true;
        }
        @Override public boolean onStopJob(JobParameters params) { return true; }
    }

    private static void refresh(Context c,int job) {
        if (!placed(c)) return;
        try { download(c,false); } catch (Exception offline) { /* Keep the saved schedule. */ }
        try { scores(c); } catch (Exception offline) { /* Keep the last scores. */ }
        draw(c);
        plan(c,0L,job);
    }

    private static void cancel(Context c) {
        JobScheduler jobs=c.getSystemService(JobScheduler.class);
        jobs.cancel(JOB);
        jobs.cancel(NEXT);
    }

    private static void plan(Context c,long wait,int job) {
        if (!placed(c)) { cancel(c); return; }
        if (wait==0L) {
            long now=System.currentTimeMillis();
            try {
                ClubDay day=load(c,now);
                wait=Math.max(5000L,day.nextChange(now)-now);
                for (ClubDay.Game g:day.matchday(wanted(c),now)) {
                    if (g.live) wait=Math.min(wait,60000L);
                    else if (g==day.main && missing(seen(c).optJSONObject(g.id),g)) wait=Math.min(wait,300000L);
                    // The result is known, but the table and form wait for the schedule.
                    else if (g.done && !g.published) wait=Math.min(wait,1200000L);
                }
            } catch (Exception unavailable) { wait=3*MatchAlerts.HOUR; }
        }
        c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(job,new ComponentName(c,Refresh.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setMinimumLatency(wait).setOverrideDeadline(wait+Math.max(15000L,wait/20)).setPersisted(true).build());
    }

    /* Saved data */

    private static byte[] bytes(InputStream in) throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] part=new byte[16384];
        for (int n;(n=in.read(part))>0;) out.write(part,0,n);
        return out.toByteArray();
    }

    private static JSONObject schedule;
    private static synchronized JSONObject schedule(Context c) throws Exception {
        if (schedule!=null) return schedule;
        JSONObject bundled;
        try (InputStream in=c.getAssets().open("leagues/"+SCHEDULE)) { bundled=new JSONObject(new String(bytes(in),"UTF-8")); }
        try (InputStream in=new FileInputStream(new File(c.getFilesDir(),SCHEDULE))) {
            JSONObject saved=new JSONObject(new String(bytes(in),"UTF-8"));
            // An app update can carry a newer schedule, or another season's.
            if (saved.getString("season").equals(bundled.getString("season")) &&
                saved.getString("published").compareTo(bundled.getString("published"))>0) return schedule=saved;
        } catch (IOException | JSONException none) { /* Nothing downloaded yet. */ }
        return schedule=bundled;
    }

    private static void download(Context c,boolean now) throws Exception {
        SharedPreferences prefs=store(c);
        long at=System.currentTimeMillis(),last=prefs.getLong("checked",0L);
        if (!now && at>=last && at-last<1100000L) return;
        HttpURLConnection conn=(HttpURLConnection)new URL(SOURCE).openConnection();
        conn.setConnectTimeout(6000);
        conn.setReadTimeout(10000);
        conn.setUseCaches(false);
        boolean saved=new File(c.getFilesDir(),SCHEDULE).exists();
        if (saved) conn.setRequestProperty("If-None-Match",prefs.getString("etag",""));
        try {
            int code=conn.getResponseCode();
            if (code==200) {
                byte[] text=bytes(conn.getInputStream());
                JSONObject found=new JSONObject(new String(text,"UTF-8"));
                if (found.getInt("schema")!=1 || found.getJSONArray("leagues").length()==0) throw new IOException("Unknown schedule");
                File part=new File(c.getFilesDir(),SCHEDULE+".part");
                try (FileOutputStream out=new FileOutputStream(part)) { out.write(text); }
                if (!part.renameTo(new File(c.getFilesDir(),SCHEDULE))) throw new IOException("Not saved");
                synchronized (ClubWidget.class) { schedule=null; }
                prefs.edit().putString("etag",conn.getHeaderField("ETag")).apply();
            }
            if (code==200 || code==304) prefs.edit().putLong("checked",at).apply();
        } finally { conn.disconnect(); }
    }

    private static JSONObject seen(Context c) {
        try { return new JSONObject(store(c).getString("live","{}")); }
        catch (JSONException unreadable) { return new JSONObject(); }
    }

    private static ClubDay load(Context c,long now) throws Exception {
        SharedPreferences prefs=store(c);
        return new ClubDay(schedule(c),prefs.getString("league",""),prefs.getInt("code",0),seen(c),now,ZoneId.systemDefault());
    }

    /** How many other matches the placed widgets can show. */
    private static int wanted(Context c) { return ids(c,Matchday.class).length>0?6:0; }

    /* Scores */

    private static JSONObject watch(ClubDay day,ClubDay.Game g,String league) throws JSONException {
        return new JSONObject().put("league",league).put("codes",new JSONArray().put(g.home).put(g.away)).put("kickoff",g.kickoff)
            .put(String.valueOf(g.home),day.names.get(g.home)).put(String.valueOf(g.away),day.names.get(g.away));
    }

    private static void scores(Context c) throws Exception {
        long now=System.currentTimeMillis();
        ClubDay day=load(c,now);
        String league=store(c).getString("league","");
        JSONObject seen=seen(c);
        for (ClubDay.Game g:day.matchday(wanted(c),now)) {
            JSONObject last=seen.optJSONObject(g.id);
            if (!g.live && !(g==day.main && missing(last,g))) continue;
            if (MatchTracker.running && last!=null && now-last.optLong("at")<30000L) continue;
            JSONObject watch=watch(day,g,league);
            LeaguePage.follow(g.id,watch);
            MatchBoard page=null;
            // Outside England a page is large, so other matches use only the quick scores.
            if (!LeaguePage.covers(g.id) || g==day.main || !QuickScores.covers(watch)) page=MatchBoard.read(g.id);
            if (LeaguePage.covers(g.id)) try { QuickScores.find(g.id,watch,1); } catch (Exception unavailable) { /* Use the page. */ }
            keep(c,g.id,MatchBoard.newest(g.id,watch,page),g==day.main);
        }
    }

    private static boolean missing(JSONObject last,ClubDay.Game g) {
        int known=last==null?0:length(last,"homeGoals")+length(last,"awayGoals");
        return g.done && known!=g.homeScore+g.awayScore && System.currentTimeMillis()<g.kickoff+6*MatchAlerts.HOUR;
    }
    private static int length(JSONObject o,String key) { return o.optJSONArray(key)==null?0:o.optJSONArray(key).length(); }

    /** Saves a score, and for the club's own match its scorers. Answers whether the widgets have something new. */
    private static boolean keep(Context c,String id,MatchBoard board,boolean scorers) {
        int[] score=board==null?null:board.scores();
        if (score==null) return false;
        try {
            long now=System.currentTimeMillis();
            JSONObject last=seen(c).optJSONObject(id);
            JSONObject entry=new JSONObject().put("home",score[0]).put("away",score[1]).put("clock",board.clock).put("at",now);
            long asked=last==null?0L:last.optLong("asked");
            if (last!=null) for (String key:new String[]{"homeGoals","awayGoals"}) if (last.has(key)) entry.put(key,last.getJSONArray(key));
            if (scorers && length(entry,"homeGoals")+length(entry,"awayGoals")!=score[0]+score[1] && Math.abs(now-asked)>12000L) {
                asked=now;
                JSONArray[] goals=MatchBoard.scorers(c,id);
                if (goals!=null) entry.put("homeGoals",goals[0]).put("awayGoals",goals[1]);
            }
            entry.put("asked",asked);
            synchronized (ClubWidget.class) {
                JSONObject all=seen(c);
                // Matches of the last week are enough.
                for (String key:keys(all)) if (now-all.getJSONObject(key).optLong("at")>7*24*MatchAlerts.HOUR) all.remove(key);
                store(c).edit().putString("live",all.put(id,entry).toString()).commit();
            }
            return last==null || !plain(last).equals(plain(entry));
        } catch (JSONException unreadable) { return false; }
    }
    private static java.util.List<String> keys(JSONObject o) {
        java.util.List<String> keys=new java.util.ArrayList<>();
        o.keys().forEachRemaining(keys::add);
        return keys;
    }
    private static String plain(JSONObject entry) {
        return entry.optInt("home")+"|"+entry.optInt("away")+"|"+entry.optString("clock")+"|"+entry.optJSONArray("homeGoals")+entry.optJSONArray("awayGoals");
    }

    /** From MatchTracker, on its own reading thread, for every score it reads. */
    static void live(Context c,String id,MatchBoard board) {
        Context app=c.getApplicationContext();
        Set<String> matches=shown;
        if (matches==null) {
            shown=Collections.emptySet();
            work.execute(()->draw(app));
            return;
        }
        if (!matches.contains(id)) return;
        boolean main=id.equals(store(c).getString("main",""));
        if (keep(app,id,board,main)) work.execute(()->draw(app));
    }

    /* Drawing */

    /** A club's colours, ground and short name, from the themes. */
    static final class Look {
        int kit=0xFF2C6B49,deep=0xFF0F2A1C;
        String ground="";
        JSONArray press;
        boolean pale() { return .3*Color.red(kit)+.59*Color.green(kit)+.11*Color.blue(kit)>.55*255; }
    }
    private static Map<Integer,Look> looks;
    private static synchronized Look look(Context c,int code) {
        if (looks==null) {
            looks=new HashMap<>();
            try (InputStream in=c.getAssets().open("themes.js")) {
                String text=new String(bytes(in),"UTF-8");
                JSONArray clubs=new JSONArray(text.substring(text.indexOf('['),text.lastIndexOf(']')+1));
                for (int i=0;i<clubs.length();i++) {
                    JSONObject club=clubs.getJSONObject(i);
                    Look look=new Look();
                    look.kit=Color.parseColor(club.getString("kit"));
                    look.deep=Color.parseColor(club.getString("kitDeep"));
                    look.ground=club.optString("ground");
                    look.press=club.optJSONArray("press");
                    looks.put(club.getInt("code"),look);
                }
            } catch (Exception unreadable) { /* Plain green for every club. */ }
        }
        return looks.getOrDefault(code,new Look());
    }

    private static final Map<String,Bitmap> crests=new HashMap<>();
    private static synchronized Bitmap crest(Context c,int code,boolean large) {
        return crests.computeIfAbsent((large?"":"small/")+code,path->{
            try (InputStream in=c.getAssets().open("team-assets/"+path+".png")) { return BitmapFactory.decodeStream(in); }
            catch (IOException missing) { return null; }
        });
    }

    /** The club's crest, larger than the card and cut off at its rounded edge. */
    private static Bitmap art(Context c,int code,int width,int height,float size,float right,float top) {
        Bitmap crest=crest(c,code,true);
        if (crest==null) return null;
        float scale=Math.min(2.5f,c.getResources().getDisplayMetrics().density),radius=28*scale;
        int w=Math.round(width*scale),h=Math.round(height*scale);
        Bitmap drawn=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888),out=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        float side=size*scale,fit=side/Math.max(crest.getWidth(),crest.getHeight());
        float cw=crest.getWidth()*fit,ch=crest.getHeight()*fit,x=w-side-right*scale+(side-cw)/2,y=top*scale+(side-ch)/2;
        Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
        new Canvas(drawn).drawBitmap(crest,new Rect(0,0,crest.getWidth(),crest.getHeight()),new android.graphics.RectF(x,y,x+cw,y+ch),paint);
        paint.setShader(new BitmapShader(drawn,Shader.TileMode.CLAMP,Shader.TileMode.CLAMP));
        new Canvas(out).drawRoundRect(-2*radius,0,w,h,radius,radius,paint);
        return out;
    }

    private static RemoteViews layout(Context c,int id) { return new RemoteViews(c.getPackageName(),id); }

    private static String time(long at) { return at==0L?"TBC":TIME.format(Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault())); }
    private static String date(ClubDay day,long at,long now) {
        return at==0L?"Date to be confirmed":day.sameDay(at,now)?"Today":day.sameDay(at,day.nextMidnight(now))?"Tomorrow":
            DAY.format(Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()));
    }
    private static String weekday(long at) { return DateTimeFormatter.ofPattern("EEE",Locale.UK).format(Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault())); }
    private static String minute(ClubDay.Game g) {
        return "HT".equals(g.clock)?"Half time":g.clock.isEmpty() || "Soon".equals(g.clock)?"Started":g.clock;
    }
    private static String shortName(Context c,ClubDay day,int code) {
        return ClubDay.shortName(day.names.get(code),look(c,code).press);
    }

    /** Opens the match, or its preview before kickoff. */
    private static PendingIntent open(Context c,ClubDay.Game g) {
        boolean preview=!g.done && !g.live;
        Intent open=new Intent(c,ScoutingActivity.class).setAction("com.agrimmodgil.touchline."+(preview?"WIDGET_PREVIEW":"WIDGET"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("fixture",g.id).putExtra("preview",preview).putExtra("league",store(c).getString("league",""));
        return PendingIntent.getActivity(c,Integer.parseInt(g.id),open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }

    private static RemoteViews empty(Context c) {
        RemoteViews v=layout(c,R.layout.widget_empty);
        v.setOnClickPendingIntent(R.id.widget_root,PendingIntent.getActivity(c,JOB,new Intent(c,ScoutingActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE));
        return v;
    }

    private static void state(RemoteViews v,ClubDay.Game g,String text) {
        v.setTextViewText(R.id.state,text);
        v.setInt(R.id.state,"setBackgroundResource",g.live?R.drawable.widget_pill:0);
        v.setTextColor(R.id.state,g.live?Color.WHITE:SOFT);
    }

    private static RemoteViews scoreboard(Context c,ClubDay day,long now,boolean small,int height) throws JSONException {
        ClubDay.Game g=day.main;
        boolean started=g.live || g.done;
        RemoteViews v=layout(c,!small?R.layout.widget_score:started?R.layout.widget_score_small:R.layout.widget_soon_small);
        v.setInt(R.id.glow_home,"setColorFilter",look(c,g.home).kit);
        v.setInt(R.id.glow_away,"setColorFilter",look(c,g.away).kit);
        v.setImageViewBitmap(R.id.home_crest,crest(c,g.home,false));
        v.setImageViewBitmap(R.id.away_crest,crest(c,g.away,false));
        v.setTextViewText(R.id.score,g.scored()?g.homeScore+" – "+g.awayScore:time(g.kickoff));
        boolean soon=!started && g.kickoff>now && g.kickoff-now<=MatchAlerts.HOUR+60000L;
        state(v,g,g.live?minute(g):g.done?day.sameDay(g.kickoff,now)?"Full time":"Full time, "+date(day,g.kickoff,now):date(day,g.kickoff,now));
        if (!small || !started) {
            // The last hour counts down by itself, without waking the app.
            v.setViewVisibility(R.id.state,soon?View.GONE:View.VISIBLE);
            v.setViewVisibility(R.id.count,soon?View.VISIBLE:View.GONE);
            // The words come first: on its own, the clock takes them only from its next tick.
            if (soon) v.setString(R.id.count,"setFormat","Kicks off in %s");
            if (soon) v.setChronometer(R.id.count,SystemClock.elapsedRealtime()+g.kickoff-now,"Kicks off in %s",true);
        }
        if (!small) {
            int lines=!started?0:height<135?1:height<165?2:3;
            for (boolean home:new boolean[]{true,false}) {
                List<String> goals=lines==0?Collections.emptyList():ClubDay.scorers(home?g.homeGoals:g.awayGoals,lines);
                v.setTextViewText(home?R.id.home_name:R.id.away_name,shortName(c,day,home?g.home:g.away));
                v.setTextViewText(home?R.id.home_scorers:R.id.away_scorers,String.join("\n",goals));
                v.setInt(home?R.id.home_scorers:R.id.away_scorers,"setMaxLines",Math.max(1,lines));
                v.setViewVisibility(home?R.id.home_scorers:R.id.away_scorers,goals.isEmpty()?View.GONE:View.VISIBLE);
            }
            String ground=look(c,g.home).ground;
            v.setViewVisibility(R.id.foot,started || ground.isEmpty() || height<135?View.GONE:View.VISIBLE);
            v.setTextViewText(R.id.ground,ground);
        } else if (started) {
            int[] latest=latest(g);
            v.setViewVisibility(R.id.line,latest==null?View.GONE:View.VISIBLE);
            v.setViewVisibility(R.id.latest,latest==null?View.GONE:View.VISIBLE);
            if (latest!=null) {
                JSONArray goals=latest[0]==0?g.homeGoals:g.awayGoals;
                v.setImageViewBitmap(R.id.latest_crest,crest(c,latest[0]==0?g.home:g.away,false));
                v.setTextViewText(R.id.latest_goal,ClubDay.scorers(new JSONArray().put(goals.getJSONObject(latest[1])),1).get(0));
            }
        }
        v.setContentDescription(R.id.widget_root,description(day,g,now));
        v.setOnClickPendingIntent(R.id.widget_root,open(c,g));
        return v;
    }

    /** The side and place in its list of the last goal. */
    private static int[] latest(ClubDay.Game g) throws JSONException {
        int[] found=null;
        String at="";
        for (int side=0;side<2;side++) {
            JSONArray goals=side==0?g.homeGoals:g.awayGoals;
            for (int i=0;i<goals.length();i++) {
                String time=goals.getJSONObject(i).optString("at");
                if (found==null || time.compareTo(at)>=0) { found=new int[]{side,i}; at=time; }
            }
        }
        return found;
    }

    private static String description(ClubDay day,ClubDay.Game g,long now) {
        return day.names.get(g.home)+(g.scored()?" "+g.homeScore+", "+day.names.get(g.away)+" "+g.awayScore+", "+(g.done?"full time":minute(g)):
            " against "+day.names.get(g.away)+", "+date(day,g.kickoff,now)+" at "+time(g.kickoff));
    }

    private static RemoteViews club(Context c,ClubDay day,long now,boolean small,int height) {
        ClubDay.Game g=day.main;
        boolean home=g.home==day.club;
        int other=home?g.away:g.home;
        Look look=look(c,day.club);
        int ink=look.pale()?INK:LIGHT;
        RemoteViews v=layout(c,small?R.layout.widget_club_small:R.layout.widget_club);
        v.setInt(R.id.kit,"setColorFilter",look.kit);
        v.setInt(R.id.kit_deep,"setColorFilter",look.deep);
        v.setViewVisibility(R.id.kit_deep,look.pale()?View.GONE:View.VISIBLE);
        v.setImageViewBitmap(R.id.art,small?art(c,day.club,172,height,122,-24,-14):art(c,day.club,170,height,Math.min(height*1.2f,230),-66,height*-.1f));
        String score=g.scored()?g.own(day.club)+" – "+g.theirs(day.club):"",label,headline,detail;
        String result=!g.done?"":g.own(day.club)>g.theirs(day.club)?"Won ":g.own(day.club)<g.theirs(day.club)?"Lost ":"Drew ";
        if (small) {
            headline=g.scored()?result+score:time(g.kickoff);
            detail=(g.live?minute(g)+" ":"")+"v "+shortName(c,day,other)+(g.live || g.done?"":day.sameDay(g.kickoff,now)?home?", home":", away":"");
            if (!g.live && !g.done && !day.sameDay(g.kickoff,now)) { headline=shortName(c,day,other); detail=date(day,g.kickoff,now)+", "+time(g.kickoff); }
        } else {
            label=g.live?minute(g)+(look(c,g.home).ground.isEmpty()?"":" at "+look(c,g.home).ground):
                g.done?day.sameDay(g.kickoff,now)?"Full time":"Full time, "+date(day,g.kickoff,now):date(day,g.kickoff,now)+(g.kickoff==0L?"":" at "+time(g.kickoff));
            headline=g.done?result+score:g.scored()?shortName(c,day,day.club)+" "+score:day.names.get(other);
            detail=g.scored()?"v "+day.names.get(other):home?"Home":"Away";
            // A low card has room for two lines above the table position.
            boolean low=height<140;
            v.setViewVisibility(R.id.detail,low?View.GONE:View.VISIBLE);
            if (low) label=g.live?minute(g)+" v "+shortName(c,day,other):g.done?"Full time v "+shortName(c,day,other):label+(home?", home":", away");
            v.setTextViewText(R.id.label,label);
            v.setTextColor(R.id.label,ink);
            v.setTextViewText(R.id.place,ClubDay.ordinal(day.place)+" · "+day.points+(day.points==1?" pt":" pts"));
            v.setTextColor(R.id.place,ink);
            int[] dots={R.id.form_1,R.id.form_2,R.id.form_3,R.id.form_4,R.id.form_5};
            for (int i=0;i<day.form.length();i++) {
                boolean won=day.form.charAt(i)=='W';
                v.setViewVisibility(dots[i],View.VISIBLE);
                v.setTextViewText(dots[i],day.form.substring(i,i+1));
                v.setInt(dots[i],"setBackgroundResource",!won?R.drawable.widget_dot_dim:look.pale()?R.drawable.widget_dot_dark:R.drawable.widget_dot_light);
                v.setTextColor(dots[i],won?look.pale()?LIGHT:INK:LIGHT);
            }
        }
        v.setTextViewText(R.id.headline,headline);
        v.setTextColor(R.id.headline,ink);
        v.setTextViewText(R.id.detail,detail);
        v.setTextColor(R.id.detail,ink);
        v.setContentDescription(R.id.widget_root,description(day,g,now));
        v.setOnClickPendingIntent(R.id.widget_root,open(c,g));
        return v;
    }

    private static RemoteViews matchday(Context c,ClubDay day,long now,boolean small,int rows) throws Exception {
        RemoteViews v=layout(c,R.layout.widget_day);
        List<ClubDay.Game> games=day.matchday(Math.max(1,rows-1),now);
        boolean live=false,done=true,week=false;
        for (ClubDay.Game g:games) { live|=g.live; done&=g.done; week|=g!=day.main && !day.sameDay(g.kickoff,day.main.kickoff); }
        String on=date(day,day.main.kickoff,now);
        v.setTextViewText(R.id.label,live?"Live now":week?"Matchweek "+day.main.week:done?on.equals("Today")?small?"Results":"Today’s results":small?on:"Results, "+on:on);
        v.setViewVisibility(R.id.league,small?View.GONE:View.VISIBLE);
        v.setTextViewText(R.id.league,leagueName(c));
        v.removeAllViews(R.id.rows);
        // On a day with few matches the rows keep their height.
        v.setFloat(R.id.rows,"setWeightSum",Math.max(games.size(),rows*.75f));
        for (ClubDay.Game g:games) {
            RemoteViews row=layout(c,small?R.layout.widget_day_row_small:R.layout.widget_day_row);
            if (!small) {
                row.setTextViewText(R.id.home_name,shortName(c,day,g.home));
                row.setTextViewText(R.id.away_name,shortName(c,day,g.away));
            }
            row.setImageViewBitmap(R.id.home_crest,crest(c,g.home,false));
            row.setImageViewBitmap(R.id.away_crest,crest(c,g.away,false));
            row.setTextViewText(R.id.score,g.scored()?g.homeScore+" – "+g.awayScore:
                day.sameDay(g.kickoff,day.main.kickoff) && !(week && !day.sameDay(g.kickoff,now))?time(g.kickoff):weekday(g.kickoff));
            row.setTextColor(R.id.score,g.scored()?Color.WHITE:LIME);
            row.setInt(R.id.score,"setBackgroundResource",g.live?R.drawable.widget_pill:0);
            if (g.has(day.club)) row.setInt(R.id.match_row,"setBackgroundResource",R.drawable.widget_own);
            row.setContentDescription(R.id.match_row,description(day,g,now));
            row.setOnClickPendingIntent(R.id.match_row,open(c,g));
            v.addView(R.id.rows,row);
        }
        v.setOnClickPendingIntent(R.id.widget_root,open(c,day.main));
        return v;
    }

    private static String leagueName(Context c) {
        try (InputStream in=c.getAssets().open("season.js")) {
            String text=new String(bytes(in),"UTF-8"),league=store(c).getString("league","");
            JSONArray leagues=new JSONObject(text.substring(text.indexOf('{'),text.lastIndexOf('}')+1)).getJSONArray("leagues");
            for (int i=0;i<leagues.length();i++) if (league.equals(leagues.getJSONObject(i).getString("id"))) return leagues.getJSONObject(i).getString("name");
        } catch (IOException | JSONException unreadable) { /* The list works without it. */ }
        return "";
    }

    static RemoteViews size(Context c,Class<?> kind,ClubDay day,long now,int width,int height) throws Exception {
        boolean small=width<230;
        if (kind==Scoreboard.class) return scoreboard(c,day,now,small,height);
        if (kind==Club.class) return club(c,day,now,small,height);
        return matchday(c,day,now,small,Math.max(2,small?(height-45)/52:(height-52)/40));
    }

    private static RemoteViews views(Context c,Class<?> kind,ClubDay day,long now,Bundle options) throws Exception {
        int width=options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,0),height=options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT,0);
        if (width<=0 || height<=0) { width=320; height=172; }
        List<SizeF> sizes=Build.VERSION.SDK_INT<31?null:options.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
        if (sizes==null || sizes.isEmpty()) return size(c,kind,day,now,width,height);
        // Upright and sideways, each drawn for its own size.
        Map<SizeF,RemoteViews> each=new LinkedHashMap<>();
        for (SizeF s:sizes.subList(0,Math.min(4,sizes.size()))) each.put(s,size(c,kind,day,now,Math.round(s.getWidth()),Math.round(s.getHeight())));
        return new RemoteViews(each);
    }

    private static void draw(Context c) {
        AppWidgetManager manager=AppWidgetManager.getInstance(c);
        if (!placed(c)) return;
        long now=System.currentTimeMillis();
        ClubDay day=null;
        try {
            day=load(c,now);
            Set<String> on=new HashSet<>();
            for (ClubDay.Game g:day.matchday(wanted(c),now)) on.add(g.id);
            shown=on;
            if (!day.main.id.equals(store(c).getString("main",""))) store(c).edit().putString("main",day.main.id).apply();
        } catch (Exception none) { shown=Collections.emptySet(); }
        for (Class<?> kind:new Class<?>[]{Scoreboard.class,Club.class,Matchday.class}) for (int id:ids(c,kind)) {
            try { manager.updateAppWidget(id,day==null?empty(c):views(c,kind,day,now,manager.getAppWidgetOptions(id))); }
            catch (Exception failed) { android.util.Log.w("Touchline","Widget not drawn",failed); }
        }
    }

    /** The widget as a picture of this many dp, for the page that offers it. Call it from the main thread. */
    static Bitmap picture(Context c,Class<?> kind,int width,int height) throws Exception {
        long now=System.currentTimeMillis();
        return paint(c,size(c,kind,load(c,now),now,width,height),width,height);
    }
    static Bitmap paint(Context c,RemoteViews views,int width,int height) {
        float density=c.getResources().getDisplayMetrics().density;
        int w=Math.round(width*density),h=Math.round(height*density);
        FrameLayout host=new FrameLayout(c);
        host.addView(views.apply(c,host));
        host.measure(View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(h,View.MeasureSpec.EXACTLY));
        host.layout(0,0,w,h);
        Bitmap out=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        host.draw(new Canvas(out));
        return out;
    }

    /** Answers the page's own address for a picture, from the thread that loads it. */
    static InputStream page(android.app.Activity c,String name) {
        Class<? extends ClubWidget> kind=kind(name);
        if (kind==null) return null;
        FutureTask<Bitmap> drawn=new FutureTask<>(()->picture(c,kind,358,kind==Matchday.class?232:172));
        c.runOnUiThread(drawn);
        try {
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            drawn.get(4,TimeUnit.SECONDS).compress(Bitmap.CompressFormat.PNG,100,out);
            return new ByteArrayInputStream(out.toByteArray());
        } catch (Exception unavailable) { return null; }
    }
}
