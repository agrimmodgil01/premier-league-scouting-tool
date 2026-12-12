package com.agrimmodgil.touchline;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import androidx.webkit.WebViewAssetLoader;
import java.util.Arrays;

public class ScoutingActivity extends Activity {
    private static final String HOME = "https://appassets.androidplatform.net/assets/index.html";
    private WebView dashboard;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.rgb(15, 18, 20));
        frame.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        dashboard = new WebView(this);
        dashboard.setBackgroundColor(Color.rgb(15, 18, 20));
        frame.addView(dashboard);
        setContentView(frame);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        dashboard.getSettings().setJavaScriptEnabled(true);
        dashboard.getSettings().setDomStorageEnabled(true);
        dashboard.getSettings().setAllowFileAccess(false);
        dashboard.getSettings().setAllowContentAccess(false);
        dashboard.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if ("touchline-icon".equals(url.getScheme())) {
                    String page = view.getUrl();
                    if (request.isForMainFrame() && page != null &&
                            HOME.equals(Uri.parse(page).buildUpon().fragment(null).build().toString()) &&
                            "launcher".equals(url.getHost())) {
                        if ("/manchester-united".equals(url.getPath())) setLauncherIcon(true);
                        else if ("/default".equals(url.getPath())) setLauncherIcon(false);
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

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        dashboard.saveState(state);
    }

    private void setLauncherIcon(boolean united) {
        PackageManager manager = getPackageManager();
        ComponentName original = new ComponentName(this, getPackageName() + ".MainActivity");
        ComponentName red = new ComponentName(this, getPackageName() + ".UnitedLauncher");
        ComponentName active = united ? red : original;
        ComponentName inactive = united ? original : red;
        int enable = PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
        int disable = PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
        int flags = PackageManager.DONT_KILL_APP;
        int activeState = manager.getComponentEnabledSetting(active);
        int inactiveState = manager.getComponentEnabledSetting(inactive);
        if ((activeState == enable || (!united && activeState == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT))
                && (inactiveState == disable || (!united && inactiveState == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT))) return;
        if (Build.VERSION.SDK_INT >= 33) {
            manager.setComponentEnabledSettings(Arrays.asList(
                    new PackageManager.ComponentEnabledSetting(active, enable, flags),
                    new PackageManager.ComponentEnabledSetting(inactive, disable, flags)));
        } else {
            manager.setComponentEnabledSetting(active, enable, flags);
            manager.setComponentEnabledSetting(inactive, disable, flags);
        }
    }

    @Override
    public void onBackPressed() {
        navigateBack();
    }

    private void navigateBack() {
        dashboard.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');if(d)d.close();return !!d})()", result -> {
            if ("true".equals(result)) return;
            if (dashboard.canGoBack()) dashboard.goBack(); else finish();
        });
    }
}
