package de.cleanmusic.mobile;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.ValueCallback;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

/**
 * Einstiegspunkt für Handy, Tablet, Android TV, Google TV und Fire TV.
 * Dieselbe APK, dieselbe Activity – die Oberfläche entscheidet sich beim
 * Start (boot.js) anhand von DeviceInfo.
 *
 * Deep Links (cleanmusic://…) aus Kamera-App oder Browser werden an die
 * Web-Oberfläche gegeben (window.CMCleanDeepLink, geprüft in native.js).
 */
public class MainActivity extends BridgeActivity {

    private String pendingDeepLink = null;
    private int deepLinkAttempts = 0;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackgroundAudioPlugin.class);
        registerPlugin(DeviceInfoPlugin.class);
        registerPlugin(MediaLibraryPlugin.class);
        registerPlugin(LyricsImagesPlugin.class);
        registerPlugin(UpdaterPlugin.class);
        registerPlugin(RemoteServerPlugin.class);
        registerPlugin(AppLinksPlugin.class);
        registerPlugin(SecureStorePlugin.class);
        super.onCreate(savedInstanceState);
        rememberDeepLink(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        rememberDeepLink(intent);
    }

    /**
     * Zurück-Taste: erst Overlays/Ansichten schließen, erst dann die App.
     * Die Web-Oberfläche entscheidet (window.CMBack), ob sie die Taste
     * verbraucht hat.
     */
    @Override
    public void onBackPressed() {
        if (bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().evaluateJavascript(
                    "(function(){try{return Boolean(window.CMBack && window.CMBack());}catch(e){return false;}})()",
                    new ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String value) {
                            if (!"true".equals(value)) MainActivity.super.onBackPressed();
                        }
                    });
            return;
        }
        super.onBackPressed();
    }

    private void rememberDeepLink(Intent intent) {
        if (intent == null || intent.getData() == null) return;
        String url = intent.getData().toString();
        if (url == null || !url.startsWith("cleanmusic://")) return;
        pendingDeepLink = url;
        deepLinkAttempts = 0;
        deliverDeepLink();
    }

    /** Hands the link to the page; retries while the WebView still loads. */
    private void deliverDeepLink() {
        if (pendingDeepLink == null) return;
        if (bridge == null || bridge.getWebView() == null) {
            retryDeepLink();
            return;
        }
        final String url = pendingDeepLink;
        String script = "(function(){try{return Boolean(window.CMCleanDeepLink && window.CMCleanDeepLink("
                + JSONObject.quote(url) + "));}catch(e){return false;}})()";
        bridge.getWebView().evaluateJavascript(script, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                if ("true".equals(value)) {
                    if (url.equals(pendingDeepLink)) pendingDeepLink = null;
                } else {
                    retryDeepLink();
                }
            }
        });
    }

    private void retryDeepLink() {
        if (pendingDeepLink == null) return;
        if (deepLinkAttempts >= 25) {
            pendingDeepLink = null;
            return;
        }
        deepLinkAttempts += 1;
        Runnable again = new Runnable() {
            @Override
            public void run() {
                deliverDeepLink();
            }
        };
        // The WebView may not exist yet while the page loads – retry on the
        // window in that case, otherwise the first link would be lost.
        if (bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().postDelayed(again, 400);
        } else if (getWindow() != null && getWindow().getDecorView() != null) {
            getWindow().getDecorView().postDelayed(again, 400);
        }
    }
}
