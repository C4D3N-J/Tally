package app.tally.budget;

import android.accounts.Account;
import android.content.Context;
import android.content.SharedPreferences;

import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkInfo;
import androidx.work.WorkManager;

import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Tasks;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.TimeUnit;

/**
 * Google Drive backups, shared by the plugin (the app is open) and BackupWorker (runs at the chosen time, even when
 * Tally is closed).
 *
 * The data lives in the WebView's IndexedDB, which Java can't read, so the web app hands over a snapshot (the same
 * JSON as Settings > Backup) whenever something changes; see saveSnapshot. A backup uploads that snapshot to a
 * visible "Tally backups" folder in the user's Drive and keeps the newest KEEP files there.
 *
 * Only the drive.file scope is asked for: Tally can see and change the files it made, nothing else in the Drive.
 * Access tokens come from Google Play services each time (AuthorizationClient), so no token is stored here. Once the
 * user has said yes, Play services hands one over silently, which is what lets the background job work.
 */
final class DriveBackup {
    static final String SCOPE = "https://www.googleapis.com/auth/drive.file";
    static final String FOLDER = "Tally backups";
    static final String PREFIX = "Tally backup ";
    static final int KEEP = 30;
    static final String WORK = "tally-drive-backup";
    private static final String API = "https://www.googleapis.com/drive/v3/";
    private static final String UPLOAD = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,createdTime,size";

    /** Thrown when Google needs the user to choose an account or say yes again (can't happen in the background). */
    static final class NeedsSignIn extends Exception {
        final android.app.PendingIntent intent;
        NeedsSignIn(android.app.PendingIntent intent) { super("Sign in to Google again"); this.intent = intent; }
    }

