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
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Reads followed matches from two hours before kickoff until full time, with the phone locked or the app closed.
 * It starts from an exact alarm, needs no WebView, and is on unless someone turns it off.
 */
public final class MatchTracker extends Service {
    private static final String ENABLED="liveTracker", CHANNEL="tracking-status", ASKED="askedBattery";
    private static final String START="com.agrimmodgil.touchline.KICKOFF";
    private static final String STOP="com.agrimmodgil.touchline.STOP_TRACKING";
    private static final String TEST="com.agrimmodgil.touchline.TEST_ALERT";
    private static final int NOTICE=346;
    private static final long RESTART=600000L, AWAKE=600000L;
    private static final int[] TESTS={0,50,170}; // Seconds after the phone is woken.
    private static final String TRACKING="tracking";
    static volatile boolean running;
    private static volatile long launched, testing;
    private final java.util.List<Future<?>> tests=new java.util.ArrayList<>();
    private final ScheduledExecutorService clock=Executors.newScheduledThreadPool(2);
    private final ExecutorService reads=Executors.newCachedThreadPool();
    private final Set<String> reading=ConcurrentHashMap.newKeySet(), pending=ConcurrentHashMap.newKeySet();
    private final Map<String,MatchBoard> boards=new ConcurrentHashMap<>();
    private final Map<String,Long> sheets=new ConcurrentHashMap<>();
    private volatile int latestStart;
    private PowerManager.WakeLock awake;
    private String display="";

    static boolean enabled(Context c) {
        return MatchAlerts.store(c).getBoolean(ENABLED,true);
    }

    private static boolean limited(Context c) {
        return !c.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(c.getPackageName());
    }

    /** What the alerts panel shows. Tracking already works with "battery", but the phone may pause it. */
    static String status(Context c) {
        String blocked=blocked(c);
        return !blocked.isEmpty()?blocked:limited(c)?"battery":"ready";
    }

    static boolean ready(Context c) { return blocked(c).isEmpty(); }

    private static String blocked(Context c) {
        if (!enabled(c)) return "off";
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        NotificationChannel events=manager.getNotificationChannel(MatchAlerts.CHANNEL);
        if (!manager.areNotificationsEnabled() || (events!=null && events.getImportance()==NotificationManager.IMPORTANCE_NONE))
            return "notifications";
        if (Build.VERSION.SDK_INT>=31 && !c.getSystemService(AlarmManager.class).canScheduleExactAlarms())
            return "alarms";
        return "";
    }

