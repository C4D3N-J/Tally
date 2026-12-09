package app.tally.budget;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import android.content.pm.PackageManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

/**
 * Bank alerts. Android only runs this once you've switched on Tally under Settings > Notification access, and it
 * only ever looks at notifications from the apps you picked in Tally (Settings > Bank alerts): anything else is
 * dropped on the spot, before its text is even read, and nothing about it is kept.
 *
 * From a picked app it keeps the alert's text (the last 50, on this phone only, in Tally's own storage) for Tally to
 * offer as a transaction you can add, edit or dismiss (src/bank.js). It never acts on the alert, never adds anything
 * by itself, and has no way to reach your bank or the bank's app. With "Nudge me" on, it also shows a notification
 * of its own ("Add to Tally?") that opens the alert in Tally.
 */
public class BankAlertListener extends NotificationListenerService {
    static final String PREFS = "tally_bank";
    static final String CHANNEL = "bank";
    private static final int MAX = 50;

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            SharedPreferences p = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            Set<String> apps = p.getStringSet("apps", new HashSet<>());
            if (sbn == null || !apps.contains(sbn.getPackageName())) return;   // not an app you picked: ignored, nothing read
            Notification n = sbn.getNotification();
            if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0 || sbn.isOngoing()) return;
            Bundle x = n.extras;
            String title = str(x.getCharSequence(Notification.EXTRA_TITLE));
            String text = str(x.getCharSequence(Notification.EXTRA_BIG_TEXT));
            if (text.isEmpty()) text = str(x.getCharSequence(Notification.EXTRA_TEXT));
            if (text.isEmpty() || !text.matches("(?s).*\\d.*")) return;   // no number in it: not a transaction alert
            String hash = Integer.toHexString((sbn.getPackageName() + "|" + text).hashCode());
            // the same alert again (updated, re-posted, or already handled): once is enough
            Set<String> seen = new HashSet<>(p.getStringSet("seen", new HashSet<>()));
            if (seen.contains(hash)) return;
            seen.add(hash);
            if (seen.size() > 300) seen.clear();
            JSONArray q = new JSONArray(p.getString("queue", "[]"));
            JSONObject a = new JSONObject();
            String id = Long.toString(System.currentTimeMillis(), 36);
            a.put("id", id);
            a.put("app", sbn.getPackageName());
            a.put("appName", label(sbn.getPackageName()));
            a.put("title", title);
            a.put("text", text);
            a.put("at", sbn.getPostTime());
            JSONArray out = new JSONArray();
            for (int i = Math.max(0, q.length() - (MAX - 1)); i < q.length(); i++) out.put(q.get(i));
            out.put(a);
            p.edit().putString("queue", out.toString()).putStringSet("seen", seen).apply();
            if (p.getBoolean("nudge", true)) nudge(this, id, text);
        } catch (Exception e) {
            // never let an odd notification take anything down
        }
    }

    private String label(String pkg) {
        try { return getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(pkg, 0)).toString(); }
        catch (Exception e) { return pkg; }
    }

    private static String str(CharSequence s) { return s == null ? "" : s.toString().trim(); }

    /** "Add to Tally?" with the alert's text; tapping it opens the alert in Tally (src/main.js openLink). */
    static void nudge(Context c, String id, String text) {
        NotificationManagerCompat nm = NotificationManagerCompat.from(c);
        if (!nm.areNotificationsEnabled()) return;
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(c, android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Bank alerts", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("Offers to add what your bank's app told you about");
            c.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("app.tally.budget://bank/" + id), c, MainActivity.class)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 7000 + (id.hashCode() & 0xfff), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_tally)
            .setColor(0xFF3B6FF0)
            .setContentTitle("Add to Tally?")
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build();
        try { nm.notify("bank", id.hashCode(), n); } catch (SecurityException e) { /* notifications not allowed */ }
    }
}
