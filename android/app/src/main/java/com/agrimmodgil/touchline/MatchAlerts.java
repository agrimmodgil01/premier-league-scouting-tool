package com.agrimmodgil.touchline;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HashMap;
import java.util.Set;

/** A single network-constrained background job for all opted-in fixtures. */
public class MatchAlerts extends JobService {
    static final int REQUEST = 343;
    static final String CHANNEL = "match-events";
    enum MatchSound {
        KICKOFF("FIRST_HALF_START", "Kickoff whistle", R.raw.whistle_kickoff),
        HALF_TIME("FIRST_HALF_END", "Half time whistle", R.raw.whistle_halftime),
        FULL_TIME("SECOND_HALF_END", "Full time whistle", R.raw.whistle_fulltime),
        GOAL("GOAL", "Goal cheer", R.raw.goal_cheer);

        final String event, name;
        final int sound;
        MatchSound(String event, String name, int sound) {
            this.event=event;
            this.name=name;
            this.sound=sound;
        }
    }
    static final long HOUR = 3600000L;
    static final long LINEUP_WINDOW = 2*HOUR;
    static long reminderLead(Context c) {
        return store(c).getInt("leadMinutes",15)*60000L;
    }

    static boolean muted(Context c,String event) {
        return store(c).getStringSet("disabledEvents",java.util.Collections.emptySet()).contains(event);
    }
    private volatile Thread worker;

    static SharedPreferences store(Context c) {
        return c.getSharedPreferences("match-alerts-2026", MODE_PRIVATE);
    }

    static void handle(ScoutingActivity activity, String json,androidx.webkit.JavaScriptReplyProxy reply) {
        try {
            JSONObject data = new JSONObject(json);
            SharedPreferences prefs = store(activity);
            String type=data.optString("type");
            if ("settings".equals(type)) {
                int minutes=data.getInt("minutes");
                JSONArray disabled=data.getJSONArray("disabled");
                if (minutes<1 || minutes>120 || disabled.length()>40) return;
                Set<String> events=new HashSet<>();
                for (int i=0;i<disabled.length();i++) events.add(disabled.getString(i));
                if (minutes!=prefs.getInt("leadMinutes",15) ||
                        !events.equals(prefs.getStringSet("disabledEvents",java.util.Collections.emptySet()))) {
                    prefs.edit().putInt("leadMinutes",minutes).putStringSet("disabledEvents",events).apply();
                    schedule(activity);
                }
                return;
            }
            if ("preview-sound".equals(type)) {
                activity.alertPreview.play(activity,data.getString("event"),data.getInt("request"),reply);
                return;
            }
            if ("stop-sound".equals(type)) {
                activity.alertPreview.stop();
                return;
            }
            if ("tracker".equals(type) || "tracker-status".equals(type)) {
                if ("tracker".equals(type)) MatchTracker.configure(activity,data.getBoolean("enabled"));
                reply.postMessage(MatchTracker.status(activity));
                // Transfer verified team sheets received while the WebView was closed.
                long now=System.currentTimeMillis();
                for (String key:prefs.getAll().keySet()) {
                    if (!key.matches("sheet[0-9]{7}")) continue;
                    JSONObject sheet=new JSONObject(prefs.getString(key,"{}"));
                    if (sheet.optLong("kickoff")+4*HOUR<now) prefs.edit().remove(key).apply();
                    else reply.postMessage("sheet:"+sheet);
                }
                return;
            }
            if ("batch".equals(data.optString("type"))) {
                SharedPreferences.Editor edit = prefs.edit();
                JSONArray add = data.getJSONArray("add"), remove = data.getJSONArray("remove");
                for (int i=0; i<remove.length(); i++) {
                    String key = remove.getString(i);
                    if (key.matches("[0-9]{7}")) edit.remove(key).remove("seen"+key);
                }
                for (int i=0; i<add.length(); i++) {
                    JSONObject watch = add.getJSONObject(i);
                    String key = watch.getString("id");
                    if (key.matches("[0-9]{7}")) edit.putString(key,watch.toString());
                }
                edit.apply();
                if (add.length()>0) enableNotifications(activity);
                schedule(activity);
                return;
            }
            String id = data.getString("id");
            if (!id.matches("[0-9]{7}")) return;
            switch (data.getString("type")) {
                case "watch":
                    prefs.edit().putString(id, data.toString()).remove("seen"+id).apply();
                    enableNotifications(activity);
                    schedule(activity);
                    break;
                case "off":
                    prefs.edit().remove(id).remove("seen"+id).apply();
                    schedule(activity);
                    break;
                case "reminder":
                    JSONObject saved=new JSONObject(prefs.getString(id,"{}"));
                    if (saved.optLong("kickoff")==data.getLong("kickoff"))
                        remind(activity,id,saved,System.currentTimeMillis());
                    break;
                case "event":
                    JSONObject incident=data.optJSONObject("incident");
                    String key=data.getString("key");
                    if (MatchBoard.isGoal(incident)) {
                        if (claim(activity,id,key) && !muted(activity,incident.optString("eventType"))) MatchBoard.goal(activity.getApplicationContext(),id,key,incident,null,
                            data.getString("title"),data.getString("body"));
                    } else send(activity,id,key,data.getString("title"),data.getString("body"),
                            incident==null ? "" : incident.optString("eventType"));
                    break;
                case "reschedule":
                    if (prefs.contains(id)) {
                        JSONObject watch=new JSONObject(prefs.getString(id,"{}"));
                        watch.put("kickoff",data.getLong("kickoff"));
                        prefs.edit().putString(id,watch.toString()).apply();
                        schedule(activity);
                    }
                    break;
            }
        } catch (JSONException ignored) { /* Reject incomplete messages. */ }
    }

