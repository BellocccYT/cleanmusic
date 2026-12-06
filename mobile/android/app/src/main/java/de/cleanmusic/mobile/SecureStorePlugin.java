package de.cleanmusic.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.SecureRandom;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * SecureStore: ein kleiner geheimer Datensatz (Sitzungstoken + Datenschlüssel
 * des Geräte-Abgleichs), verschlüsselt mit einem Schlüssel im Android-Keystore
 * (AES-256-GCM). Nur diese App kann ihn lesen; Backups enthalten ihn nicht.
 *
 * read() -> { value }  (leer, wenn nichts gespeichert ist)
 * write({ value }) -> { ok }
 * clear() -> { ok }
 */
@CapacitorPlugin(name = "SecureStore")
public class SecureStorePlugin extends Plugin {
    private static final String PREFS = "cleanmusic.secure";
    private static final String ENTRY = "blob";
    private static final String KEY_ALIAS = "cleanmusic.secure.v1";
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;
    private static final int MAX_CHARS = 64 * 1024;

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY_ALIAS)) {
            return (SecretKey) store.getKey(KEY_ALIAS, null);
        }
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return generator.generateKey();
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void read(PluginCall call) {
        JSObject result = new JSObject();
        String stored = prefs().getString(ENTRY, "");
        if (stored == null || stored.isEmpty()) {
            result.put("value", "");
            call.resolve(result);
            return;
        }
        try {
            byte[] blob = Base64.decode(stored, Base64.NO_WRAP);
            if (blob.length <= IV_BYTES) throw new IllegalStateException("blob");
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(TAG_BITS, blob, 0, IV_BYTES));
            byte[] plain = cipher.doFinal(blob, IV_BYTES, blob.length - IV_BYTES);
            result.put("value", new String(plain, StandardCharsets.UTF_8));
        } catch (Exception error) {
            // Key gone (restore, wipe): drop the unreadable blob instead of
            // failing forever. The app then simply asks to couple again.
            prefs().edit().remove(ENTRY).apply();
            result.put("value", "");
            result.put("reset", true);
        }
        call.resolve(result);
    }

    @PluginMethod
    public void write(PluginCall call) {
        String value = call.getString("value", "");
        if (value == null || value.length() > MAX_CHARS) {
            call.reject("value");
            return;
        }
        try {
            byte[] iv = new byte[IV_BYTES];
            new SecureRandom().nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key(), new GCMParameterSpec(TAG_BITS, iv));
            byte[] sealed = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
            byte[] blob = new byte[iv.length + sealed.length];
            System.arraycopy(iv, 0, blob, 0, iv.length);
            System.arraycopy(sealed, 0, blob, iv.length, sealed.length);
            prefs().edit().putString(ENTRY, Base64.encodeToString(blob, Base64.NO_WRAP)).apply();
            JSObject result = new JSObject();
            result.put("ok", true);
            call.resolve(result);
        } catch (Exception error) {
            call.reject(String.valueOf(error.getMessage()));
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        prefs().edit().remove(ENTRY).apply();
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }
}
