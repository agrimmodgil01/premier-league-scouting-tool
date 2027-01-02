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
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.HashMap;
import java.util.Set;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/** A single network-constrained background job for all opted-in fixtures. */
public class MatchAlerts extends JobService {
    static final int REQUEST = 343;
    static final String CHANNEL = "match-events";
    /** Every alert's sound. A channel keeps its first sound for ever, so a new recording needs a new file name. */
    enum MatchSound {
        KICKOFF("Kickoff", R.raw.alert_kickoff, "whistle_kickoff", "FIRST_HALF_START"),
        HALF_TIME("Half time", R.raw.whistle_halftime, null, "FIRST_HALF_END"),
        SECOND_HALF("Second half", R.raw.alert_second_half, null, "SECOND_HALF_START"),
        FULL_TIME("Full time", R.raw.alert_full_time, "whistle_fulltime", "SECOND_HALF_END"),
        GOAL("Goals", R.raw.goal_cheer, null, "GOAL","OWN_GOAL","PENALTY_SCORED"),
        PENALTY("Penalties awarded", R.raw.alert_penalty, null, "PENALTY_AWARDED","PENALTY_WON","VAR_PENALTY_AWARDED"),
        PENALTY_MISSED("Missed and saved penalties", R.raw.alert_penalty_missed, null, "PENALTY_MISSED","PENALTY_SAVED"),
        RED_CARD("Red cards", R.raw.alert_red_card, null, "RED_CARD","SECOND_YELLOW","SECOND_YELLOW_CARD"),
        VAR("VAR and disallowed goals", R.raw.alert_var, null, "GOAL_DISALLOWED","VAR_GOAL_DISALLOWED","VAR_GOAL_AWARDED",
            "VAR_PENALTY_OVERTURNED","VAR_RED_CARD_OVERTURNED"),
        LINEUPS("Official lineups", R.raw.alert_lineups, null, "LINEUPS"),
        REMINDER("Kickoff reminder", R.raw.alert_reminder, null, "REMINDER");

        final String name, replaces;
        final int sound;
        final List<String> events;
        MatchSound(String name, int sound, String replaces, String... events) {
            this.name=name;
            this.sound=sound;
            this.replaces=replaces;
            this.events=Arrays.asList(events);
        }