    static void ensureChannels(Context context) {
        NotificationManager manager=context.getSystemService(NotificationManager.class);
        ArrayList<NotificationChannel> channels=new ArrayList<>();
        channels.add(new NotificationChannel(CHANNEL,"Match alerts",NotificationManager.IMPORTANCE_HIGH));
        AudioAttributes audio=new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        for (MatchSound alert:MatchSound.values()) {
            // The channel and its sound URI survive upgrades, while numeric resource IDs can change.
            String file=context.getResources().getResourceEntryName(alert.sound);
            NotificationChannel channel=new NotificationChannel(file,alert.name,NotificationManager.IMPORTANCE_HIGH);
            channel.setSound(Uri.parse("android.resource://"+context.getPackageName()+"/raw/"+file),audio);
            channels.add(channel);
        }
        manager.createNotificationChannels(channels);
    }

    static String eventChannel(Context context,NotificationManager manager,String event) {
        for (MatchSound alert:MatchSound.values()) {
            if (!alert.event.equals(event)) continue;
            // Respect existing users who already silenced or disabled match alerts.
            NotificationChannel base=manager.getNotificationChannel(CHANNEL);
            if (base!=null && (base.getImportance()<NotificationManager.IMPORTANCE_DEFAULT || base.getSound()==null))
                return CHANNEL;
            String id=context.getResources().getResourceEntryName(alert.sound);
            if (manager.getNotificationChannel(id)==null) ensureChannels(context);
            return id;
        }
        return CHANNEL;
    }

