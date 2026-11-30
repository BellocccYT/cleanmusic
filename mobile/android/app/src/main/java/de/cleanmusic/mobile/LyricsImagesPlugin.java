package de.cleanmusic.mobile;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;
import android.provider.DocumentsContract;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Eigene Bilder für die Motion-Songtexte auf Android (F2).
 *
 * Die Ordnerwahl läuft über das Storage Access Framework
 * (ACTION_OPEN_DOCUMENT_TREE). Der Baum-URI wird dauerhaft gespeichert
 * (takePersistableUriPermission), damit die Auswahl einen Neustart überlebt.
 *
 * Für die Bühne werden keine content://-URIs an den WebView gereicht: die
 * Bilder werden einmalig verkleinert (max. 1600 px, JPEG) in den App-Cache
 * gelegt. Es wird nichts kopiert, hochgeladen oder verändert – der Cache
 * enthält nur Anzeigekopien und wird beim Entfernen eines Ordners gelöscht.
 *
 * Gleicher Vertrag wie am Desktop:
 *   { folder, name, folders, images, missing, missingImages, expectedImages,
 *     limit, added?, addedName?, addedCount?, duplicate? }
 */
@CapacitorPlugin(name = "LyricsImages")
public class LyricsImagesPlugin extends Plugin {

    private static final String PREFS = "cleanmusic.lyrics_images";
    private static final String KEY_TREES = "trees";
    private static final String KEY_COUNTS = "counts";

    private static final int MAX_FOLDERS = 8;
    private static final int MAX_COUNT = 150;
    private static final int MAX_DEPTH = 2;
    private static final int MAX_ENTRIES = 4000;
    private static final long MAX_BYTES = 30L * 1024 * 1024;
    private static final int MAX_EDGE = 1600;