    private DriveBackup() {}

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("drive_backup", Context.MODE_PRIVATE); }

    static AuthorizationRequest request(String email) {
        AuthorizationRequest.Builder b = AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(new Scope(SCOPE)));
        if (email != null && !email.isEmpty()) b.setAccount(new Account(email, "com.google"));
        return b.build();
    }

    /** An access token for the signed-in account, without any UI. Call off the main thread. */
    static String token(Context c) throws Exception {
        String email = prefs(c).getString("email", null);
        AuthorizationResult r = Tasks.await(Identity.getAuthorizationClient(c).authorize(request(email)), 60, TimeUnit.SECONDS);
        if (r.hasResolution()) throw new NeedsSignIn(r.getPendingIntent());
        if (r.getAccessToken() == null) throw new IOException("Google didn't give Tally access to Drive");
        return r.getAccessToken();
    }

    // ---- the snapshot -------------------------------------------------------------------------------------------
    static File snapshotFile(Context c) { return new File(new File(c.getFilesDir(), "backup"), "tally-latest.json"); }

    static void saveSnapshot(Context c, String json) throws IOException {
        File f = snapshotFile(c);
        File dir = f.getParentFile();
        if (dir != null && !dir.exists() && !dir.mkdirs()) throw new IOException("Couldn't make the backup folder");
        File tmp = new File(dir, "tally-latest.json.tmp");
        try (OutputStream o = new FileOutputStream(tmp)) { o.write(json.getBytes(StandardCharsets.UTF_8)); }
        if (!tmp.renameTo(f)) throw new IOException("Couldn't save the snapshot");
        prefs(c).edit().putLong("snapshotAt", System.currentTimeMillis()).apply();
    }

    // ---- one backup ---------------------------------------------------------------------------------------------
    /** Upload the snapshot and trim old backups. Returns the new file. Records the result in prefs either way. */
    static JSONObject run(Context c, String token) throws Exception {
        SharedPreferences p = prefs(c);
        try {
            File f = snapshotFile(c);
            if (!f.exists()) throw new IOException("Nothing to back up yet. Open Tally once first.");
            byte[] data = readAll(new FileInputStream(f));
            String folder = folder(c, token);
            String name = PREFIX + new SimpleDateFormat("yyyy-MM-dd HH.mm", Locale.US).format(new Date()) + ".json";
            JSONObject file = upload(token, folder, name, data);
            trim(token, folder);
            p.edit().putLong("lastBackupAt", System.currentTimeMillis()).putString("lastName", name).remove("lastError").apply();
            return file;
        } catch (Exception e) {
            p.edit().putString("lastError", e instanceof NeedsSignIn ? "Sign in to Google again" : String.valueOf(e.getMessage()))
                .putLong("lastErrorAt", System.currentTimeMillis()).apply();
            throw e;
        }
    }

    /** The "Tally backups" folder: the one we made before, or a new one. */
    static String folder(Context c, String token) throws IOException {
        SharedPreferences p = prefs(c);
        String id = p.getString("folderId", null);
        if (id != null) {
            try {
                JSONObject f = new JSONObject(http("GET", API + "files/" + id + "?fields=id,trashed", token, null, null));
                if (!f.optBoolean("trashed")) return id;
            } catch (IOException | org.json.JSONException ignored) { /* deleted: find or make another */ }
        }
        String q = "name = '" + FOLDER + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false";
        try {
            JSONArray found = new JSONObject(http("GET", API + "files?fields=files(id)&q=" + enc(q), token, null, null)).getJSONArray("files");
            if (found.length() > 0) id = found.getJSONObject(0).getString("id");
            else {
                JSONObject body = new JSONObject().put("name", FOLDER).put("mimeType", "application/vnd.google-apps.folder");
                id = new JSONObject(http("POST", API + "files?fields=id", token, "application/json; charset=UTF-8", body.toString().getBytes(StandardCharsets.UTF_8))).getString("id");
            }
        } catch (org.json.JSONException e) { throw new IOException("Drive sent something unexpected", e); }
        p.edit().putString("folderId", id).apply();
        return id;
    }

    static JSONObject upload(String token, String folder, String name, byte[] data) throws Exception {
        String b = "tally" + System.currentTimeMillis();
        JSONObject meta = new JSONObject().put("name", name).put("mimeType", "application/json").put("parents", new JSONArray().put(folder));
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.write(("--" + b + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + meta + "\r\n--" + b + "\r\nContent-Type: application/json\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        body.write(data);
        body.write(("\r\n--" + b + "--").getBytes(StandardCharsets.UTF_8));
        return new JSONObject(http("POST", UPLOAD, token, "multipart/related; boundary=" + b, body.toByteArray()));
    }

    /** Backups in the folder, newest first. */
    static JSONArray list(Context c, String token) throws Exception {
        String folder = folder(c, token);
        String q = "'" + folder + "' in parents and trashed = false";
        String url = API + "files?pageSize=200&orderBy=createdTime%20desc&fields=files(id,name,createdTime,size)&q=" + enc(q);
        JSONArray all = new JSONObject(http("GET", url, token, null, null)).getJSONArray("files");
        JSONArray out = new JSONArray();
        for (int i = 0; i < all.length(); i++) if (all.getJSONObject(i).optString("name").startsWith(PREFIX)) out.put(all.getJSONObject(i));
        return out;
    }

    static void trim(String token, String folder) throws Exception {
        String q = "'" + folder + "' in parents and trashed = false";
        JSONArray files = new JSONObject(http("GET", API + "files?pageSize=200&orderBy=createdTime%20desc&fields=files(id,name)&q=" + enc(q), token, null, null)).getJSONArray("files");
        int kept = 0;
        for (int i = 0; i < files.length(); i++) {
            JSONObject f = files.getJSONObject(i);
            if (!f.optString("name").startsWith(PREFIX)) continue;   // only ever touch our own backups
            if (++kept > KEEP) http("DELETE", API + "files/" + f.getString("id"), token, null, null);
        }
    }

    static String download(String token, String id) throws IOException {
        return http("GET", API + "files/" + id + "?alt=media", token, null, null);
    }

    static String email(String token) throws Exception {
        return new JSONObject(http("GET", API + "about?fields=user(emailAddress)", token, null, null)).getJSONObject("user").getString("emailAddress");
    }

    /** Give up Tally's access (best effort). */
    static void revoke(String token) {
        try { http("POST", "https://oauth2.googleapis.com/revoke?token=" + enc(token), null, "application/x-www-form-urlencoded", new byte[0]); }
        catch (IOException ignored) { /* signing out still clears everything here */ }
    }

    // ---- the schedule ------------------------------------------------------------------------------------------
    /** Run BackupWorker every day at hour:minute (as close as Android allows; it waits for a network). Or stop it. */
    static void schedule(Context c) {
        SharedPreferences p = prefs(c);
        WorkManager wm = WorkManager.getInstance(c);
        if (!p.getBoolean("enabled", false) || p.getString("email", null) == null) { wm.cancelUniqueWork(WORK); return; }
        long delay = nextRun(p.getInt("hour", 2), p.getInt("minute", 0)) - System.currentTimeMillis();
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(BackupWorker.class, 24, TimeUnit.HOURS)
            .setInitialDelay(Math.max(0, delay), TimeUnit.MILLISECONDS)
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build();
        wm.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.CANCEL_AND_REENQUEUE, req);
    }

    /** Schedule it again if it should be on but Android has no job for it (dropped after an update, a force stop,
     *  or a battery saver). Returns true if it had to. Call off the main thread. */
    static boolean ensureScheduled(Context c) {
        SharedPreferences p = prefs(c);
        if (!p.getBoolean("enabled", false) || p.getString("email", null) == null) return false;
        try {
            for (WorkInfo w : WorkManager.getInstance(c).getWorkInfosForUniqueWork(WORK).get(5, TimeUnit.SECONDS)) {
                WorkInfo.State st = w.getState();
                if (st == WorkInfo.State.ENQUEUED || st == WorkInfo.State.RUNNING || st == WorkInfo.State.BLOCKED) return false;
            }
        } catch (Exception ignored) { /* can't tell: schedule it to be sure */ }
        schedule(c);
        return true;
    }

    /** Whether Android lets Tally run in the background without battery limits (Samsung's "Unrestricted"). */
    static boolean batteryOk(Context c) {
        android.os.PowerManager pm = (android.os.PowerManager) c.getSystemService(Context.POWER_SERVICE);
        return pm == null || pm.isIgnoringBatteryOptimizations(c.getPackageName());
    }

    static long nextRun(int hour, int minute) {
        Calendar n = Calendar.getInstance();
        n.set(Calendar.HOUR_OF_DAY, hour); n.set(Calendar.MINUTE, minute); n.set(Calendar.SECOND, 0); n.set(Calendar.MILLISECOND, 0);
        if (n.getTimeInMillis() <= System.currentTimeMillis()) n.add(Calendar.DAY_OF_MONTH, 1);
        return n.getTimeInMillis();
    }

    // ---- http --------------------------------------------------------------------------------------------------
    static String http(String method, String url, String token, String type, byte[] body) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setRequestMethod(method);
        h.setConnectTimeout(20000);
        h.setReadTimeout(60000);
        if (token != null) h.setRequestProperty("Authorization", "Bearer " + token);
        if (body != null) {
            h.setDoOutput(true);
            if (type != null) h.setRequestProperty("Content-Type", type);
            h.setFixedLengthStreamingMode(body.length);
            try (OutputStream o = h.getOutputStream()) { o.write(body); }
        }
        int code = h.getResponseCode();
        InputStream in = code >= 400 ? h.getErrorStream() : h.getInputStream();
        String text = in == null ? "" : new String(readAll(in), StandardCharsets.UTF_8);
        h.disconnect();
        if (code >= 400) throw new IOException(code == 401 || code == 403 ? "Google Drive refused (" + code + "). Try signing in again." : "Google Drive error " + code);
        return text;
    }

    static byte[] readAll(InputStream in) throws IOException {
        try (InputStream i = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = i.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }

    static String enc(String s) {
        try { return URLEncoder.encode(s, "UTF-8").replace("+", "%20"); } catch (java.io.UnsupportedEncodingException e) { return s; }
    }
}
