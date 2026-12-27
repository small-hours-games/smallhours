package se.aldervall.smallhours.tv;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.net.Uri;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Smallhours TV: a fullscreen WebView locked to the host (TV) screen.
 * Loads {@code tv_url} (…/tv), which creates a room and shows /host/CODE?tv=1.
 * Any navigation outside /tv and /host/* is refused and sent back to /tv.
 *
 * <p>The page finds the app through {@code window.SHTv} (see {@link AppBridge}) and
 * public/js/tv-app.js; an app without a newer method must keep working with the page.
 */
public class MainActivity extends Activity {
    private static final long RETRY_MS = 5000;
    private static final long BACK_EXIT_WINDOW_MS = 2000;
    private static final long BACK_ANSWER_MS = 700;
    /** A page that never says it is ready (an older server) is shown this long after it has loaded. */
    private static final long READY_WAIT_MS = 8000;
    private static final long FADE_MS = 250;
    /** Nobody needs an error message all night: after this long without contact the TV may sleep. */
    private static final long OFFLINE_AWAKE_MS = 10 * 60 * 1000;
    /** A web engine that dies again this soon after a restart gets a new room instead of the old one. */
    private static final long CRASH_WINDOW_MS = 60 * 1000;
    private static final int CRASH_LIMIT = 3;
    /** The lobby is sized with container query units, which arrived in Chromium 105. */
    private static final int MIN_CHROMIUM = 105;
    private static final String WEBVIEW_PACKAGE = "com.google.android.webview";
    private static final String STATE_PAGE = "page";

    private static final int NIGHT_NAVY = Color.rgb(11, 21, 48);
    private static final int NIGHT_GLOW = Color.rgb(28, 47, 99);
    private static final int BUTTON_NAVY = Color.rgb(27, 42, 82);
    private static final int SPLASH_WHITE = Color.rgb(248, 250, 252);
    private static final int SPLASH_GOLD = Color.rgb(250, 204, 21);
    private static final int SPLASH_MUTED = Color.rgb(148, 163, 184);

    private final Handler handler = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private WebView web;          // null while the web engine is missing, too old or being replaced
    private LinearLayout overlay;
    private CardFan fan;
    private TextView status;
    private Button action;
    private Button skip;
    private Uri entry;
    private String page;          // where to go (back) to: the room on screen, or the entry page
    private boolean resumed;
    private long offlineSince;
    private long lastCrash;
    private int crashes;
    private boolean pageFailed;   // the last load ended in an error; cleared when the next one is made
    private long lastBackPress;

    private final Runnable retry = new Runnable() {
        @Override
        public void run() {
            if (web == null) return;
            pageFailed = false;
            web.loadUrl(page);
        }
    };

    /** The page can be seen: the loading screen fades away. */
    private final Runnable uncover = new Runnable() {
        @Override
        public void run() {
            handler.removeCallbacks(this);
            if (pageFailed || web == null || overlay.getVisibility() != View.VISIBLE) return;
            overlay.animate().alpha(0f).setDuration(FADE_MS).withEndAction(new Runnable() {
                @Override
                public void run() {
                    overlay.setVisibility(View.GONE);
                }
            });
        }
    };

