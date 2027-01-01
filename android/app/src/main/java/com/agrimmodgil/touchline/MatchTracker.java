package com.agrimmodgil.touchline;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.provider.Settings;
import android.widget.Toast;
import android.widget.RemoteViews;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** One visible, opt-in tracker for concurrent live fixtures. No WebView is needed. */
public final class MatchTracker extends Service {
    private static final String ENABLED="liveTracker", CHANNEL="tracking-status";
    private static final String START="com.agrimmodgil.touchline.KICKOFF";
    private static final String STOP="com.agrimmodgil.touchline.STOP_TRACKING";
    private static final int NOTICE=346;
    static volatile boolean running;
    private final ScheduledExecutorService worker=Executors.newSingleThreadScheduledExecutor();
    private final ScheduledExecutorService decisions=Executors.newScheduledThreadPool(4);
    private final java.util.Set<String> pending=java.util.concurrent.ConcurrentHashMap.newKeySet();
    private volatile int latestStart;
    private PowerManager.WakeLock activePoll;
    private String display="";
    private final Map<String,MatchBoard> boards=new LinkedHashMap<>();

    static boolean enabled(Context c) {
        return MatchAlerts.store(c).getBoolean(ENABLED,false);
    }

    static String status(Context c) {
        if (!enabled(c)) return "off";
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        NotificationChannel events=manager.getNotificationChannel(MatchAlerts.CHANNEL);
        if (!manager.areNotificationsEnabled() || (events!=null && events.getImportance()==NotificationManager.IMPORTANCE_NONE))
            return "notifications";
        if (Build.VERSION.SDK_INT>=31 && !c.getSystemService(AlarmManager.class).canScheduleExactAlarms())
            return "alarms";
        return "ready";
    }

