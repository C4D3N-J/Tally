package app.tally.budget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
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
 * It wears the app's theme: the app sends the theme's colours, and the card is painted here as a bitmap (the theme's
 * background, see-through, with a faint wash of its two accent colours, like the app's sky). Until the app has sent
 * them, it follows the phone's light / dark mode.
 * Three sizes, each its own widget in the picker: this one (4 x 2, resizable), BalanceStripWidget (2 x 1: the balance
 * and a +) and QuickAddWidget (1 x 1: just the +). Each layout has only some of the views, and RemoteViews fails the
 * whole widget if it's asked to change one that isn't there, so fill() only touches the ones its size has.
 */
public class BalanceWidget extends AppWidgetProvider {
    static final int FULL = 0, STRIP = 1, ADD = 2;
    private static final int[] LAYOUTS = { R.layout.widget_balance, R.layout.widget_strip, R.layout.widget_quick };
    /** Which size this provider draws. */
    int kind() { return FULL; }

    static final String PREFS = "tally_widget";
    private static final int[] ROWS = { R.id.row0, R.id.row1, R.id.row2, R.id.row3, R.id.row4, R.id.row5 };
    private static final int[] NAMES = { R.id.row0_name, R.id.row1_name, R.id.row2_name, R.id.row3_name, R.id.row4_name, R.id.row5_name };
    private static final int[] WHENS = { R.id.row0_when, R.id.row1_when, R.id.row2_when, R.id.row3_when, R.id.row4_when, R.id.row5_when };
    private static final int[] AMTS = { R.id.row0_amt, R.id.row1_amt, R.id.row2_amt, R.id.row3_amt, R.id.row4_amt, R.id.row5_amt };

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) draw(c, m, id, kind());
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle options) {
        draw(c, m, id, kind());   // resized: more or fewer rows
    }

    /** Redraw every Tally widget on the home screen (after the app sends new numbers). */
    static void refreshAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        Class<?>[] all = { BalanceWidget.class, BalanceStripWidget.class, QuickAddWidget.class };
        int[] kinds = { FULL, STRIP, ADD };
        for (int k = 0; k < all.length; k++)
            for (int id : m.getAppWidgetIds(new ComponentName(c, all[k]))) draw(c, m, id, kinds[k]);
    }

    private static void draw(Context c, AppWidgetManager m, int id, int kind) {
        RemoteViews v = new RemoteViews(c.getPackageName(), LAYOUTS[kind]);
        // tap: open Tally
        Intent open = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        v.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        if (kind != ADD) {
            // tap the balance: Home (src/main.js openLink handles app.tally.budget://home)
            Intent home = new Intent(Intent.ACTION_VIEW, Uri.parse("app.tally.budget://home"), c, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            v.setOnClickPendingIntent(R.id.widget_head, PendingIntent.getActivity(c, 1, home, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        // the +: Tally's add window (app.tally.budget://add)
        Intent add = new Intent(Intent.ACTION_VIEW, Uri.parse("app.tally.budget://add"), c, MainActivity.class)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        v.setOnClickPendingIntent(R.id.widget_add, PendingIntent.getActivity(c, 2, add, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        if (kind == FULL) {
            // the bag: Tally's "Test a purchase" window (app.tally.budget://test)
            Intent test = new Intent(Intent.ACTION_VIEW, Uri.parse("app.tally.budget://test"), c, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            v.setOnClickPendingIntent(R.id.widget_test, PendingIntent.getActivity(c, 3, test, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        Bundle o = m.getAppWidgetOptions(id);
        try { fill(c, v, kind, kind == FULL ? rowsFor(o) : 0, o); } catch (Exception e) { /* keeps "Open Tally" */ }
        m.updateAppWidget(id, v);
    }

    /** How many payments fit: the widget's height less the balance block, about 24dp a row. */
    private static int rowsFor(Bundle o) {
        int h = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        if (h <= 0) return 3;
        return Math.max(1, Math.min(ROWS.length, (h - 104) / 24));
    }

    private static void fill(Context c, RemoteViews v, int kind, int rows, Bundle o) throws Exception {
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
        Theme t = new Theme(c, d.optJSONObject("theme"));
        t.paint(c, v, o, kind);
        if (kind == ADD) return;

        if (d.optBoolean("hidden", false)) {
            v.setTextViewText(R.id.balance, "Locked");
            v.setTextColor(R.id.balance, t.ink);
            if (kind == STRIP) return;
            v.setTextViewText(R.id.summary, "Open Tally to see your balance");
            for (int r : ROWS) v.setViewVisibility(r, View.GONE);
            return;
        }
        v.setTextViewText(R.id.balance, f.money(balance, false));
        v.setTextColor(R.id.balance, balance < 0 ? t.neg : t.ink);
        if (kind == STRIP) return;
        v.setTextViewText(R.id.summary, in == 0 && out == 0 ? "Nothing coming up in the next 30 days"
            : "Next 30 days: " + f.money(in, true) + " in · " + f.money(-out, true) + " out");
        for (int i = 0; i < ROWS.length; i++) {
            if (i >= rows || i >= next.size()) { v.setViewVisibility(ROWS[i], View.GONE); continue; }
            JSONObject it = next.get(i);
            long amt = it.optLong("a", 0);
            boolean save = it.optBoolean("s", false);
            v.setViewVisibility(ROWS[i], View.VISIBLE);
            // tap a row: open that payment in Tally (src/main.js handles app.tally.budget://item/<id>)
            String itemId = it.optString("i", "");
            if (!itemId.isEmpty()) {
                Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("app.tally.budget://item/" + Uri.encode(itemId)), c, MainActivity.class)
                    .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                v.setOnClickPendingIntent(ROWS[i], PendingIntent.getActivity(c, 100 + i, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            }
            v.setTextViewText(NAMES[i], it.optString("n", ""));
            v.setTextViewText(WHENS[i], when(it.optString("d"), today));
            v.setTextViewText(AMTS[i], save ? "🐷 " + f.money(it.optLong("v", 0), false) : f.money(amt, true));
            v.setTextColor(NAMES[i], t.ink);
            v.setTextColor(WHENS[i], t.ink3);
            v.setTextColor(AMTS[i], save ? t.save : amt > 0 ? t.pos : t.ink);
        }
    }

    /** The app theme's colours (or the phone's light / dark ones until the app sends them), and the card in them. */
    private static final class Theme {
        final int ink, ink3, accent, pos, neg, save, bg, c1, c2; final boolean sent, light;
        Theme(Context c, JSONObject t) {
            sent = t != null;
            ink = col(c, t, "ink", R.color.widget_ink);
            ink3 = col(c, t, "ink3", R.color.widget_ink_3);
            accent = col(c, t, "accent", R.color.widget_accent);
            pos = col(c, t, "pos", R.color.widget_pos);
            neg = col(c, t, "neg", R.color.widget_neg);
            save = col(c, t, "save", R.color.widget_save);
            bg = col(c, t, "bg", R.color.widget_bg);
            c1 = col(c, t, "c1", R.color.widget_accent);
            c2 = col(c, t, "c2", R.color.widget_accent);
            light = t != null && t.optBoolean("light", false);
        }
        private static int col(Context c, JSONObject t, String k, int fallback) {
            try { if (t != null && t.has(k)) return Color.parseColor(t.getString(k)); } catch (Exception e) { /* fall back */ }
            return ContextCompat.getColor(c, fallback);
        }
        void paint(Context c, RemoteViews v, Bundle o, int kind) {
            float dp = c.getResources().getDisplayMetrics().density;
            if (kind == ADD) {   // just the +, a little bigger
                if (sent) v.setImageViewBitmap(R.id.widget_add, addButton(Math.min(dp, 2f) * 52 / 36));
                return;
            }
            v.setTextColor(R.id.label_balance, ink3);
            if (kind == FULL) {
                v.setTextColor(R.id.label_brand, accent);
                v.setTextColor(R.id.summary, ink3);
            }
            if (!sent) return;   // keeps the plain card from the layout
            int wDp = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
            int hDp = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
            if (wDp <= 0) wDp = 320;
            if (hDp <= 0) hDp = kind == STRIP ? 60 : 180;
            // drawn at up to 2x: sharp enough for the corners, small enough to send to the home screen
            float s = Math.min(dp, 2f);
            int w = Math.round(wDp * s), h = Math.round(hDp * s);
            Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            Canvas cv = new Canvas(b);
            RectF r = new RectF(0, 0, w, h);
            float rad = (kind == STRIP ? 22 : 26) * s;
            Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
            p.setColor(withAlpha(bg, light ? 0xE6 : 0xD0));
            cv.drawRoundRect(r, rad, rad, p);
            p.setShader(new LinearGradient(0, 0, w, h, withAlpha(c1, light ? 0x22 : 0x38), withAlpha(c2, light ? 0x16 : 0x26), Shader.TileMode.CLAMP));
            cv.drawRoundRect(r, rad, rad, p);
            p.setShader(null);
            p.setStyle(Paint.Style.STROKE);
            p.setStrokeWidth(Math.max(1f, s));
            p.setColor(withAlpha(ink, 0x1A));   // a fine rim, like the app's cards
            float in = p.getStrokeWidth() / 2;
            cv.drawRoundRect(new RectF(in, in, w - in, h - in), rad, rad, p);
            v.setImageViewBitmap(R.id.widget_bg, b);
            v.setImageViewBitmap(R.id.widget_add, addButton(s));
            if (kind == FULL) v.setImageViewBitmap(R.id.widget_test, testButton(s));
        }
        /** "Test a purchase": a shopping bag on a soft circle in the theme's colours, quieter than the +. 36dp. */
        private Bitmap testButton(float s) {
            int n = Math.round(36 * s);
            Bitmap b = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888);
            Canvas cv = new Canvas(b);
            Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
            p.setShader(new LinearGradient(0, 0, n, n, withAlpha(c1, 0x55), withAlpha(c2, 0x55), Shader.TileMode.CLAMP));
            cv.drawCircle(n / 2f, n / 2f, n / 2f, p);
            p.setShader(null);
            p.setColor(light ? ink : Color.WHITE);
            p.setStyle(Paint.Style.STROKE);
            p.setStrokeWidth(2.2f * s);
            p.setStrokeJoin(Paint.Join.ROUND);
            p.setStrokeCap(Paint.Cap.ROUND);
            android.graphics.Path bag = new android.graphics.Path();
            bag.moveTo(11.5f * s, 14.5f * s); bag.lineTo(24.5f * s, 14.5f * s); bag.lineTo(23.5f * s, 25.5f * s); bag.lineTo(12.5f * s, 25.5f * s); bag.close();
            cv.drawPath(bag, p);
            cv.drawArc(new RectF(15f * s, 10f * s, 21f * s, 16f * s), 180, 180, false, p);
            cv.drawLine(15f * s, 13f * s, 15f * s, 14.5f * s, p);
            cv.drawLine(21f * s, 13f * s, 21f * s, 14.5f * s, p);
            return b;
        }
        /** The +, in the theme's two colours like the app's own + button. 36dp, drawn at up to 2x. */
        private Bitmap addButton(float s) {
            int n = Math.round(36 * s);
            Bitmap b = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888);
            Canvas cv = new Canvas(b);
            Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
            p.setShader(new LinearGradient(0, 0, n, n, c1 | 0xFF000000, c2 | 0xFF000000, Shader.TileMode.CLAMP));
            cv.drawCircle(n / 2f, n / 2f, n / 2f, p);
            p.setShader(null);
            p.setColor(Color.WHITE);
            p.setStrokeWidth(2.6f * s);
            p.setStrokeCap(Paint.Cap.ROUND);
            float a = 11.5f * s, z = n - a, m = n / 2f;
            cv.drawLine(m, a, m, z, p);
            cv.drawLine(a, m, z, m, p);
            return b;
        }
        private static int withAlpha(int c, int a) { return (c & 0x00FFFFFF) | (a << 24); }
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
