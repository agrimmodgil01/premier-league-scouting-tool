package com.agrimmodgil.touchline;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.CalendarContract;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Collections;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;

public class ScoutingActivity extends Activity {
    private static final String HOME = "https://appassets.androidplatform.net/assets/index.html";
    static final String WEBSITE = "https://touchline-pl.pages.dev/live/";
    private WebView dashboard;
    final AlertPreview alertPreview=new AlertPreview();

    // Fixed same-origin resource for the dashboard. Never proxy a caller-supplied URL.
    private static WebResourceResponse liveData(String path) {
        String endpoint;
        String fpl = "https://fantasy.premierleague.com/api/";
        if ("fixtures".equals(path)) endpoint = fpl + "fixtures/";
        else if ("players".equals(path)) endpoint = fpl + "bootstrap-static/";
        else if (path.matches("match/[0-9]{7}")) endpoint = "https://www.fotmob.com/" + path;
        else if (path.matches("league/[0-9]{1,3}")) endpoint = "https://www.fotmob.com/leagues/" + path.substring(7) + "/overview";
        // The website reads the quicker scores, because one of their sources needs a private key. It also sorts the transfer news and the players in it.
        else if (path.matches("(scores|transfers)/[0-9]{1,3}|rumours/[a-z]{2,12}|player/[1-9][0-9]{0,7}")) endpoint = WEBSITE + path;
        else if (path.matches("lineups/[0-9]{7}")) endpoint = "https://sdp-prem-prod.premier-league-prod.pulselive.com/api/v3/matches/" + path.substring(8) + "/lineups";
        else if (path.matches("week/([1-9]|[12][0-9]|3[0-8])")) endpoint = fpl + "event/" + path.substring(5) + "/live/";
        else if ("table".equals(path)) endpoint = "https://sdp-prem-prod.premier-league-prod.pulselive.com/api/v5/competitions/8/seasons/" + BuildConfig.SEASON_ID + "/standings?live=false";
        else return null;
        boolean page = path.startsWith("match/") || path.startsWith("league/");
        try {
            HttpURLConnection connection = (HttpURLConnection) new URL(endpoint).openConnection();
            if ("table".equals(path) || path.startsWith("lineups/")) connection.setRequestProperty("Origin", "https://www.premierleague.com");
            if (page) connection.setRequestProperty("User-Agent", "Touchline-Scouting/1.7");
            connection.setConnectTimeout(6000);
            connection.setReadTimeout(10000);
            connection.setUseCaches(false);
            // A league's address redirects to the same address with its name added.
            connection.setInstanceFollowRedirects(path.startsWith("league/"));
            if (connection.getResponseCode() == 200) {
                WebResourceResponse response = new WebResourceResponse(page ? "text/plain" : "application/json", "UTF-8", connection.getInputStream());
                if (page) response.setResponseHeaders(Collections.singletonMap("X-Fresh-Until",
                        String.valueOf(LeaguePage.freshUntil(connection, System.currentTimeMillis()))));
                return response;
            }
            connection.disconnect();
        } catch (IOException ignored) {
            // The dashboard retains the last successful results when offline.
        }
        return new WebResourceResponse("application/json", "UTF-8", null);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.rgb(6, 16, 12));
        frame.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        dashboard = new WebView(this);
        dashboard.setBackgroundColor(Color.rgb(6, 16, 12));
        frame.addView(dashboard);
        setContentView(frame);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/live/", path -> path.startsWith("widget/") ?
                        new WebResourceResponse("image/png", null, ClubWidget.page(this, path.substring(7))) : liveData(path))
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        dashboard.getSettings().setJavaScriptEnabled(true);
        dashboard.getSettings().setDomStorageEnabled(true);
        dashboard.getSettings().setAllowFileAccess(false);
        dashboard.getSettings().setAllowContentAccess(false);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(dashboard, "TouchlineAlerts",
                    Collections.singleton("https://appassets.androidplatform.net"),
                    (view, message, origin, mainFrame, reply) -> {
                        if (mainFrame && view.getUrl()!=null && HOME.equals(Uri.parse(view.getUrl())
                                .buildUpon().fragment(null).build().toString())) {
                            if (message.getData()!=null) MatchAlerts.handle(this, message.getData(),reply);
                        }
                    });
        }
        dashboard.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                openNotification(getIntent());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if ("touchline-icon".equals(url.getScheme()) || "touchline-calendar".equals(url.getScheme())) {
                    String page = view.getUrl();
                    if (request.isForMainFrame() && page != null &&
                            HOME.equals(Uri.parse(page).buildUpon().fragment(null).build().toString())) {
                        if ("touchline-icon".equals(url.getScheme()) && "launcher".equals(url.getHost())) {
                            setLauncherIcon(url.getLastPathSegment());
                        } else if ("touchline-calendar".equals(url.getScheme()) && request.hasGesture()) {
                            addKickoffToCalendar(url);
                        }
                    }
                    return true;
                }
                if (HOME.equals(url.buildUpon().fragment(null).build().toString())) return false;
                if (request.isForMainFrame() && request.hasGesture() && "https".equals(url.getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (ActivityNotFoundException ignored) {
                        Toast.makeText(ScoutingActivity.this, "No browser available", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }
        });
        if (state == null || dashboard.restoreState(state) == null) dashboard.loadUrl(HOME);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::navigateBack);
        }
    }

    static Intent kickoffEvent(Uri link, long now) {
        if (!"touchline-calendar".equals(link.getScheme()) || !"kickoff".equals(link.getHost())) return null;
        String home = link.getQueryParameter("home");
        String away = link.getQueryParameter("away");
        String venue = link.getQueryParameter("venue");
        if (home == null || away == null || home.trim().isEmpty() || away.trim().isEmpty()) return null;
        long start;
        try {
            start = Long.parseLong(link.getQueryParameter("start"));
        } catch (NumberFormatException invalid) {
            return null;
        }
        long duration = 2 * 60 * 60 * 1000L;
        if (start <= now || start > Long.MAX_VALUE - duration) return null;
        String description = "Football match · Farpost";
        if ("1".equals(link.getQueryParameter("provisional"))) {
            description += "\nProvisional kickoff. Check Farpost for schedule changes.";
        }
        // Calendar owns the alert offset and asks the user to confirm the event.
        Intent event = new Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
                .putExtra(CalendarContract.Events.TITLE, home + " vs " + away)
                .putExtra(CalendarContract.Events.DESCRIPTION, description)
                .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, false)
                .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, start)
                .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, start + duration);
        if (venue != null && !venue.isEmpty()) event.putExtra(CalendarContract.Events.EVENT_LOCATION, venue);
        return event;
    }

    private void addKickoffToCalendar(Uri link) {
        Intent event = kickoffEvent(link, System.currentTimeMillis());
        if (event == null) {
            Toast.makeText(this, "Check the latest kickoff time in Fixtures.", Toast.LENGTH_SHORT).show();
            return;
        }
        try {
            startActivity(event);
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            Toast.makeText(this, "Install or enable a calendar app to add this match.", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        openNotification(intent);
    }

    private void openNotification(Intent intent) {
        String id=intent.getStringExtra("fixture");
        if (id==null || !id.matches("[0-9]{7}")) return;
        boolean lineup=intent.getBooleanExtra("lineup",false);
        boolean preview=intent.getBooleanExtra("preview",false);
        intent.removeExtra("fixture");
        intent.removeExtra("lineup");
        intent.removeExtra("preview");
        // A widget can show a match of a league that is not on screen. It is in the saved schedule, so it opens at once.
        String league=intent.getStringExtra("league");
        if (league==null || !league.matches("[a-z0-9-]+")) league="";
        dashboard.evaluateJavascript("window.dispatchEvent(new CustomEvent('touchline-fixture',{detail:{id:'"+id+"',lineup:"+lineup+",preview:"+preview+(league.isEmpty()?"":",known:true,league:'"+league+"'")+"}}))",null);
    }

    @Override
    protected void onPause() {
        alertPreview.stop();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        MatchTracker.plan(this);
        if (dashboard!=null) dashboard.evaluateJavascript("window.dispatchEvent(new Event('touchline-resume'))",null);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == MatchAlerts.REQUEST && (results.length==0 || results[0]!=PackageManager.PERMISSION_GRANTED)) {
            Toast.makeText(this,"Phone notifications are off. Alerts will still appear inside Farpost.",Toast.LENGTH_LONG).show();
        } else if (code==MatchAlerts.REQUEST && MatchTracker.enabled(this)) {
            MatchTracker.configure(this,true);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        dashboard.saveState(state);
    }

    // Serialize theme changes without blocking WebView input on PackageManager calls.
    private static final java.util.concurrent.ExecutorService iconUpdates =
        java.util.concurrent.Executors.newSingleThreadExecutor();

    private void setLauncherIcon(String theme) {
        iconUpdates.execute(() -> updateLauncherIcon(theme));
    }

    private void updateLauncherIcon(String theme) {
        PackageManager manager = getPackageManager();
        String alias;
        if ("default".equals(theme)) alias = ".MainActivity";
        else if ("1".equals(theme) || "manchester-united".equals(theme)) alias = ".UnitedLauncher";
        else if (theme != null && theme.matches("[0-9]+")) alias = ".Club" + theme + "Launcher";
        else return;
        ComponentName active = new ComponentName(this, getPackageName() + alias);
        List<ComponentName> disableList = new ArrayList<>();
        boolean found = false, needsEnable = false;
        try {
            for (ActivityInfo info : manager.getPackageInfo(getPackageName(),
                    PackageManager.GET_ACTIVITIES | PackageManager.MATCH_DISABLED_COMPONENTS).activities) {
                if (!ScoutingActivity.class.getName().equals(info.targetActivity)) continue;
                ComponentName component = new ComponentName(this, info.name);
                int state = manager.getComponentEnabledSetting(component);
                boolean enabled = state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED ||
                        (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && info.enabled);
                if (component.equals(active)) {
                    found = true;
                    needsEnable = !enabled;
                } else if (enabled) disableList.add(component);
            }
        } catch (PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); }
        if (!found || (!needsEnable && disableList.isEmpty())) return;
        int enable = PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
        int disable = PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
        int flags = PackageManager.DONT_KILL_APP;
        if (Build.VERSION.SDK_INT >= 33) {
            List<PackageManager.ComponentEnabledSetting> changes = new ArrayList<>();
            if (needsEnable) changes.add(new PackageManager.ComponentEnabledSetting(active, enable, flags));
            for (ComponentName component : disableList) changes.add(new PackageManager.ComponentEnabledSetting(component, disable, flags));
            manager.setComponentEnabledSettings(changes);
        } else {
            if (needsEnable) manager.setComponentEnabledSetting(active, enable, flags);
            for (ComponentName component : disableList) manager.setComponentEnabledSetting(component, disable, flags);
        }
    }

    @Override
    public void onBackPressed() {
        navigateBack();
    }

    private void navigateBack() {
        dashboard.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');if(d)dismissDialog(d);return !!d})()", result -> {
            if ("true".equals(result)) return;
            if (dashboard.canGoBack()) dashboard.goBack(); else finish();
        });
    }
}