    static void configure(Activity activity,boolean enable) {
        MatchAlerts.store(activity).edit().putBoolean(ENABLED,enable).apply();
        if (enable) {
            MatchAlerts.enableNotifications(activity);
            try {
                if (status(activity).equals("alarms")) {
                    activity.startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.parse("package:"+activity.getPackageName())));
                } else if (status(activity).equals("notifications") && (Build.VERSION.SDK_INT<33 ||
                        activity.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)==
                            android.content.pm.PackageManager.PERMISSION_GRANTED)) {
                    activity.startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE,activity.getPackageName()));
                }
            } catch (android.content.ActivityNotFoundException ignored) {
                Toast.makeText(activity,"Allow notifications and Alarms & reminders in Android settings.",Toast.LENGTH_LONG).show();
            }
        }
        MatchAlerts.schedule(activity);
    }

    private static final class Fixtures {
        final Map<String,JSONObject> active=new LinkedHashMap<>();
        long next=Long.MAX_VALUE;
        Fixtures(Context c) {
            long now=System.currentTimeMillis();
            for (Map.Entry<String,?> item:MatchAlerts.store(c).getAll().entrySet()) {
                if (!item.getKey().matches("[0-9]{7}") || !(item.getValue() instanceof String)) continue;
                try {
                    JSONObject watch=new JSONObject((String)item.getValue());
                    long kickoff=watch.optLong("kickoff");
                    LeaguePage.follow(item.getKey(),watch);
                    if (kickoff<=0 || now>=kickoff+4*MatchAlerts.HOUR) continue;
                    long check=MatchAlerts.nextCheck(c,item.getKey(),kickoff);
                    if (check>now) next=Math.min(next,check);
                    else active.put(item.getKey(),watch);
                    if (MatchAlerts.muted(c,"REMINDER")) continue;
                    long reminder=kickoff-MatchAlerts.reminderLead(c);
                    if (reminder>now) next=Math.min(next,reminder);
                    else if (kickoff>now) next=Math.min(next,kickoff);
                } catch (JSONException ignored) { /* Discard malformed saved fixtures. */ }
            }
        }
    }

    // A reminder still needs an alarm when lineup polling has already finished.
    static void plan(Context c) {
        if (enabled(c)) MatchAlerts.ensureChannels(c);
        AlarmManager alarms=c.getSystemService(AlarmManager.class);
        PendingIntent alarm=PendingIntent.getBroadcast(c,NOTICE,new Intent(c,Kickoff.class).setAction(START),
            PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Intent service=new Intent(c,MatchTracker.class);
        if (!status(c).equals("ready")) {
            alarms.cancel(alarm);
            if (running) c.stopService(service);
            return;
        }
        Fixtures fixtures=new Fixtures(c);
        long next=fixtures.next;
        if (!fixtures.active.isEmpty() && !running) {
            if (c instanceof Activity) launch(c);
            else next=Math.min(next,System.currentTimeMillis()+1000);
        } else if (fixtures.active.isEmpty() && running) c.stopService(service);
        if (next==Long.MAX_VALUE) alarms.cancel(alarm);
        else try {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,next,alarm);
        } catch (SecurityException ignored) { /* Access revoked. The regular job remains scheduled. */ }
    }

    private static void launch(Context c) {
        try { c.startForegroundService(new Intent(c,MatchTracker.class)); }
        catch (IllegalStateException | SecurityException ignored) { /* Scheduled job fallback. */ }
    }

    public static final class Kickoff extends BroadcastReceiver {
        @Override public void onReceive(Context c,Intent intent) {
            if (STOP.equals(intent.getAction())) {
                MatchAlerts.store(c).edit().putBoolean(ENABLED,false).apply();
                MatchAlerts.schedule(c);
            } else {
                if (START.equals(intent.getAction()) && status(c).equals("ready") && !new Fixtures(c).active.isEmpty())
                    launch(c);
                // Post every due reminder from saved fixtures even without a network connection.
                MatchAlerts.schedule(c);
            }
        }
    }

    private Notification notice(String text,Map<String,MatchBoard> scores) {
        PendingIntent stop=PendingIntent.getBroadcast(this,NOTICE,new Intent(this,Kickoff.class).setAction(STOP),
            PendingIntent.FLAG_IMMUTABLE);
        PendingIntent open=PendingIntent.getActivity(this,NOTICE,new Intent(this,ScoutingActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder=new Notification.Builder(this,CHANNEL).setSmallIcon(R.drawable.alert_icon)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentTitle("Touchline · Live match alerts").setContentText(text).setContentIntent(open)
            .setOnlyAlertOnce(true).setOngoing(true).setShowWhen(false)
            .addAction(new Notification.Action.Builder(null,"Turn off live tracking",stop).build());
        if (scores!=null && !scores.isEmpty()) {
            MatchBoard first=scores.values().iterator().next();
            RemoteViews stack=new RemoteViews(getPackageName(),R.layout.score_stack);
            for (MatchBoard board:scores.values()) {
                RemoteViews row=board.row(this,board.clock,"","");
                row.setOnClickPendingIntent(R.id.match_row,MatchAlerts.openMatch(this,board.id));
                stack.addView(R.id.score_stack,row);
            }
            builder.setStyle(new Notification.DecoratedCustomViewStyle())
                .setSubText(scores.size()==1?"Live score":scores.size()+" matches · expand for scores")
                .setContentTitle(first.title()).setContentText(scores.size()==1?first.clock:text)
                .setContentIntent(MatchAlerts.openMatch(this,first.id))
                .setCustomContentView(first.row(this,first.clock,"","")).setCustomBigContentView(stack);
        }
        return builder.build();
    }

    @Override public int onStartCommand(Intent intent,int flags,int startId) {
        latestStart=startId;
        NotificationManager manager=getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL,"Live tracking",NotificationManager.IMPORTANCE_LOW));
        startForeground(NOTICE,notice("Checking followed matches…",null));
        display="";
        if (!running) {
            running=true;
            activePoll=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,
                "com.agrimmodgil.touchline:LiveMatch");
            activePoll.setReferenceCounted(false);
            worker.scheduleWithFixedDelay(this::poll,0,5,TimeUnit.SECONDS);
            decisions.scheduleAtFixedRate(this::pollDecisions,0,5,TimeUnit.SECONDS);
        }
        plan(this);
        return START_STICKY;
    }

    // A slow scoreboard or another fixture must not delay an award notification.
    private void pollDecisions() {
        if (!status(this).equals("ready") || MatchAlerts.muted(this,"PENALTY_AWARDED")) return;
        for (Map.Entry<String,JSONObject> entry:new Fixtures(this).active.entrySet()) {
            String id=entry.getKey();
            if (entry.getValue().optLong("kickoff")>System.currentTimeMillis() || !pending.add(id)) continue;
            decisions.execute(()->{
                try { MatchAlerts.checkPenalties(this,id,entry.getValue()); }
                finally { pending.remove(id); }
            });
        }
    }

    private void poll() {
        int start=latestStart;
        Fixtures fixtures=new Fixtures(this);
        if (!status(this).equals("ready") || fixtures.active.isEmpty()) {
            if (fixtures.active.isEmpty()) plan(this);
            stopSelf(start);
            return;
        }
        // Screen-off polling is opt-in. A stalled worker cannot leave the CPU awake indefinitely.
        synchronized (this) {
            if (worker.isShutdown()) return;
            activePoll.acquire(20000L);
        }
        boards.keySet().retainAll(fixtures.active.keySet());
        StringBuilder statusText=new StringBuilder();
        for (Map.Entry<String,JSONObject> entry:fixtures.active.entrySet()) {
            if (worker.isShutdown() || !enabled(this)) return;
            String id=entry.getKey();
            if (entry.getValue().optLong("kickoff")>System.currentTimeMillis()) {
                if (statusText.length()>0) statusText.append("  •  ");
                statusText.append("Waiting for lineups · ").append(entry.getValue().optString("title"));
                try { MatchAlerts.check(this,id,entry.getValue(),null); }
                catch (Exception ignored) { /* Wait for both official sheets. */ }
                continue;
            }
            MatchBoard board=MatchBoard.read(id);
            if (board!=null) boards.put(id,board);
            else boards.remove(id);
            if (statusText.length()>0) statusText.append("  •  ");
            statusText.append(board==null?entry.getValue().optString("title")+" · Updating":board.title()+" "+board.clock);
            try { MatchAlerts.check(this,id,entry.getValue(),board); }
            catch (Exception ignored) { /* Retry after the interval. */ }
        }
        String text=statusText.toString();
        if (!worker.isShutdown() && !text.equals(display)) {
            display=text;
            try { getSystemService(NotificationManager.class).notify(NOTICE,notice(text,boards)); }
            catch (SecurityException ignored) { stopSelf(start); }
        }
    }

    @Override public synchronized void onDestroy() {
        running=false;
        worker.shutdownNow();
        decisions.shutdownNow();
        if (activePoll!=null && activePoll.isHeld()) activePoll.release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