    static void configure(Activity activity,boolean enable) {
        MatchAlerts.store(activity).edit().putBoolean(ENABLED,enable).apply();
        if (enable) {
            MatchAlerts.enableNotifications(activity);
            String status=status(activity);
            try {
                if (status.equals("alarms")) {
                    activity.startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.parse("package:"+activity.getPackageName())));
                } else if (status.equals("notifications") && (Build.VERSION.SDK_INT<33 ||
                        activity.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)==
                            android.content.pm.PackageManager.PERMISSION_GRANTED)) {
                    activity.startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE,activity.getPackageName()));
                } else if (status.equals("battery")) askBattery(activity);
            } catch (android.content.ActivityNotFoundException ignored) {
                Toast.makeText(activity,"Allow notifications and unrestricted battery use for Farpost in Android settings.",Toast.LENGTH_LONG).show();
            }
        }
        MatchAlerts.schedule(activity);
    }

    private static void askBattery(Activity activity) {
        MatchAlerts.store(activity).edit().putBoolean(ASKED,true).apply();
        activity.startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
            Uri.parse("package:"+activity.getPackageName())));
    }

    /** The first followed match brings up Android's battery question once. Later it stays in the alerts panel. */
    static void askOnce(Activity activity) {
        if (!status(activity).equals("battery") || MatchAlerts.store(activity).getBoolean(ASKED,false)) return;
        try { askBattery(activity); }
        catch (android.content.ActivityNotFoundException | SecurityException ignored) { /* The panel still offers it. */ }
    }

    /** Ten seconds to lock the phone. Then an alarm starts the tracker and it sends three alerts, as in a match. */
    static void test(Context c) {
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        for (int i=1;i<=TESTS.length;i++) manager.cancel(NOTICE+i); // A replaced alert may not wake the screen.
        PendingIntent alarm=PendingIntent.getBroadcast(c,NOTICE,new Intent(c,Kickoff.class).setAction(TEST),
            PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        MatchAlerts.note(c,"Test started");
        try {
            c.getSystemService(AlarmManager.class).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,
                System.currentTimeMillis()+10000L,alarm);
        } catch (SecurityException refused) { MatchAlerts.note(c,"Test refused · Alarms & reminders is off"); }
    }

    private static void showTest(Context c,int number) {
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        MatchAlerts.ensureChannels(c);
        PendingIntent open=PendingIntent.getActivity(c,NOTICE+1,new Intent(c,ScoutingActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE);
        String title="Test alert "+number+" of "+TESTS.length,channel=MatchAlerts.eventChannel(c,manager,"GOAL");
        String text=number==1?"The next ones come after one and three minutes.":
            number==2?"The last one comes two minutes from now.":"Alerts keep arriving on this phone.";
        try {
            manager.notify(NOTICE+number,new Notification.Builder(c,channel)
                .setSmallIcon(R.drawable.alert_icon).setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_EVENT).setContentTitle(title).setContentText(text)
                .setContentIntent(open).setAutoCancel(true).setTimeoutAfter(600000L).build());
        } catch (SecurityException ignored) { /* Recorded below. */ }
        MatchAlerts.record(c,channel,title);
    }

    private void startTest() {
        for (Future<?> earlier:tests) earlier.cancel(false);
        tests.clear();
        testing=System.currentTimeMillis()+TESTS[TESTS.length-1]*1000L+5000L;
        for (int i=0;i<TESTS.length;i++) {
            int number=i+1;
            tests.add(clock.schedule(()->guarded(()->showTest(this,number)),TESTS[i],TimeUnit.SECONDS));
        }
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
        if (!ready(c)) {
            alarms.cancel(alarm);
            if (running) c.stopService(service);
            return;
        }
        Fixtures fixtures=new Fixtures(c);
        long next=fixtures.next;
        long now=System.currentTimeMillis();
        if (!fixtures.active.isEmpty()) {
            if (!running && c instanceof Activity) launch(c,null);
            // The alarm also brings the tracker back if the phone closes it during a match.
            boolean waiting=running || Math.abs(now-launched)<30000L;
            next=Math.min(next,now+(waiting?RESTART:1000L));
        } else if (running && now>testing) c.stopService(service);
        if (next==Long.MAX_VALUE) alarms.cancel(alarm);
        else try {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,next,alarm);
        } catch (SecurityException ignored) { /* Access revoked. The regular job remains scheduled. */ }
    }

    private static void launch(Context c,String action) {
        launched=System.currentTimeMillis();
        try { c.startForegroundService(new Intent(c,MatchTracker.class).setAction(action)); }
        catch (IllegalStateException | SecurityException refused) {
            MatchAlerts.note(c,"The phone refused to start tracking"); // The scheduled job is the fallback.
        }
    }

    public static final class Kickoff extends BroadcastReceiver {
        @Override public void onReceive(Context c,Intent intent) {
            if (TEST.equals(intent.getAction())) {
                if (ready(c)) launch(c,TEST);
                else showTest(c,1);
            }
            else if (STOP.equals(intent.getAction())) {
                MatchAlerts.store(c).edit().putBoolean(ENABLED,false).apply();
                MatchAlerts.schedule(c);
            } else {
                if (START.equals(intent.getAction()) && !running && ready(c) && !new Fixtures(c).active.isEmpty())
                    launch(c,null);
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
            .setContentTitle("Farpost · Live match alerts").setContentText(text).setContentIntent(open)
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
        synchronized (this) { display=""; }
        // Before the first check, which would otherwise stop the tracker for having no match.
        if (intent!=null && TEST.equals(intent.getAction())) startTest();
        if (!running) {
            running=true;
            android.content.SharedPreferences prefs=MatchAlerts.store(this);
            // Still set from last time only if the phone closed the app without warning.
            MatchAlerts.note(this,prefs.getBoolean(TRACKING,false)?"Tracking started again after the phone closed it":"Tracking started");
            prefs.edit().putBoolean(TRACKING,true).apply();
            awake=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,
                "com.agrimmodgil.touchline:LiveMatch");
            awake.setReferenceCounted(false);
            MatchBoard.warm(getApplicationContext());
            clock.scheduleAtFixedRate(()->guarded(this::poll),0,5,TimeUnit.SECONDS);
            clock.scheduleAtFixedRate(()->guarded(this::pollDecisions),0,5,TimeUnit.SECONDS);
        }
        plan(this);
        return START_STICKY;
    }

    // An error that escapes a repeating task would end it for the rest of the match.
    private static void guarded(Runnable task) {
        try { task.run(); }
        catch (RuntimeException failed) { android.util.Log.w("Touchline","Alert check failed",failed); }
    }

    private void read(Set<String> busy,String id,Runnable task) {
        if (!busy.add(id)) return;
        try {
            reads.execute(()->{
                try { guarded(task); }
                finally { busy.remove(id); }
            });
        } catch (java.util.concurrent.RejectedExecutionException stopping) { busy.remove(id); }
    }

    // A slow scoreboard or another fixture must not delay an award notification.
    private void pollDecisions() {
        if (!ready(this) || MatchAlerts.muted(this,"PENALTY_AWARDED")) return;
        for (Map.Entry<String,JSONObject> entry:new Fixtures(this).active.entrySet())
            if (entry.getValue().optLong("kickoff")<=System.currentTimeMillis())
                read(pending,entry.getKey(),()->MatchAlerts.checkPenalties(this,entry.getKey(),entry.getValue()));
    }

    private void poll() {
        int start=latestStart;
        Fixtures fixtures=new Fixtures(this);
        boolean test=System.currentTimeMillis()<testing;
        if (!ready(this) || (fixtures.active.isEmpty() && !test)) {
            if (fixtures.active.isEmpty()) plan(this);
            stopSelf(start);
            return;
        }
        // Renewed every five seconds, so the phone cannot fall asleep between two checks. It ends by itself if they stop.
        synchronized (this) {
            if (clock.isShutdown()) return;
            awake.acquire(AWAKE);
        }
        boards.keySet().retainAll(fixtures.active.keySet());
        long now=System.currentTimeMillis();
        Set<String> sharing=new java.util.HashSet<>();
        for (JSONObject watch:fixtures.active.values())
            if (watch.optLong("kickoff")<=now && QuickScores.shared(watch)) sharing.add(watch.optString("league"));
        int turns=sharing.size();
        // Each match is read on its own, so a slow answer for one cannot hold up a goal in another.
        for (Map.Entry<String,JSONObject> entry:fixtures.active.entrySet())
            read(reading,entry.getKey(),()->follow(entry.getKey(),entry.getValue(),turns));
        show(fixtures);
    }

    private void follow(String id,JSONObject watch,int turns) {
        long now=System.currentTimeMillis();
        if (watch.optLong("kickoff")>now) {
            if (now<sheets.getOrDefault(id,0L)) return;
            sheets.put(id,now+15000L);
            MatchAlerts.confirm(this,id,watch);
            try { MatchAlerts.check(this,id,watch,null); }
            catch (Exception ignored) { /* Wait for both official sheets. */ }
            return;
        }
        if (LeaguePage.covers(id)) MatchAlerts.quick(this,id,watch,turns);
        Future<MatchBoard> board=MatchBoard.later(id);
        try { MatchAlerts.check(this,id,watch,board); }
        catch (Exception ignored) { /* Retry after the interval. */ }
        MatchBoard shown=null;
        try { shown=board.get(12,TimeUnit.SECONDS); }
        catch (InterruptedException stopping) { Thread.currentThread().interrupt(); return; }
        catch (Exception unavailable) { /* Keep the last score. */ }
        shown=MatchBoard.newest(id,watch,shown);
        if (shown==null) return;
        boards.put(id,shown);
        ClubWidget.live(this,id,shown);
    }

    private synchronized void show(Fixtures fixtures) {
        StringBuilder status=new StringBuilder();
        Map<String,MatchBoard> scores=new LinkedHashMap<>();
        for (Map.Entry<String,JSONObject> entry:fixtures.active.entrySet()) {
            String title=entry.getValue().optString("title");
            MatchBoard board=boards.get(entry.getKey());
            if (status.length()>0) status.append("  •  ");
            if (entry.getValue().optLong("kickoff")>System.currentTimeMillis()) status.append("Waiting for lineups · ").append(title);
            else if (board==null) status.append(title).append(" · Updating");
            else {
                status.append(board.title()).append(" ").append(board.clock);
                scores.put(entry.getKey(),board);
            }
        }
        String text=status.length()==0?"Sending three test alerts":status.toString();
        if (clock.isShutdown() || text.equals(display)) return;
        display=text;
        try { getSystemService(NotificationManager.class).notify(NOTICE,notice(text,scores)); }
        catch (SecurityException ignored) { stopSelf(latestStart); }
    }

    @Override public synchronized void onDestroy() {
        running=false;
        testing=0L;
        MatchAlerts.store(this).edit().putBoolean(TRACKING,false).apply();
        MatchAlerts.note(this,"Tracking stopped");
        clock.shutdownNow();
        reads.shutdownNow();
        if (awake!=null && awake.isHeld()) awake.release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
