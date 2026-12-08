package app.tally.budget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * The home-screen widget: your balance, what's coming in and going out over the next 30 days, and the next few
 * payments. The app sends it the numbers (WidgetPlugin.update, from src/widget.js): the balance as of a day, and the
 * payments after that day. Each time it's drawn it counts any that have come due since into the balance itself, so it
 * stays right on the days you don't open Tally. Android redraws it every 30 minutes.
 */
public class BalanceWidget extends AppWidgetProvider {
    static final String PREFS = "tally_widget";
    private static final int[] ROWS = { R.id.row0, R.id.row1, R.id.row2, R.id.row3, R.id.row4, R.id.row5 };
    private static final int[] NAMES = { R.id.row0_name, R.id.row1_name, R.id.row2_name, R.id.row3_name, R.id.row4_name, R.id.row5_name };
    private static final int[] WHENS = { R.id.row0_when, R.id.row1_when, R.id.row2_when, R.id.row3_when, R.id.row4_when, R.id.row5_when };
    private static final int[] AMTS = { R.id.row0_amt, R.id.row1_amt, R.id.row2_amt, R.id.row3_amt, R.id.row4_amt, R.id.row5_amt };

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) draw(c, m, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle options) {
        draw(c, m, id);   // resized: more or fewer rows
    }

    /** Redraw every Tally widget on the home screen (after the app sends new numbers). */
    static void refreshAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, BalanceWidget.class))) draw(c, m, id);
    }

    private static void draw(Context c, AppWidgetManager m, int id) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_balance);
        // tap: open Tally
        Intent open = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        v.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        try { fill(c, v, rowsFor(m.getAppWidgetOptions(id))); } catch (Exception e) { /* keeps "Open Tally" */ }
        m.updateAppWidget(id, v);
    }

    /** How many payments fit: the widget's height less the balance block, about 24dp a row. */
    private static int rowsFor(Bundle o) {
        int h = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        if (h <= 0) return 3;
        return Math.max(1, Math.min(ROWS.length, (h - 104) / 24));
    }

    private static void fill(Context c, RemoteViews v, int rows) throws Exception {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = p.getString("data", null);
        if (raw == null) return;
        JSONObject d = new JSONObject(raw);
        String today = iso(new Date());
        String asOf = d.optString("asOf", today);
        long balance = d.optLong("balance", 0);
        JSONArray items = d.optJSONArray("items");
        String in30 = iso(addDays(new Date(), 30));
        long in = 0, out = 0;
        List<JSONObject> next = new ArrayList<>();
        for (int i = 0; items != null && i < items.length(); i++) {
            JSONObject it = items.getJSONObject(i);
            String date = it.optString("d");
            long amt = it.optLong("a", 0);
            if (date.compareTo(asOf) > 0 && date.compareTo(today) <= 0) balance += amt;   // come due since: it's in the balance now
            if (date.compareTo(today) <= 0) continue;
            next.add(it);
            if (date.compareTo(in30) <= 0) { if (amt > 0) in += amt; else out -= amt; }
        }
        Fmt f = new Fmt(d);

        if (d.optBoolean("hidden", false)) {
            v.setTextViewText(R.id.balance, "Locked");
            v.setTextColor(R.id.balance, ContextCompat.getColor(c, R.color.widget_ink));
            v.setTextViewText(R.id.summary, "Open Tally to see your balance");
            for (int r : ROWS) v.setViewVisibility(r, View.GONE);
            return;
        }
        v.setTextViewText(R.id.balance, f.money(balance, false));
        v.setTextColor(R.id.balance, ContextCompat.getColor(c, balance < 0 ? R.color.widget_neg : R.color.widget_ink));
        v.setTextViewText(R.id.summary, in == 0 && out == 0 ? "Nothing coming up in the next 30 days"
            : "Next 30 days: " + f.money(in, true) + " in · " + f.money(-out, true) + " out");
        for (int i = 0; i < ROWS.length; i++) {
            if (i >= rows || i >= next.size()) { v.setViewVisibility(ROWS[i], View.GONE); continue; }
            JSONObject it = next.get(i);
            long amt = it.optLong("a", 0);
            boolean save = it.optBoolean("s", false);
            v.setViewVisibility(ROWS[i], View.VISIBLE);
            v.setTextViewText(NAMES[i], it.optString("n", ""));
            v.setTextViewText(WHENS[i], when(it.optString("d"), today));
            v.setTextViewText(AMTS[i], save ? "🐷 " + f.money(it.optLong("v", 0), false) : f.money(amt, true));
            v.setTextColor(AMTS[i], ContextCompat.getColor(c, save ? R.color.widget_save : amt > 0 ? R.color.widget_pos : R.color.widget_ink));
        }
    }

    /** "Tomorrow", or "Thu 25 Dec" */
    private static String when(String date, String today) {
        try {
            SimpleDateFormat in = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            Date d = in.parse(date);
            if (date.equals(iso(addDays(in.parse(today), 1)))) return "Tomorrow";
            return new SimpleDateFormat("EEE d MMM", Locale.getDefault()).format(d);
        } catch (Exception e) { return date; }
    }

    private static String iso(Date d) { return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(d); }
    private static Date addDays(Date d, int n) { Calendar c = Calendar.getInstance(); c.setTime(d); c.add(Calendar.DATE, n); return c.getTime(); }

    /** Whole amounts the way the app writes them: its currency symbol, where it goes, and its thousands separator. */
    private static final class Fmt {
        final String sym, group, gap; final boolean after;
        Fmt(JSONObject d) {
            sym = d.optString("sym", "");
            group = d.optString("group", " ");
            gap = d.optString("gap", "");
            after = d.optBoolean("symAfter", false);
        }
        String money(long cents, boolean sign) {
            long whole = Math.round(Math.abs(cents) / 100.0);
            String digits = Long.toString(whole);
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < digits.length(); i++) {
                if (i > 0 && (digits.length() - i) % 3 == 0) b.append(group);
                b.append(digits.charAt(i));
            }
            String n = after ? b + gap + sym : sym + gap + b;
            String pre = cents < 0 ? "−" : sign && cents > 0 ? "+" : "";
            return pre + n;
        }
    }
}