    private final Runnable restart = new Runnable() {
        @Override
        public void run() {
            startWeb();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        entry = Uri.parse(getString(R.string.tv_url));

        // Android may close the app in the background: come back to the same room. A room that is
        // gone sends the page to /tv by itself.
        String saved = savedInstanceState == null ? null : savedInstanceState.getString(STATE_PAGE);
        page = saved != null && isAllowed(Uri.parse(saved)) ? saved : entry.toString();

        root = new FrameLayout(this);
        root.setBackgroundColor(NIGHT_NAVY);

        // Dev app only: lets chrome://inspect and the TV benchmark read frame times over adb.
        if (getResources().getBoolean(R.bool.web_debug)) WebView.setWebContentsDebuggingEnabled(true);

        overlay = new LinearLayout(this);
        overlay.setOrientation(LinearLayout.VERTICAL);
        overlay.setGravity(Gravity.CENTER);
        int wide = getResources().getDisplayMetrics().widthPixels;
        int high = getResources().getDisplayMetrics().heightPixels;
        float unit = Math.min(high * 0.0052f, wide * 0.002925f);
        GradientDrawable glow = new GradientDrawable();
        glow.setGradientType(GradientDrawable.RADIAL_GRADIENT);
        glow.setColors(new int[] { NIGHT_GLOW, NIGHT_NAVY });
        glow.setGradientCenter(0.5f, 0.45f);
        glow.setGradientRadius(wide * 0.55f);
        overlay.setBackground(glow);
        overlay.setClipChildren(false);   // the turning cards reach a little over the edge of their view

        // The page's own loading screen looks the same (public/css/card-loader.css)
        fan = new CardFan(this);
        fan.setContentDescription(getString(R.string.app_name));
        overlay.addView(fan, new LinearLayout.LayoutParams(
                Math.round(CardFan.WIDE * unit), Math.round(CardFan.HIGH * unit)));

        ImageView brand = new ImageView(this);
        brand.setImageResource(R.drawable.splash_wordmark);
        brand.setAdjustViewBounds(true);
        LinearLayout.LayoutParams brandParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, Math.round(high * 0.09f));
        brandParams.topMargin = Math.round(high * 0.04f);
        overlay.addView(brand, brandParams);

        status = new TextView(this);
        status.setText(R.string.connecting);
        status.setTextColor(SPLASH_MUTED);
        status.setTextSize(TypedValue.COMPLEX_UNIT_PX, Math.min(high * 0.034f, wide * 0.02f));
        status.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams statusParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        statusParams.topMargin = Math.round(high * 0.03f);
        overlay.addView(status, statusParams);

        action = overlayButton();
        skip = overlayButton();

        root.addView(overlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        setContentView(root);
        startWeb();
    }

    /** The loading screen, over the page. The cards move while there is something to wait for. */
    private void cover(boolean moving) {
        handler.removeCallbacks(uncover);
        overlay.animate().cancel();   // its end action does not run then
        overlay.setAlpha(1f);
        fan.setMoving(moving);
        overlay.setVisibility(View.VISIBLE);
    }

    private Button overlayButton() {
        Button button = new Button(this);
        button.setAllCaps(false);
        button.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        button.setTypeface(Typeface.DEFAULT_BOLD);
        // Same look as the page's own menu: gold is where the remote is
        int[] focused = { android.R.attr.state_focused };
        StateListDrawable back = new StateListDrawable();
        back.addState(focused, pill(SPLASH_GOLD));
        back.addState(new int[0], pill(BUTTON_NAVY));
        button.setBackground(back);
        button.setTextColor(new ColorStateList(new int[][] { focused, new int[0] },
                new int[] { NIGHT_NAVY, SPLASH_WHITE }));
        button.setStateListAnimator(null);
        button.setPadding(dp(24), dp(10), dp(24), dp(10));
        button.setVisibility(View.GONE);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(18);
        overlay.addView(button, params);
        return button;
    }

    private GradientDrawable pill(int color) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(dp(14));
        return shape;
    }

    /** Make the web view and open the page; also used after the web engine has crashed. */
    private void startWeb() {
        String agent;
        try {
            // Throws when the TV has no web engine, or while the Play Store is updating it.
            web = new WebView(this);
            agent = web.getSettings().getUserAgentString();
        } catch (RuntimeException e) {
            web = null;
            showEngineProblem(false);
            handler.postDelayed(restart, RETRY_MS);
            return;
        }
        int version = chromiumVersion(agent);
        if (version > 0 && version < MIN_CHROMIUM) {
            showEngineProblem(true);
            return;
        }
        openWeb();
    }

    private void openWeb() {
        action.setVisibility(View.GONE);
        skip.setVisibility(View.GONE);
        web.setBackgroundColor(NIGHT_NAVY);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        // Music Quiz clips and sound effects must play without anyone touching the TV
        s.setMediaPlaybackRequiresUserGesture(false);
        // Honour the page's viewport width so the TV gets the wide (desktop) layout
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        // Nothing here reads files or other apps' content
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new HostOnlyClient());
        web.addJavascriptInterface(new AppBridge(), "SHTv");
        // Read-only WiFi signal for the Radar Lab dev game (issue #163). Only our own
        // host pages ever load here (see isAllowed), and the bridge has no setters.
        // Only the dev app (FLAVOR=dev) has the WiFi permission and this bridge; see build.sh.
        if (getResources().getBoolean(R.bool.radar_bridge)) web.addJavascriptInterface(new RadarBridge(
                (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE)), "SHRadar");
        root.addView(web, 0, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (!resumed) web.onPause();
        web.requestFocus();
        pageFailed = false;
        web.loadUrl(page);
    }