    private static final Set<String> IMAGE_EXTENSIONS = new HashSet<>();
    static {
        Collections.addAll(IMAGE_EXTENSIONS, ".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".bmp");
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /* ------------------------------------------------------------------ *
     * Öffentliche Plugin-Methoden
     * ------------------------------------------------------------------ */

    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(call, intent, "handlePick");
    }

    @ActivityCallback
    private void handlePick(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result == null ? null : result.getData();
        if (result == null
                || result.getResultCode() != Activity.RESULT_OK
                || data == null
                || data.getData() == null) {
            JSObject canceled = new JSObject();
            canceled.put("canceled", true);
            call.resolve(canceled);
            return;
        }

        Uri tree = data.getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(
                    tree, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (SecurityException ignored) {
            // Manche Anbieter vergeben kein dauerhaftes Recht; die Auswahl
            // funktioniert dann bis zum nächsten Start.
        }

        List<String> trees = readTrees();
        String value = tree.toString();
        if (trees.contains(value)) {
            scanAsync(call, value, false, true);
            return;
        }
        if (trees.size() >= MAX_FOLDERS) {
            call.resolve(error("Mehr als " + MAX_FOLDERS + " Bilder-Ordner gehen nicht."));
            return;
        }
        trees.add(value);
        writeTrees(trees);
        scanAsync(call, value, false, false);
    }

    @PluginMethod
    public void get(PluginCall call) {
        if (readTrees().isEmpty()) {
            call.resolve(emptyInfo());
            return;
        }
        scanAsync(call, null, false, false);
    }

    @PluginMethod
    public void refresh(PluginCall call) {
        scanAsync(call, null, true, false);
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String value = String.valueOf(call.getString("folder", ""));
        List<String> trees = readTrees();
        if (trees.remove(value)) {
            writeTrees(trees);
            JSONObject counts = readCounts();
            counts.remove(value);
            writeCounts(counts);
            deleteFolderCache(value);
            releaseTree(value);
        }
        scanAsync(call, null, false, false);
    }

    @PluginMethod
    public void add(PluginCall call) {
        // Auf Android gibt es keinen Dateipfad zum Ziehen; die Ordnerwahl
        // läuft immer über `pick` (SAF).
        call.resolve(error("Bitte den Ordner über „Ordner wählen“ hinzufügen."));
    }

    @PluginMethod
    public void clear(PluginCall call) {
        for (String value : readTrees()) releaseTree(value);
        writeTrees(new ArrayList<>());
        writeCounts(new JSONObject());
        deleteCacheDir();
        call.resolve(emptyInfo());
    }

    /* ------------------------------------------------------------------ *
     * Scannen (im Hintergrund, damit die Oberfläche flüssig bleibt)
     * ------------------------------------------------------------------ */

    private void scanAsync(PluginCall call, String addedTree, boolean resetCounts, boolean duplicate) {
        new Thread(() -> {
            try {
                JSObject out = scanInfo(addedTree, resetCounts);
                if (duplicate) out.put("duplicate", true);
                call.resolve(out);
            } catch (Exception error) {
                call.reject("Bilder: " + (error.getMessage() == null ? "unbekannter Fehler" : error.getMessage()));
            }
        }, "cleanmusic-lyrics-images").start();
    }

    private JSObject scanInfo(String addedTree, boolean resetCounts) {
        List<String> trees = readTrees();
        JSONObject counts = readCounts();
        JSArray folders = new JSArray();
        JSArray images = new JSArray();

        int missingImages = 0;
        int expectedImages = 0;
        boolean allMissing = !trees.isEmpty();

        Map<String, Integer> countNow = new HashMap<>();
        Map<String, String> nameNow = new HashMap<>();

        for (String value : trees) {
            Uri tree = Uri.parse(value);
            List<Photo> list = new ArrayList<>();
            String name = "";
            boolean missing = false;
            try {
                name = folderName(tree);
                if (name.isEmpty()) throw new IllegalStateException("Ordner nicht lesbar");
                collect(tree, DocumentsContract.getTreeDocumentId(tree), 0, list, new int[] { 0 });
            } catch (Exception error) {
                missing = true;
            }
            if (!missing) {
                allMissing = false;
                Collections.sort(list, (a, b) -> a.name.compareToIgnoreCase(b.name));
            }

            // Cache nur aufräumen, wenn der Ordner lesbar ist – ein kurzer
            // Berechtigungsfehler soll die vorhandenen Bilder nicht löschen.
            if (!missing) {
                Set<String> keep = new HashSet<>();
                for (Photo photo : list) keep.add(photo.cache.getName());
                cleanFolderCache(value, keep);
            }

            int count = list.size();
            int expected = resetCounts
                    ? count
                    : Math.max(counts.optInt(value, 0), count);
            int folderMissing = missing ? expected : Math.max(0, expected - count);
            missingImages += folderMissing;
            expectedImages += Math.max(expected, count);
            countNow.put(value, count);
            nameNow.put(value, name);

            if (!missing && (resetCounts || !counts.has(value) || value.equals(addedTree))) {
                try {
                    counts.put(value, count);
                } catch (Exception ignored) {
                    // JSON-Fehler dürfen die Anzeige nicht stoppen.
                }
            }

            for (Photo photo : list) {
                if (images.length() >= MAX_COUNT) break;
                JSObject image = new JSObject();
                image.put("url", photo.url);
                image.put("name", photo.name);
                image.put("folder", value);
                image.put("folderName", name);
                image.put("relative", photo.name);
                images.put(image);
            }

            JSObject folder = new JSObject();
            folder.put("folder", value);
            folder.put("name", name);
            folder.put("count", count);
            folder.put("expected", Math.max(expected, count));
            folder.put("missing", missing);
            folder.put("missingImages", folderMissing);
            folders.put(folder);
        }

        if (resetCounts || addedTree != null) writeCounts(counts);

        JSObject out = new JSObject();
        out.put("ok", true);
        out.put("folder", trees.isEmpty() ? "" : trees.get(0));
        out.put("name", trees.isEmpty() ? "" : nameNow.getOrDefault(trees.get(0), ""));
        out.put("folders", folders);
        out.put("images", images);
        out.put("missing", allMissing);
        out.put("missingImages", missingImages);
        out.put("expectedImages", expectedImages);
        out.put("limit", MAX_FOLDERS);
        if (addedTree != null) {
            out.put("added", addedTree);
            out.put("addedName", nameNow.getOrDefault(addedTree, ""));
            out.put("addedCount", countNow.getOrDefault(addedTree, 0));
        }
        return out;
    }

    /* ------------------------------------------------------------------ *
     * SAF-Baum lesen
     * ------------------------------------------------------------------ */

    private void collect(Uri tree, String parentId, int depth, List<Photo> out, int[] guard) {
        if (out.size() >= MAX_COUNT || guard[0] >= MAX_ENTRIES) return;
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId);
        String[] projection = {
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE,
                DocumentsContract.Document.COLUMN_SIZE,
                DocumentsContract.Document.COLUMN_LAST_MODIFIED,
        };
        try (Cursor cursor = getContext().getContentResolver()
                .query(children, projection, null, null, null)) {
            if (cursor == null) return;
            int idColumn = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
            int nameColumn = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
            int mimeColumn = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_MIME_TYPE);
            int sizeColumn = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE);
            int modifiedColumn = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED);

            while (cursor.moveToNext() && out.size() < MAX_COUNT && guard[0] < MAX_ENTRIES) {
                guard[0] += 1;
                String documentId = cursor.getString(idColumn);
                String name = cursor.getString(nameColumn);
                String mime = cursor.getString(mimeColumn);
                if (name == null || name.startsWith(".")) continue;

                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    if (depth < MAX_DEPTH) collect(tree, documentId, depth + 1, out, guard);
                    continue;
                }
                if (!isImageName(name)) continue;

