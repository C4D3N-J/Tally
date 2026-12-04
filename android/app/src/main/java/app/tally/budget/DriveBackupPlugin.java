package app.tally.budget;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The web app's side of Google Drive backups (see DriveBackup). From JS: signIn, signOut, status, setSchedule,
 * backupNow, listBackups, download, saveSnapshot.
 */
@CapacitorPlugin(name = "DriveBackup")
public class DriveBackupPlugin extends Plugin {
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private ActivityResultLauncher<IntentSenderRequest> consent;
    /** The call waiting on Google's account / consent screen, and what to do once it says yes. */
    private PluginCall waiting;
    private Runnable afterConsent;

    @Override
    public void load() {
        // registered while the activity is being created, as Android requires
        consent = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), (res) -> {
            PluginCall call = waiting;
            Runnable next = afterConsent;
            waiting = null; afterConsent = null;
            if (call == null) return;
            if (res.getResultCode() != Activity.RESULT_OK || res.getData() == null) { call.reject("Cancelled", "cancelled"); return; }
            try {
                AuthorizationResult r = Identity.getAuthorizationClient(getContext()).getAuthorizationResultFromIntent(res.getData());
                if (r.getAccessToken() == null) { call.reject("Google didn't give Tally access to Drive"); return; }
                io.execute(next != null ? next : () -> call.resolve());
            } catch (Exception e) { call.reject(msg(e)); }
        });
    }

    private Context ctx() { return getContext().getApplicationContext(); }
    private SharedPreferences prefs() { return DriveBackup.prefs(ctx()); }

    /** Run `work` with a token; if Google needs the user first, show its screen, then run `work`. */
    private void withToken(PluginCall call, boolean allowUi, TokenWork work) {
        io.execute(() -> {
            try { work.run(DriveBackup.token(ctx())); }
            catch (DriveBackup.NeedsSignIn n) {
                if (!allowUi) { call.reject("Sign in to Google again", "signin"); return; }
                getActivity().runOnUiThread(() -> {
                    waiting = call;
                    afterConsent = () -> { try { work.run(DriveBackup.token(ctx())); } catch (Exception e) { call.reject(msg(e)); } };
                    consent.launch(new IntentSenderRequest.Builder(n.intent.getIntentSender()).build());
                });
            } catch (Exception e) { call.reject(msg(e)); }
        });
    }
    interface TokenWork { void run(String token) throws Exception; }

    @PluginMethod
    public void signIn(PluginCall call) {
        prefs().edit().remove("email").apply();   // let Google show the account chooser
        withToken(call, true, (token) -> {
            String email = DriveBackup.email(token);
            SharedPreferences.Editor e = prefs().edit().putString("email", email).remove("lastError");
            if (!prefs().contains("enabled")) e.putBoolean("enabled", true).putInt("hour", 2).putInt("minute", 0);
            e.apply();
            DriveBackup.schedule(ctx());
            call.resolve(status());
        });
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        io.execute(() -> {
            try { DriveBackup.revoke(DriveBackup.token(ctx())); } catch (Exception ignored) { /* not signed in any more anyway */ }
            prefs().edit().remove("email").remove("folderId").remove("lastError").apply();
            DriveBackup.schedule(ctx());   // cancels it
            call.resolve(status());
        });
    }

    @PluginMethod
    public void status(PluginCall call) { call.resolve(status()); }

    private JSObject status() {
        SharedPreferences p = prefs();
        JSObject o = new JSObject();
        o.put("available", true);
        o.put("email", p.getString("email", null));
        o.put("enabled", p.getBoolean("enabled", false));
        o.put("hour", p.getInt("hour", 2));
        o.put("minute", p.getInt("minute", 0));
        o.put("lastBackupAt", p.getLong("lastBackupAt", 0));
        o.put("lastName", p.getString("lastName", null));
        o.put("lastError", p.getString("lastError", null));
        o.put("lastErrorAt", p.getLong("lastErrorAt", 0));
        o.put("snapshotAt", p.getLong("snapshotAt", 0));
        o.put("batteryOk", DriveBackup.batteryOk(ctx()));
        o.put("nextRunAt", p.getBoolean("enabled", false) && p.getString("email", null) != null ? DriveBackup.nextRun(p.getInt("hour", 2), p.getInt("minute", 0)) : 0);
        return o;
    }

    @PluginMethod
    public void setSchedule(PluginCall call) {
        SharedPreferences.Editor e = prefs().edit();
        if (call.getData().has("enabled")) e.putBoolean("enabled", Boolean.TRUE.equals(call.getBoolean("enabled")));
        if (call.getData().has("hour")) e.putInt("hour", Math.max(0, Math.min(23, call.getInt("hour", 2))));
        if (call.getData().has("minute")) e.putInt("minute", Math.max(0, Math.min(59, call.getInt("minute", 0))));
        e.apply();
        DriveBackup.schedule(ctx());
        call.resolve(status());
    }

    /** On app open: put the daily job back if Android dropped it. Resolves with status (plus `rescheduled`). */
    @PluginMethod
    public void ensure(PluginCall call) {
        io.execute(() -> {
            boolean again = DriveBackup.ensureScheduled(ctx());
            JSObject o = status();
            o.put("rescheduled", again);
            call.resolve(o);
        });
    }

    /** Ask Android to let Tally run in the background without battery limits, so the daily backup isn't held back. */
    @PluginMethod
    public void allowBackground(PluginCall call) {
        try {
            android.content.Intent i;
            if (!DriveBackup.batteryOk(ctx())) {
                i = new android.content.Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    android.net.Uri.parse("package:" + ctx().getPackageName()));
            } else {
                i = new android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    android.net.Uri.parse("package:" + ctx().getPackageName()));
            }
            getActivity().startActivity(i);
            call.resolve(status());
        } catch (Exception e) {
            try {
                getActivity().startActivity(new android.content.Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
                call.resolve(status());
            } catch (Exception e2) { call.reject(msg(e2)); }
        }
    }

    @PluginMethod
    public void backupNow(PluginCall call) {
        // quiet: the catch-up when the app opens. Never shows Google's screens; fails with code "signin" instead.
        withToken(call, !Boolean.TRUE.equals(call.getBoolean("quiet", false)), (token) -> {
            JSONObject f = DriveBackup.run(ctx(), token);
            JSObject o = status();
            o.put("file", JSObject.fromJSONObject(f));
            call.resolve(o);
        });
    }

    @PluginMethod
    public void listBackups(PluginCall call) {
        withToken(call, true, (token) -> {
            JSONArray files = DriveBackup.list(ctx(), token);
            JSArray arr = new JSArray();
            for (int i = 0; i < files.length(); i++) arr.put(files.getJSONObject(i));
            JSObject o = new JSObject();
            o.put("files", arr);
            call.resolve(o);
        });
    }

    @PluginMethod
    public void download(PluginCall call) {
        String id = call.getString("id");
        if (id == null) { call.reject("No file"); return; }
        withToken(call, true, (token) -> {
            JSObject o = new JSObject();
            o.put("json", DriveBackup.download(token, id));
            call.resolve(o);
        });
    }

    @PluginMethod
    public void saveSnapshot(PluginCall call) {
        String json = call.getString("json");
        if (json == null) { call.reject("Nothing to save"); return; }
        io.execute(() -> {
            try { DriveBackup.saveSnapshot(ctx(), json); call.resolve(); } catch (Exception e) { call.reject(msg(e)); }
        });
    }

    private static String msg(Exception e) {
        Throwable t = e;
        if (t instanceof java.util.concurrent.ExecutionException && t.getCause() != null) t = t.getCause();
        if (t instanceof com.google.android.gms.common.api.ApiException) {
            int code = ((com.google.android.gms.common.api.ApiException) t).getStatusCode();
            if (code == 10) return "Google sign-in isn't set up for this build yet (developer error 10). Check the SHA-1 in Google Cloud.";
            return "Google sign-in failed (" + code + ")";
        }
        return t.getMessage() != null ? t.getMessage() : t.toString();
    }
}
