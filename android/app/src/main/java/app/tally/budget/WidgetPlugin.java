package app.tally.budget;

import android.content.Context;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The app's side of the home-screen widget (see BalanceWidget, src/widget.js). From JS: update({ json }). */
@CapacitorPlugin(name = "Widget")
public class WidgetPlugin extends Plugin {
    @PluginMethod
    public void update(PluginCall call) {
        String json = call.getString("json");
        if (json == null) { call.reject("No data"); return; }
        Context c = getContext().getApplicationContext();
        c.getSharedPreferences(BalanceWidget.PREFS, Context.MODE_PRIVATE).edit().putString("data", json).apply();
        BalanceWidget.refreshAll(c);
        call.resolve();
    }
}