                long size = sizeColumn < 0 || cursor.isNull(sizeColumn) ? -1 : cursor.getLong(sizeColumn);
                if (size > MAX_BYTES) continue;
                long modified = modifiedColumn < 0 || cursor.isNull(modifiedColumn)
                        ? 0
                        : cursor.getLong(modifiedColumn);

                Uri document = DocumentsContract.buildDocumentUriUsingTree(tree, documentId);
                File cached = cacheImage(tree, document, modified, size);
                if (cached == null) continue;
                out.add(new Photo(name, Uri.fromFile(cached).toString(), cached));
            }
        } catch (Exception ignored) {
            // Einzelne Anbieter liefern gelegentlich keine Spalten; der Rest
            // des Ordners bleibt trotzdem nutzbar.
        }
    }

    private String folderName(Uri tree) {
        Uri document = DocumentsContract.buildDocumentUriUsingTree(
                tree, DocumentsContract.getTreeDocumentId(tree));
        String[] projection = { DocumentsContract.Document.COLUMN_DISPLAY_NAME };
        try (Cursor cursor = getContext().getContentResolver()
                .query(document, projection, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                String value = cursor.getString(0);
                if (value != null) return value.trim();
            }
        } catch (Exception ignored) {
            /* fällt auf leer zurück */
        }
        return "";
    }

    /* ------------------------------------------------------------------ *
     * Vorschaubilder im Cache (max. 1600 px, JPEG)
     * ------------------------------------------------------------------ */

    private File cacheImage(Uri tree, Uri document, long modified, long size) {
        File dir = folderCacheDir(tree);
        if (!dir.exists() && !dir.mkdirs()) return null;
        String key = sha1(document.toString() + "|" + modified + "|" + size);
        File target = new File(dir, key + ".jpg");
        if (target.exists() && target.length() > 0) return target;

        File temp = new File(dir, key + ".tmp");
        Bitmap bitmap = null;
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            try (InputStream input = getContext().getContentResolver().openInputStream(document)) {
                if (input == null) return null;
                BitmapFactory.decodeStream(input, null, bounds);
            }
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;

            int sample = 1;
            while (Math.max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 1920) sample *= 2;
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inSampleSize = sample;
            options.inPreferredConfig = Bitmap.Config.ARGB_8888;
            try (InputStream input = getContext().getContentResolver().openInputStream(document)) {
                if (input == null) return null;
                bitmap = BitmapFactory.decodeStream(input, null, options);
            }
            if (bitmap == null) return null;

            bitmap = orient(bitmap, document);
            bitmap = shrink(bitmap);

            Bitmap flattened = Bitmap.createBitmap(
                    bitmap.getWidth(), bitmap.getHeight(), Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(flattened);
            canvas.drawColor(Color.WHITE);
            canvas.drawBitmap(bitmap, 0, 0, null);

            try (FileOutputStream output = new FileOutputStream(temp)) {
                if (!flattened.compress(Bitmap.CompressFormat.JPEG, 86, output)) {
                    temp.delete();
                    return null;
                }
            } finally {
                if (flattened != bitmap) flattened.recycle();
            }
            if (!temp.renameTo(target)) {
                temp.delete();
                return null;
            }
            return target;
        } catch (Exception error) {
            temp.delete();
            return null;
        } finally {
            if (bitmap != null && !bitmap.isRecycled()) bitmap.recycle();
        }
    }

    private Bitmap orient(Bitmap bitmap, Uri document) {
        int orientation = ExifInterface.ORIENTATION_NORMAL;
        try (InputStream input = getContext().getContentResolver().openInputStream(document)) {
            if (input != null) {
                orientation = new ExifInterface(input)
                        .getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
            }
        } catch (Exception ignored) {
            /* ohne EXIF bleibt das Bild wie es ist */
        }
        Matrix matrix = new Matrix();
        switch (orientation) {
            case ExifInterface.ORIENTATION_ROTATE_90:
                matrix.postRotate(90);
                break;
            case ExifInterface.ORIENTATION_ROTATE_180:
                matrix.postRotate(180);
                break;
            case ExifInterface.ORIENTATION_ROTATE_270:
                matrix.postRotate(270);
                break;
            case ExifInterface.ORIENTATION_FLIP_HORIZONTAL:
                matrix.postScale(-1f, 1f);
                break;
            case ExifInterface.ORIENTATION_FLIP_VERTICAL:
                matrix.postScale(1f, -1f);
                break;
            case ExifInterface.ORIENTATION_TRANSPOSE:
                matrix.postRotate(90);
                matrix.postScale(-1f, 1f);
                break;
            case ExifInterface.ORIENTATION_TRANSVERSE:
                matrix.postRotate(270);
                matrix.postScale(-1f, 1f);
                break;
            default:
                return bitmap;
        }
        try {
            Bitmap transformed = Bitmap.createBitmap(
                    bitmap, 0, 0, bitmap.getWidth(), bitmap.getHeight(), matrix, true);
            if (transformed != bitmap) bitmap.recycle();
            return transformed;
        } catch (Exception error) {
            return bitmap;
        }
    }

    private Bitmap shrink(Bitmap bitmap) {
        int width = bitmap.getWidth();
        int height = bitmap.getHeight();
        int longest = Math.max(width, height);
        if (longest <= MAX_EDGE) return bitmap;
        float ratio = MAX_EDGE / (float) longest;
        int nextWidth = Math.max(1, Math.round(width * ratio));
        int nextHeight = Math.max(1, Math.round(height * ratio));
        Bitmap scaled = Bitmap.createScaledBitmap(bitmap, nextWidth, nextHeight, true);
        if (scaled != bitmap) bitmap.recycle();
        return scaled;
    }

    private File folderCacheDir(Uri tree) {
        return new File(new File(getContext().getCacheDir(), "lyrics-images"), sha1(tree.toString()).substring(0, 16));
    }

    private void cleanFolderCache(String tree, Set<String> keep) {
        File dir = folderCacheDir(Uri.parse(tree));
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File file : files) {
            if (!keep.contains(file.getName())) file.delete();
        }
    }

    private void deleteFolderCache(String tree) {
        deleteRecursive(folderCacheDir(Uri.parse(tree)));
    }

    private void releaseTree(String tree) {
        try {
            getContext().getContentResolver().releasePersistableUriPermission(
                    Uri.parse(tree), Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (SecurityException ignored) {
            // Recht war nur für diese Sitzung oder ist bereits weg.
        }
    }

    private void deleteCacheDir() {
        deleteRecursive(new File(getContext().getCacheDir(), "lyrics-images"));
    }

    private static void deleteRecursive(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) deleteRecursive(child);
            }
        }
        file.delete();
    }

    /* ------------------------------------------------------------------ *
     * Speicher (Baum-URIs und letzte Anzahl)
     * ------------------------------------------------------------------ */

    private List<String> readTrees() {
        List<String> trees = new ArrayList<>();
        try {
            JSONArray array = new JSONArray(prefs().getString(KEY_TREES, "[]"));
            for (int index = 0; index < array.length() && trees.size() < MAX_FOLDERS; index += 1) {
                String value = array.optString(index, "");
                if (value.isEmpty() || trees.contains(value)) continue;
                trees.add(value);
            }
        } catch (Exception ignored) {
            /* kaputter Eintrag: leer starten */
        }
        return trees;
    }

    private void writeTrees(List<String> trees) {
        JSONArray array = new JSONArray();
        for (String value : trees) array.put(value);
        prefs().edit().putString(KEY_TREES, array.toString()).apply();
    }

    private JSONObject readCounts() {
        try {
            String raw = prefs().getString(KEY_COUNTS, "{}");
            JSONObject object = new JSONObject(raw == null ? "{}" : raw);
            return object;
        } catch (Exception ignored) {
            return new JSONObject();
        }
    }

    private void writeCounts(JSONObject counts) {
        prefs().edit().putString(KEY_COUNTS, counts.toString()).apply();
    }

    /* ------------------------------------------------------------------ *
     * Kleine Helfer
     * ------------------------------------------------------------------ */

    private static boolean isImageName(String name) {
        int dot = name == null ? -1 : name.lastIndexOf('.');
        if (dot <= 0) return false;
        return IMAGE_EXTENSIONS.contains(name.substring(dot).toLowerCase(Locale.ROOT));
    }

    private static String sha1(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-1");
            byte[] bytes = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(bytes.length * 2);
            for (byte item : bytes) {
                hex.append(Character.forDigit((item >> 4) & 0xF, 16));
                hex.append(Character.forDigit(item & 0xF, 16));
            }
            return hex.toString();
        } catch (Exception error) {
            return Integer.toHexString(value.hashCode());
        }
    }

    private static JSObject error(String message) {
        JSObject out = new JSObject();
        out.put("error", message);
        return out;
    }

    private static JSObject emptyInfo() {
        JSObject out = new JSObject();
        out.put("ok", true);
        out.put("folder", "");
        out.put("name", "");
        out.put("folders", new JSArray());
        out.put("images", new JSArray());
        out.put("missing", false);
        out.put("missingImages", 0);
        out.put("expectedImages", 0);
        out.put("limit", MAX_FOLDERS);
        return out;
    }

    private static final class Photo {
        final String name;
        final String url;
        final File cache;

        Photo(String name, String url, File cache) {
            this.name = name;
            this.url = url;
            this.cache = cache;
        }
    }
}