    static void enableNotifications(Activity activity) {
        NotificationManager manager = activity.getSystemService(NotificationManager.class);
        ensureChannels(activity);
        if (Build.VERSION.SDK_INT>=33 && activity.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                !=PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},REQUEST);
        } else if (!manager.areNotificationsEnabled()) {
            Toast.makeText(activity,"Phone notifications are disabled. In-app alerts are on.",Toast.LENGTH_LONG).show();
        }
    }

    private static synchronized boolean claim(Context c,String id,String key) {
        SharedPreferences prefs=store(c);
        if (!prefs.contains(id)) return false;
        Set<String> seen=new HashSet<>(prefs.getStringSet("seen"+id,new HashSet<>()));
        if (!seen.add(key)) return false;
        prefs.edit().putStringSet("seen"+id,seen).apply();
        return true;
    }

    static PendingIntent openMatch(Context c,String id) {
        return openMatch(c,id,"");
    }

    static PendingIntent openMatch(Context c,String id,String event) {
        Intent open=new Intent(c,ScoutingActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        boolean lineup="LINEUPS".equals(event),preview="REMINDER".equals(event);
        open.putExtra("fixture",id).putExtra("lineup",lineup).putExtra("preview",preview);
        // PendingIntent identity ignores extras. Use a separate action for Preview.
        if (preview) open.setAction("com.agrimmodgil.touchline.PREVIEW");
        int request=lineup?-Integer.parseInt(id):Integer.parseInt(id);
        return PendingIntent.getActivity(c,request,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }

    private static void send(Context c,String id,String key,String title,String body,String event) {
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled() || !claim(c,id,key) || muted(c,event)) return;
        Notification notice=new Notification.Builder(c,eventChannel(c,manager,event)).setSmallIcon(R.drawable.alert_icon)
            .setContentTitle(title).setContentText(body).setAutoCancel(true).setContentIntent(openMatch(c,id,event))
            .setGroup("fixture-"+id).setTimeoutAfter("REMINDER".equals(event)?reminderLead(c):4*HOUR).build();
        try { manager.notify(id,key.hashCode(),notice); } catch (SecurityException ignored) { /* Permission revoked. */ }
    }

    static void schedule(Context c) {
        MatchTracker.plan(c);
        SharedPreferences prefs=store(c);
        long now=System.currentTimeMillis(),next=Long.MAX_VALUE;
        for (String id:prefs.getAll().keySet()) {
            if (!id.matches("[0-9]{7}")) continue;
            try {
                JSONObject watch=new JSONObject(prefs.getString(id,"{}"));
                long kickoff=watch.optLong("kickoff");
                if (kickoff==0) continue;
                if (now>kickoff+4*HOUR) {
                    prefs.edit().remove(id).remove("seen"+id).apply();
                } else {
                    next=Math.min(next,Math.max(30000L,nextCheck(c,id,kickoff)-now));
                    if (muted(c,"REMINDER")) continue;
                    long due=kickoff-reminderLead(c);
                    if (due>now) next=Math.min(next,due-now);
                    else remind(c,id,watch,now);
                }
            } catch (JSONException ignored) {}
        }
        JobScheduler jobs=c.getSystemService(JobScheduler.class);
        if (next==Long.MAX_VALUE) { jobs.cancel(REQUEST); return; }
        jobs.schedule(new JobInfo.Builder(REQUEST,new ComponentName(c,MatchAlerts.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(next)
            .setOverrideDeadline(next+30000L).setPersisted(true).build());
    }

    private static String label(String type) {
        switch (type) {
            case "FIRST_HALF_START": return "Kickoff";
            case "FIRST_HALF_END": return "Half time";
            case "SECOND_HALF_START": return "Second half";
            case "SECOND_HALF_END": return "Full time";
            case "GOAL": return "Goal";
            case "OWN_GOAL": return "Own goal";
            case "PENALTY_SCORED": return "Penalty scored";
            case "PENALTY_WON": case "PENALTY_AWARDED": case "VAR_PENALTY_AWARDED": return "Penalty awarded";
            case "PENALTY_MISSED": return "Penalty missed";
            case "PENALTY_SAVED": return "Penalty saved";
            case "RED_CARD": return "Red card";
            case "SECOND_YELLOW": case "SECOND_YELLOW_CARD": return "Second yellow · red card";
            case "GOAL_DISALLOWED": case "VAR_GOAL_DISALLOWED": return "Goal disallowed";
            case "VAR_GOAL_AWARDED": return "Goal confirmed by VAR";
            case "VAR_PENALTY_OVERTURNED": return "Penalty overturned";
            case "VAR_RED_CARD_OVERTURNED": return "Red card overturned";
            case "MATCH_SUSPENDED": return "Match suspended";
            default: return null;
        }
    }

    static String fetch(String path) throws Exception {
        URL url=new URL("https://sdp-prem-prod.premier-league-prod.pulselive.com/api/"+path);
        HttpURLConnection conn=(HttpURLConnection)url.openConnection();
        conn.setUseCaches(false);
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(5000);
        conn.setReadTimeout(6000);
        conn.setRequestProperty("Origin","https://www.premierleague.com");
        StringBuilder text=new StringBuilder();
        try (BufferedReader reader=new BufferedReader(new InputStreamReader(conn.getInputStream(),"UTF-8"))) {
            String line;
            while ((line=reader.readLine())!=null) text.append(line);
        } finally { conn.disconnect(); }
        return text.toString();
    }

    static void remind(Context c,String id,JSONObject watch,long now) throws JSONException {
        long kickoff=watch.optLong("kickoff"),due=kickoff-reminderLead(c);
        // Allow brief scheduling delays, but don't replay missed alerts on a late follow or restart.
        if (muted(c,"REMINDER") || now>=kickoff || now<due || now>=due+120000L || watch.optLong("since")>due) return;
        if (new JSONObject(store(c).getString(id,"{}")).optLong("kickoff")!=kickoff) return;
        long minutes=(kickoff-now+59999L)/60000L;
        String localTime=android.text.format.DateFormat.getTimeFormat(c).format(new java.util.Date(kickoff));
        send(c,id,"reminder:"+kickoff,"Kickoff in "+minutes+(minutes==1?" minute":" minutes"),watch.getString("title")+" · "+localTime,"REMINDER");
    }

    static long nextCheck(Context context,String id,long kickoff) {
        return muted(context,"LINEUPS") || store(context).getStringSet("seen"+id,new HashSet<>()).contains("lineups")
                ? kickoff : kickoff-LINEUP_WINDOW;
    }

    static boolean completeSheet(JSONObject team,JSONObject watch) throws JSONException {
        if (team==null || !watch.has(team.getString("teamId"))) return false;
        JSONObject shape=team.optJSONObject("formation");
        JSONArray rows=shape==null?null:shape.optJSONArray("lineup");
        if (rows==null || rows.length()<2 || rows.getJSONArray(0).length()!=1) return false;
        Set<String> roster=new HashSet<>(), starters=new HashSet<>();
        JSONArray players=team.getJSONArray("players");
        for (int i=0;i<players.length();i++) {
            JSONObject player=players.getJSONObject(i);
            if (!(player.optString("knownName")+player.optString("firstName")+player.optString("lastName")).trim().isEmpty())
                roster.add(player.getString("id"));
        }
        StringBuilder formation=new StringBuilder();
        for (int r=0;r<rows.length();r++) {
            JSONArray row=rows.getJSONArray(r);
            if (r>1) formation.append('-');
            if (r>0) formation.append(row.length());
            for (int i=0;i<row.length();i++) {
                String id=row.getString(i);
                if (!roster.contains(id) || !starters.add(id)) return false;
            }
        }
        return starters.size()==11 && formation.toString().equals(shape.optString("formation"));
    }

    static void check(Context context,String id,JSONObject watch,MatchBoard board) throws Exception {
        long now=System.currentTimeMillis(),kickoff=watch.getLong("kickoff");
        if (now<kickoff) {
            remind(context,id,watch,now);
            if (now<nextCheck(context,id,kickoff)) return;
            JSONObject data=new JSONObject(fetch("v3/matches/"+id+"/lineups"));
            JSONObject home=data.optJSONObject("home_team"),away=data.optJSONObject("away_team");
            if (completeSheet(home,watch) && completeSheet(away,watch) &&
                    !home.getString("teamId").equals(away.getString("teamId")) &&
                    new JSONObject(store(context).getString(id,"{}")).optLong("kickoff")==kickoff) {
                JSONObject sheet=new JSONObject().put("id",id).put("kickoff",kickoff).put("saved",now)
                    .put("home_team",home).put("away_team",away);
                store(context).edit().putString("sheet"+id,sheet.toString()).apply();
                send(context,id,"lineups","Official lineups are in",watch.getString("title"),"LINEUPS");
            }
            return;
        }
        if (now>kickoff+4*HOUR) return;
        JSONArray events=new JSONArray(fetch("v1/matches/"+id+"/timeline"));
        HashMap<String,Long> previous=new HashMap<>();
        boolean ended=false;
        for (int i=0;i<events.length();i++) {
            JSONObject event=events.getJSONObject(i);
            String type=event.optString("eventType"),title=label(type);
            if (title==null) continue;
            if ("SECOND_HALF_END".equals(type)) ended=true;
            long at=Instant.parse(event.getString("isoTimestampUtc")).toEpochMilli();
            if (at<watch.getLong("since") || now-at>900000 || at>now+60000) continue;
            String signature=title+"|"+event.optString("teamId")+"|"+event.optString("playerId");
            if (Math.abs(at-previous.getOrDefault(signature,0L))<10000) continue;
            previous.put(signature,at);
            String key=title+"|"+event.optString("periodId")+"|"+event.optString("minutes")+"|"+
                event.optString("teamId")+"|"+event.optString("playerId");
            String team=event.optString("teamId");
            if (!team.isEmpty() && watch.has(team)) title+=" · "+watch.getString(team);
            if (MatchBoard.isGoal(event)) {
                if (claim(context,id,key) && !muted(context,type)) MatchBoard.goal(context.getApplicationContext(),id,key,event,board,title,watch.getString("title"));
            } else send(context,id,key,title,board==null?watch.getString("title"):board.title(),type);
        }
        if (ended) store(context).edit().remove(id).remove("seen"+id).apply();
    }

    @Override public boolean onStartJob(JobParameters params) {
        worker=new Thread(()->{
            SharedPreferences prefs=store(this);
            for (String id:prefs.getAll().keySet()) {
                if (worker!=Thread.currentThread()) return;
                if (id.matches("[0-9]{7}")) {
                    if (MatchTracker.running) break;
                    try { check(this,id,new JSONObject(prefs.getString(id,"{}")),null); }
                    catch (Exception ignored) { /* Next network job retries. */ }
                }
            }
            Thread completed=Thread.currentThread();
            new Handler(Looper.getMainLooper()).post(()->{
                if (worker!=completed) return;
                worker=null;
                jobFinished(params,false);
                schedule(this);
            });
        },"Touchline match alerts");
        worker.start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        Thread running=worker;
        worker=null;
        if (running!=null) running.interrupt();
        return true;
    }
}
