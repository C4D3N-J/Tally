package app.tally.budget;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * The app's side of bank alerts (BankAlertListener, src/bank.js): which apps to listen to, whether Android has given
 * Tally notification access, and the alerts kept for you to add or dismiss.
 */
@CapacitorPlugin(name = "BankAlerts")
public class BankAlertsPlugin extends Plugin {
    private SharedPreferences prefs() { return getContext().getSharedPreferences(BankAlertListener.PREFS, Context.MODE_PRIVATE); }

    /** { access, apps: [package], nudge } */
    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("access", NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName()));
        r.put("apps", new JSArray(prefs().getStringSet("apps", new HashSet<>())));
        r.put("nudge", prefs().getBoolean("nudge", true));
        call.resolve(r);
    }

    /** The apps on the phone you can open (to pick your bank's): [{ id, name }]. */
    @PluginMethod
    public void apps(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        Intent main = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> found = pm.queryIntentActivities(main, 0);
        Set<String> done = new HashSet<>();
        JSArray out = new JSArray();
        for (ResolveInfo ri : found) {
            String pkg = ri.activityInfo.packageName;
            if (pkg.equals(getContext().getPackageName()) || !done.add(pkg)) continue;
            JSObject a = new JSObject();
            a.put("id", pkg);
            a.put("name", ri.loadLabel(pm).toString());
            out.put(a);
        }
        JSObject r = new JSObject();
        r.put("apps", out);
        call.resolve(r);
    }

    /** setApps({ apps: [package] }): listen to these only. An empty list stops it, and forgets any alerts kept. */
    @PluginMethod
    public void setApps(PluginCall call) {
        Set<String> set = new HashSet<>();
        try { JSArray a = call.getArray("apps"); for (int i = 0; a != null && i < a.length(); i++) set.add(a.getString(i)); } catch (Exception e) { /* none */ }
        SharedPreferences.Editor ed = prefs().edit().putStringSet("apps", set);
        if (set.isEmpty()) ed.putString("queue", "[]");
        ed.apply();
        call.resolve();
    }

    @PluginMethod
    public void setNudge(PluginCall call) {
        prefs().edit().putBoolean("nudge", Boolean.TRUE.equals(call.getBoolean("on", true))).apply();
        call.resolve();
    }

    /** { alerts: [{ id, app, appName, title, text, at }] } still waiting to be added or dismissed, oldest first. */
    @PluginMethod
    public void list(PluginCall call) {
        JSObject r = new JSObject();
        try { r.put("alerts", new JSArray(prefs().getString("queue", "[]"))); } catch (Exception e) { r.put("alerts", new JSArray()); }
        call.resolve(r);
    }

    /** remove({ ids }): added or dismissed, so forget them (and clear their "Add to Tally?" notifications). */
    @PluginMethod
    public void remove(PluginCall call) {
        try {
            Set<String> ids = new HashSet<>();
            JSArray a = call.getArray("ids");
            for (int i = 0; a != null && i < a.length(); i++) ids.add(a.getString(i));
            JSONArray q = new JSONArray(prefs().getString("queue", "[]")), out = new JSONArray();
            for (int i = 0; i < q.length(); i++) {
                JSONObject x = q.getJSONObject(i);
                if (ids.contains(x.optString("id"))) NotificationManagerCompat.from(getContext()).cancel("bank", x.optString("id").hashCode());
                else out.put(x);
            }
            prefs().edit().putString("queue", out.toString()).apply();
            call.resolve();
        } catch (Exception e) { call.reject("Couldn't update the list"); }
    }

    /** Android's Notification access screen: straight to Tally's switch where the phone allows it. */
    @PluginMethod
    public void openAccess(PluginCall call) {
        Intent i;
        if (Build.VERSION.SDK_INT >= 30) {
            i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new android.content.ComponentName(getContext(), BankAlertListener.class).flattenToString());
        } else i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        try { getActivity().startActivity(i); }
        catch (Exception e) { getActivity().startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); }
        call.resolve();
    }

    /** Tally's App info page (where Android hides "Allow restricted settings" for apps not from the Play Store). */
    @PluginMethod
    public void openAppInfo(PluginCall call) {
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null)));
        call.resolve();
    }
}