        static MatchSound of(String event) {
            for (MatchSound alert:values()) if (alert.events.contains(event)) return alert;
            return null;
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
        // Not a season setting. Renaming this file would reset everyone's saved alert choices.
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
                    if (key.matches("[0-9]{7}")) forget(edit,key);
                }
                for (int i=0; i<add.length(); i++) {
                    JSONObject watch = add.getJSONObject(i);
                    String key = watch.getString("id");
                    if (key.matches("[0-9]{7}")) edit.putString(key,watch.toString());
                }
                edit.apply();
                if (add.length()>0) enableNotifications(activity);
                schedule(activity);
                if (add.length()>0) MatchTracker.askOnce(activity);
                return;
            }
            if ("club".equals(type) || "widget".equals(type)) {
                ClubWidget.handle(activity,data);
                return;
            }
            if ("locked-test".equals(type)) {
                enableNotifications(activity);
                MatchTracker.test(activity);
                return;
            }
            if ("alert-log".equals(type)) {
                reply.postMessage("log:"+history(activity));
                return;
            }
            String id = data.getString("id");
            if (!id.matches("[0-9]{7}")) return;
            switch (data.getString("type")) {
                case "watch":
                    forget(prefs.edit(),id).putString(id,data.toString()).apply();
                    enableNotifications(activity);
                    schedule(activity);
                    MatchTracker.askOnce(activity);
                    break;
                case "off":
                    forget(prefs.edit(),id).apply();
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
                    LeaguePage.follow(id,new JSONObject(prefs.getString(id,"{}")));
                    if (MatchBoard.isGoal(incident)) {
                        goal(activity,id,key,incident,null,data.getString("title"),data.getString("body"));
                        break;
                    }
                    JSONArray lowered=key.startsWith("corrected|")?incident.getJSONArray("scores"):null;
                    if (lowered!=null) release(activity,id,lowered.getInt(0),lowered.getInt(1));
                    send(activity,id,key,data.getString("title"),data.getString("body"),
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
        ArrayList<String> replaced=new ArrayList<>();
        channels.add(new NotificationChannel(CHANNEL,"Match alerts",NotificationManager.IMPORTANCE_HIGH));
        AudioAttributes audio=new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        for (MatchSound alert:MatchSound.values()) {
            // The channel and its sound URI survive upgrades, while numeric resource IDs can change.
            String file=context.getResources().getResourceEntryName(alert.sound);
            Uri sound=Uri.parse("android.resource://"+context.getPackageName()+"/raw/"+file);
            int importance=NotificationManager.IMPORTANCE_HIGH;
            NotificationChannel old=alert.replaces==null?null:manager.getNotificationChannel(alert.replaces);
            if (old!=null) {
                // Someone who silenced the old channel, or gave it their own sound, keeps that.
                importance=old.getImportance();
                if (old.getSound()==null || !old.getSound().toString().endsWith("/raw/"+alert.replaces)) sound=old.getSound();
                replaced.add(alert.replaces);
            }
            NotificationChannel channel=new NotificationChannel(file,alert.name,importance);
            channel.setSound(sound,audio);
            channels.add(channel);
        }
        manager.createNotificationChannels(channels);
        for (String id:replaced) manager.deleteNotificationChannel(id);
    }

    static String eventChannel(Context context,NotificationManager manager,String event) {
        MatchSound alert=MatchSound.of(event);
        if (alert==null) return CHANNEL;
        // Respect existing users who already silenced or disabled match alerts.
        NotificationChannel base=manager.getNotificationChannel(CHANNEL);
        if (base!=null && (base.getImportance()<NotificationManager.IMPORTANCE_DEFAULT || base.getSound()==null))
            return CHANNEL;
        String id=context.getResources().getResourceEntryName(alert.sound);
        if (manager.getNotificationChannel(id)==null) ensureChannels(context);
        return id;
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

    /** What the phone did lately, for the alert history. It stays on the phone. */
    static synchronized void note(Context c,String text) {
        try {
            JSONArray rows=new JSONArray(store(c).getString("alertLog","[]"));
            rows.put(new JSONObject().put("at",System.currentTimeMillis()).put("text",text));
            while (rows.length()>40) rows.remove(0);
            store(c).edit().putString("alertLog",rows.toString()).apply();
        } catch (JSONException unreadable) { store(c).edit().remove("alertLog").apply(); }
    }

    /** Notes an alert with the reason if the phone would show it quietly or not at all. */
    static void record(Context c,String channel,String text) {
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        NotificationChannel used=manager.getNotificationChannel(channel);
        int level=used==null?NotificationManager.IMPORTANCE_HIGH:used.getImportance();
        String problem=!manager.areNotificationsEnabled()?" · notifications are off":
            level==NotificationManager.IMPORTANCE_NONE?" · this alert type is blocked":
            level<NotificationManager.IMPORTANCE_DEFAULT?" · this alert type is silent":
            level<NotificationManager.IMPORTANCE_HIGH?" · pop-ups are off for this alert type":
            manager.getCurrentInterruptionFilter()>NotificationManager.INTERRUPTION_FILTER_ALL?" · Do not disturb is on":"";
        note(c,text+problem);
    }

    static JSONObject history(Context c) throws JSONException {
        android.os.PowerManager power=c.getSystemService(android.os.PowerManager.class);
        return new JSONObject().put("rows",new JSONArray(store(c).getString("alertLog","[]")))
            .put("phone",Build.MANUFACTURER+" "+Build.MODEL+" · Android "+Build.VERSION.RELEASE)
            .put("battery",power.isIgnoringBatteryOptimizations(c.getPackageName())?"Unrestricted":"Limited by Android")
            .put("saver",power.isPowerSaveMode());
    }

    private static SharedPreferences.Editor forget(SharedPreferences.Editor edit,String id) {
        return edit.remove(id).remove("seen"+id).remove("quick"+id).remove("checked"+id);
    }

    // Outside England a goal can come from a bare score or from FotMob's page. The new score names it in both.
    static String scoreKey(JSONObject event) {
        JSONArray scores=event.optJSONArray("scores");
        return scores==null || scores.length()!=2?"":"score|"+scores.optInt(0)+"-"+scores.optInt(1);
    }

    /** Two goals between readings share one alert, so the page must not announce the earlier one afterwards. */
    static void claimBetween(Context c,String id,int home,int away,int newHome,int newAway) {
        for (int h=home;h<=newHome;h++) for (int a=away;a<=newAway;a++)
            if ((h!=home || a!=away) && (h!=newHome || a!=newAway)) claim(c,id,"score|"+h+"-"+a);
    }

    /** After a goal is taken away, the same score can be reached again by a new goal. */
    static synchronized void release(Context c,String id,int home,int away) {
        Set<String> seen=new HashSet<>(store(c).getStringSet("seen"+id,new HashSet<>()));
        seen.removeIf(key->{
            String[] score=key.startsWith("score|")?key.substring(6).split("-"):new String[0];
            return score.length==2 && (Integer.parseInt(score[0])>home || Integer.parseInt(score[1])>away);
        });
        store(c).edit().putStringSet("seen"+id,seen).apply();
    }

    static void goal(Context c,String id,String key,JSONObject event,Future<MatchBoard> board,String title,String body) {
        String score=scoreKey(event);
        if (!claim(c,id,key)) return;
        boolean told=!score.isEmpty() && !score.equals(key) && !claim(c,id,score);
        if (!muted(c,event.optString("eventType")))
            MatchBoard.goal(c.getApplicationContext(),id,score.isEmpty()?key:score,event,board,title,body,told);
    }

    private static synchronized boolean claim(Context c,String id,String key) {
        SharedPreferences prefs=store(c);
        if (!prefs.contains(id)) return false;
        Set<String> seen=new HashSet<>(prefs.getStringSet("seen"+id,new HashSet<>()));
        if (key.startsWith("award|")) {
            int index=key.lastIndexOf('|')+1;
            String prefix=key.substring(0,index);
            try {
                long at=Long.parseLong(key.substring(index));
                for (String prior:seen) {
                    if (prior.startsWith("resolved|") && Long.parseLong(prior.substring(9))>=at) return false;
                    if (prior.startsWith(prefix) && Math.abs(Long.parseLong(prior.substring(index))-at)<90000L) return false;
                }
            } catch (NumberFormatException invalid) { return false; }
        }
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

    static void send(Context c,String id,String key,String title,String body,String event) {
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled() || !claim(c,id,key) || muted(c,event)) return;
        Notification notice=new Notification.Builder(c,eventChannel(c,manager,event)).setSmallIcon(R.drawable.alert_icon)
            .setVisibility(Notification.VISIBILITY_PUBLIC).setCategory(Notification.CATEGORY_EVENT)
            .setContentTitle(title).setContentText(body).setAutoCancel(true).setContentIntent(openMatch(c,id,event))
            .setGroup("fixture-"+id).setTimeoutAfter("REMINDER".equals(event)?Math.max(60000L,reminderLead(c)):award(event)?120000L:4*HOUR).build();
        try { manager.notify(id,key.hashCode(),notice); } catch (SecurityException ignored) { /* Permission revoked. */ }
        record(c,notice.getChannelId(),title+" · "+body);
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
                LeaguePage.follow(id,watch);
                if (kickoff==0) continue;
                if (now>kickoff+4*HOUR) {
                    forget(prefs.edit(),id).apply();
                } else {
                    // The tracker reads live matches itself. This job then only steps in if it stops.
                    next=Math.min(next,Math.max(MatchTracker.running?900000L:30000L,nextCheck(c,id,kickoff)-now));
                    if (now<kickoff) next=Math.min(next,Math.max(60000L,confirmAt(c,id,kickoff)-now));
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

    static String label(String type) {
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
        String[] part=path.split("/",4); // For example v3/matches/2645380/lineups
        if (LeaguePage.covers(part[2])) return LeaguePage.fetch(part[2],part.length>3?"/"+part[3]:"");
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
        // A phone that was off still gets its reminder, with the minutes that are really left. A late follow does not.
        if (muted(c,"REMINDER") || now>=kickoff || now<due || watch.optLong("since")>due) return;
        if (new JSONObject(store(c).getString(id,"{}")).optLong("kickoff")!=kickoff) return;
        long minutes=(kickoff-now+59999L)/60000L;
        String localTime=android.text.format.DateFormat.getTimeFormat(c).format(new java.util.Date(kickoff));
        send(c,id,"reminder:"+kickoff,"Kickoff in "+minutes+(minutes==1?" minute":" minutes"),watch.getString("title")+" · "+localTime,"REMINDER");
    }

    private static long confirmAt(Context c,String id,long kickoff) {
        return Math.max(kickoff-48*HOUR,store(c).getLong("checked"+id,0L)+3*HOUR);
    }

    static long kickoff(JSONObject board) {
        try {
            return java.time.LocalDateTime.parse(board.optString("kickoff").replace(' ','T'))
                .atZone(java.time.ZoneId.of(board.optString("kickoffTimezoneString"))).toInstant().toEpochMilli();
        } catch (java.time.DateTimeException missing) { return 0L; }
    }

    /** Matches are moved at short notice. Ask for the time again every three hours, without opening the app. */
    static void confirm(Context c,String id,JSONObject watch) {
        long now=System.currentTimeMillis(),saved=watch.optLong("kickoff");
        LeaguePage.follow(id,watch);
        if (now>=saved || now<confirmAt(c,id,saved)) return;
        store(c).edit().putLong("checked"+id,now).apply();
        try {
            long kickoff=kickoff(new JSONObject(fetch("v2/matches/"+id)));
            JSONObject current=new JSONObject(store(c).getString(id,"{}"));
            if (kickoff<=now || kickoff==saved || current.optLong("kickoff")!=saved) return;
            watch.put("kickoff",kickoff);
            store(c).edit().putString(id,current.put("kickoff",kickoff).toString()).apply();
        } catch (Exception unavailable) { /* Keep the saved time until the next check. */ }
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

    // Both native delivery and WebView alerts use the same team and UTC decision time.
    private static boolean award(String type) {
        return "PENALTY_AWARDED".equals(type) || "PENALTY_WON".equals(type) || "VAR_PENALTY_AWARDED".equals(type);
    }

    private static void penalty(Context c,String id,JSONObject watch,String team,long at,long now) throws JSONException {
        if (team==null || !team.matches("[0-9]+") || !watch.has(team) || at<watch.getLong("since") ||
                at<watch.getLong("kickoff") || now-at>45000L || at>now+5000L) return;
        send(c,id,"award|"+team+"|"+at,"Penalty awarded · "+watch.getString(team),watch.getString("title"),"PENALTY_AWARDED");
    }

    static void commentary(Context c,String id,JSONObject watch,JSONArray rows,long now) throws JSONException {
        String team=null;
        long latest=0L,resolved=0L;
        for (int i=0;i<rows.length();i++) {
            JSONObject row=rows.optJSONObject(i);
            if (row==null) continue;
            long at;
            try { at=Instant.parse(row.optString("timestamp").replace(' ','T')+"Z").toEpochMilli(); }
            catch (java.time.DateTimeException malformed) { continue; }
            if (at>now+5000L || now-at>45000L) continue;
            String type=row.optString("type"),side=row.optString("team1");
            if (type.matches("penalty (goal|miss|save|post|overturned|cancelled).*")) resolved=Math.max(resolved,at);
            if (!side.matches("[0-9]+") || !watch.has(side) || at<=latest) continue;
            if ("penalty lost".equals(type)) {
                for (java.util.Iterator<String> keys=watch.keys();keys.hasNext();) {
                    String other=keys.next();
                    if (!side.equals(other) && other.matches("[0-9]+")) {
                        team=other;
                        latest=at;
                        break;
                    }
                }
            } else if ("penalty won".equals(type) || "penalty awarded".equals(type)) {
                team=side;
                latest=at;
            }
        }
        if (resolved>0) claim(c,id,"resolved|"+resolved);
        if (latest>resolved) penalty(c,id,watch,team,latest,now);
    }

    static void checkPenalties(Context c,String id,JSONObject watch) {
        LeaguePage.follow(id,watch);
        // Only the Premier League publishes written commentary that names a penalty before it is taken.
        if (LeaguePage.covers(id) || muted(c,"PENALTY_AWARDED") || System.currentTimeMillis()<watch.optLong("kickoff")) return;
        try {
            String path="v1/matches/"+id+"/commentary?_limit=24&_sort=timestamp:desc";
            JSONArray rows=new JSONObject(fetch(path)).getJSONArray("data");
            if (!Thread.currentThread().isInterrupted()) commentary(c,id,watch,rows,System.currentTimeMillis());
        } catch (Exception unavailable) { /* Keep the independent match timeline running. */ }
    }

    private static MatchBoard ready(Future<MatchBoard> board) {
        try { return board==null?null:board.get(3,TimeUnit.SECONDS); }
        catch (Exception late) { return null; }
    }

    static void check(Context context,String id,JSONObject watch,Future<MatchBoard> board) throws Exception {
        long now=System.currentTimeMillis(),kickoff=watch.getLong("kickoff");
        LeaguePage.follow(id,watch);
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
        // Record outcomes first, even if the provider returns the award in the same batch.
        for (int i=0;i<events.length();i++) {
            JSONObject event=events.getJSONObject(i);
            if (!event.optString("eventType").matches("PENALTY_(SCORED|MISSED|SAVED)|VAR_PENALTY_OVERTURNED")) continue;
            long at=Instant.parse(event.getString("isoTimestampUtc")).toEpochMilli();
            if (at<=now+5000L && now-at<=90000L) claim(context,id,"resolved|"+at);
        }
        HashMap<String,Long> previous=new HashMap<>();
        // FotMob's pages can be older, so their events stay news for longer.
        long recent=LeaguePage.covers(id)?25*60000L:15*60000L;
        boolean ended=false,outdated=QuickScores.outdated(context,id);
        int goals=0;
        for (int i=0;i<events.length();i++) {
            JSONObject event=events.getJSONObject(i);
            String type=event.optString("eventType"),title=label(type);
            if (title==null) continue;
            if ("SECOND_HALF_END".equals(type)) ended=true;
            if (MatchBoard.isGoal(event)) goals++;
            else if (type.endsWith("GOAL_DISALLOWED")) goals--;
            long at=Instant.parse(event.getString("isoTimestampUtc")).toEpochMilli();
            if (at<watch.getLong("since") || now-at>recent || at>now+60000) continue;
            if (award(type)) {
                penalty(context,id,watch,event.optString("teamId"),at,System.currentTimeMillis());
                continue;
            }
            String signature=title+"|"+event.optString("teamId")+"|"+event.optString("playerId");
            if (Math.abs(at-previous.getOrDefault(signature,0L))<10000) continue;
            previous.put(signature,at);
            String key=title+"|"+event.optString("periodId")+"|"+event.optString("minutes")+"|"+
                event.optString("teamId")+"|"+event.optString("playerId");
            if (store(context).getStringSet("seen"+id,new HashSet<>()).contains(key)) continue;
            String team=event.optString("teamId");
            if (MatchBoard.isGoal(event)) {
                if (outdated) continue;
                if (watch.has(team)) title+=" · "+watch.getString(team);
                goal(context,id,key,event.put("total",goals),board,title,watch.getString("title"));
                continue;
            }
            String player=MatchBoard.name(context,id,event.optString("playerName"),event.optString("playerId"));
            if (!player.isEmpty()) title+=" · "+player;
            if (watch.has(team)) title+=" · "+watch.getString(team);
            MatchBoard shown=ready(board);
            send(context,id,key,title,shown==null?watch.getString("title"):shown.title(),type);
        }
        if (ended) forget(store(context).edit(),id).apply();
    }

    static void quick(Context c,String id,JSONObject watch,int sharing) {
        try { QuickScores.check(c,id,watch,sharing); }
        catch (Exception unavailable) { /* FotMob's page still brings every event. */ }
    }

    @Override public boolean onStartJob(JobParameters params) {
        worker=new Thread(()->{
            SharedPreferences prefs=store(this);
            for (String id:prefs.getAll().keySet()) {
                if (worker!=Thread.currentThread()) return;
                if (id.matches("[0-9]{7}")) {
                    try {
                        JSONObject watch=new JSONObject(prefs.getString(id,"{}"));
                        confirm(this,id,watch);
                        if (MatchTracker.running) continue;
                        checkPenalties(this,id,watch);
                        if (LeaguePage.covers(id)) quick(this,id,watch,3);
                        check(this,id,watch,null);
                    }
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