    private static int chromiumVersion(String agent) {
        Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(agent == null ? "" : agent);
        return m.find() ? Integer.parseInt(m.group(1)) : 0;
    }

    /** The TV's web engine is missing or too old for the games: say so, and offer its Play page. */
    private void showEngineProblem(boolean canTry) {
        status.setText(canTry ? R.string.engine_old : R.string.engine_missing);
        status.setTextColor(SPLASH_WHITE);
        cover(false);
        final Intent store = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + WEBVIEW_PACKAGE));
        action.setText(R.string.engine_update);
        action.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                try {
                    startActivity(store);
                    // The new engine is only picked up by a fresh start.
                    finish();
                } catch (RuntimeException e) {
                    Toast.makeText(MainActivity.this, R.string.engine_no_store, Toast.LENGTH_LONG).show();
                }
            }
        });
        action.setVisibility(View.VISIBLE);
        action.requestFocus();
        skip.setText(R.string.engine_try);
        skip.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                status.setText(R.string.connecting);
                fan.setMoving(true);
                openWeb();
            }
        });
        skip.setVisibility(canTry ? View.VISIBLE : View.GONE);
    }

    private void keepAwake(boolean on) {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    /** What the page may ask of the app. Only our own pages ever load here (see isAllowed). */
    final class AppBridge {
        /** {versionCode, versionName, source}: source is "play" when Google Play installed the app. */
        @JavascriptInterface
        public String info() {
            int code = 0;
            String name = "";
            try {
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
                code = versionCode(info);
                name = info.versionName;
            } catch (PackageManager.NameNotFoundException e) {
                // our own package is always there
            }
            return "{\"versionCode\":" + code + ",\"versionName\":\"" + name
                    + "\",\"source\":\"" + (fromPlay() ? "play" : "download") + "\"}";
        }

        /** The page is drawn, or has a message of its own: the loading screen can go. */
        @JavascriptInterface
        public void ready() {
            handler.post(uncover);
        }

        /** The page knows whether anyone is playing: an empty lobby may let the TV sleep. */
        @JavascriptInterface
        public void keepAwake(final boolean on) {
            handler.post(new Runnable() {
                @Override
                public void run() {
                    MainActivity.this.keepAwake(on);
                }
            });
        }
    }

    @SuppressWarnings("deprecation") // versionCode is an int below API 28, and ours always fits in one
    private static int versionCode(PackageInfo info) {
        return info.versionCode;
    }

    @SuppressWarnings("deprecation") // getInstallSourceInfo needs API 30
    private boolean fromPlay() {
        return "com.android.vending".equals(getPackageManager().getInstallerPackageName(getPackageName()));
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }

    /**
     * The TV's own WiFi link, as JSON {rssi, txMbps, rxMbps, ts}: what Android lets a
     * normal app see. Android refreshes RSSI only every few seconds, which the Radar Lab
     * measures. Needs ACCESS_WIFI_STATE (install-time, no prompt); no location access.
     */
    static final class RadarBridge {
        private final WifiManager wifi;

        RadarBridge(WifiManager wifi) {
            this.wifi = wifi;
        }

        @JavascriptInterface
        @SuppressWarnings("deprecation") // getConnectionInfo still reports RSSI on API 31+
        public String sample() {
            if (wifi == null) return "null";
            WifiInfo info = wifi.getConnectionInfo();
            if (info == null) return "null";
            int tx = -1;
            int rx = -1;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                tx = info.getTxLinkSpeedMbps();
                rx = info.getRxLinkSpeedMbps();
            }
            return "{\"rssi\":" + info.getRssi() + ",\"txMbps\":" + tx + ",\"rxMbps\":" + rx
                    + ",\"ts\":" + System.currentTimeMillis() + "}";
        }
    }

    /** Only the TV entry page and host screens of our own server. */
    private boolean isAllowed(Uri uri) {
        if (uri == null || !entry.getScheme().equals(uri.getScheme())
                || !entry.getAuthority().equals(uri.getAuthority())) {
            return false;
        }
        String path = uri.getPath() == null ? "" : uri.getPath();
        return path.equals("/tv") || path.equals("/tv/") || path.startsWith("/host/");
    }

    private boolean guard(WebView view, Uri uri) {
        if (isAllowed(uri)) return false;
        view.loadUrl(entry.toString());
        return true;
    }

    private void showOffline(int message) {
        pageFailed = true;
        long now = SystemClock.elapsedRealtime();
        if (offlineSince == 0) offlineSince = now;
        else if (now - offlineSince > OFFLINE_AWAKE_MS) keepAwake(false);
        status.setText(message);
        status.setTextColor(SPLASH_WHITE);
        cover(true);
        handler.removeCallbacks(retry);
        handler.postDelayed(retry, RETRY_MS);
    }

    private class HostOnlyClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return guard(view, request.getUrl());
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return guard(view, Uri.parse(url));
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            // Not the place to clear pageFailed: a server error is reported before the page starts.
            // A retry keeps the message on screen instead of flickering between two texts.
            if (offlineSince != 0) return;
            status.setText(R.string.connecting);
            status.setTextColor(SPLASH_MUTED);
            // Also from the entry page to the room: the screen in between is never seen.
            if (view == web) cover(true);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (pageFailed) return;
            if (isAllowed(Uri.parse(url))) page = url;
            offlineSince = 0;
            keepAwake(true);   // until the page says otherwise
            // The page tells when it is drawn (AppBridge.ready); this is for one that does not.
            handler.removeCallbacks(uncover);
            handler.postDelayed(uncover, READY_WAIT_MS);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) showOffline(R.string.offline);
        }

        /** The server answers, but with an error: it is being updated. */
        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame()) showOffline(R.string.updating);
        }

        /** Never go on without a valid certificate. On a TV it nearly always means a wrong clock. */
        @Override
        public void onReceivedSslError(WebView view, SslErrorHandler ssl, SslError error) {
            ssl.cancel();
            if (entry.getAuthority().equals(Uri.parse(error.getUrl()).getAuthority())) showOffline(R.string.clock);
        }

        /** The web engine crashed or was closed to free memory. Without this the whole app would close. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view != web) return true;
            long now = SystemClock.elapsedRealtime();
            crashes = now - lastCrash < CRASH_WINDOW_MS ? crashes + 1 : 1;
            lastCrash = now;
            // The same page keeps bringing it down: leave it and start over with a new room.
            if (crashes >= CRASH_LIMIT) page = entry.toString();
            dropWeb();
            status.setText(R.string.restarting);
            status.setTextColor(SPLASH_WHITE);
            cover(true);
            handler.removeCallbacks(retry);
            handler.postDelayed(restart, crashes >= CRASH_LIMIT ? 4 * RETRY_MS : 1000);
            return true;
        }
    }

    private void dropWeb() {
        if (web == null) return;
        if (web.getParent() != null) ((ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        web = null;
    }

    /** Back closes the page's remote-control menu if it is open; otherwise press it twice to leave. */
    private void onBack() {
        if (web == null || overlay.getVisibility() == View.VISIBLE) {
            backTwice();
            return;
        }
        // A page that hangs never answers, and Back must still work then.
        final boolean[] answered = { false };
        final Runnable noAnswer = new Runnable() {
            @Override
            public void run() {
                answered[0] = true;
                backTwice();
            }
        };
        handler.postDelayed(noAnswer, BACK_ANSWER_MS);
        web.evaluateJavascript("!!(window.SH && SH.tvBack && SH.tvBack())", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (answered[0]) return;
                handler.removeCallbacks(noAnswer);
                if (!"true".equals(handled)) backTwice();
            }
        });
    }

    private void backTwice() {
        long now = SystemClock.elapsedRealtime();
        if (lastBackPress != 0 && now - lastBackPress < BACK_EXIT_WINDOW_MS) {
            finish();
        } else {
            lastBackPress = now;
            Toast.makeText(this, R.string.press_back_again, Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        // Back never navigates to other pages
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            if (event.getRepeatCount() == 0) onBack();
            return true;
        }
        // The web engine keeps this key to itself, so the page is told
        if (keyCode == KeyEvent.KEYCODE_MENU) {
            if (event.getRepeatCount() == 0 && web != null && overlay.getVisibility() != View.VISIBLE) {
                web.evaluateJavascript("window.SH && SH.tvMenu && SH.tvMenu()", null);
            }
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    @SuppressWarnings("deprecation") // the flag API is the only option below Android 11 (API 30)
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (!hasFocus) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController insets = getWindow().getInsetsController();
            if (insets != null) {
                insets.hide(WindowInsets.Type.systemBars());
                insets.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString(STATE_PAGE, page);
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        // The page goes quiet when it is hidden (Home button, input switch); see public/js/tv-app.js
        resumed = false;
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        dropWeb();
        super.onDestroy();
    }
}
