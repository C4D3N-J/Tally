// For the probe only: pretend to be the Android app, enough to show the fingerprint lock screen (plugin calls are
// answered here; window.__fire("pause") stands in for Tally going to the background).
(() => {
  const methods = ["addListener", "removeListener", "removeAllListeners", "status", "authenticate", "saveSnapshot", "ensure", "signIn", "signOut", "setSchedule", "backupNow", "listBackups", "download", "allowBackground",
    "setStyle", "show", "hide", "getInfo", "getState", "impact", "vibrate", "notification", "selectionStart", "selectionChanged", "selectionEnd", "exitApp", "getLaunchUrl", "writeFile", "share", "setOverlaysWebView", "setBackgroundColor", "checkPermissions", "requestPermissions", "getPending", "cancel", "schedule", "createChannel", "apps", "setApps", "setNudge", "list", "remove", "openAccess", "openAppInfo"]
    .map((name) => ({ name, rtype: name === "addListener" ? "callback" : "promise" }));
  const names = ["App", "Biometric", "DriveBackup", "SystemBars", "Haptics", "Filesystem", "Share", "SplashScreen", "StatusBar", "Keyboard", "Browser", "LocalNotifications", "BankAlerts"];
  window.__calls = []; window.__listeners = {}; window.__bio = "ok";
  window.androidBridge = { postMessage() {} };
  window.Capacitor = {
    PluginHeaders: names.map((name) => ({ name, methods })),
    nativeCallback(plugin, method, opts, cb) { if (method === "addListener") (window.__listeners[opts.eventName] ||= []).push(cb); return "cb" + Math.random(); },
    nativePromise(plugin, method, opts) {
      window.__calls.push(plugin + "." + method);
      if (plugin === "Biometric" && method === "status") return Promise.resolve({ available: true, fingerprint: true, reason: "" });
      if (plugin === "Biometric" && method === "authenticate") return new Promise((res, rej) => setTimeout(() => {
        window.__calls.push("bio:" + window.__bio);
        if (window.__bio === "ok") res({ ok: true }); else rej(Object.assign(new Error("Cancelled"), { code: window.__bio }));
      }, 400));
      if (plugin === "DriveBackup" && method === "status") return Promise.resolve({ available: true, signedIn: false });
      if (plugin === "BankAlerts") {
        const b = (window.__bank ||= { apps: [], access: false, nudge: true, alerts: [] });
        if (method === "status") return Promise.resolve({ access: b.access, apps: b.apps, nudge: b.nudge });
        if (method === "apps") return Promise.resolve({ apps: [{ id: "za.co.fnb.connect.itt", name: "FNB" }, { id: "com.whatsapp", name: "WhatsApp" }, { id: "capitec.acuity.mobile.prod", name: "Capitec" }] });
        if (method === "setApps") { b.apps = opts.apps; if (!b.apps.length) b.alerts = []; }
        if (method === "setNudge") b.nudge = opts.on;
        if (method === "list") return Promise.resolve({ alerts: b.alerts });
        if (method === "remove") b.alerts = b.alerts.filter((a) => !opts.ids.includes(a.id));
        if (method === "openAccess") b.access = true;
      }
      if (plugin === "LocalNotifications") {
        const n = (window.__notes ||= []);
        if (method === "checkPermissions" || method === "requestPermissions") return Promise.resolve({ display: window.__notify || "granted" });
        if (method === "getPending") return Promise.resolve({ notifications: n.map((x) => ({ id: x.id })) });
        if (method === "cancel") { const ids = new Set(opts.notifications.map((x) => x.id)); window.__notes = n.filter((x) => !ids.has(x.id)); }
        if (method === "schedule") window.__notes = [...n, ...opts.notifications];
      }
      return Promise.resolve({});
    },
  };
  window.__fire = (ev) => (window.__listeners[ev] || []).forEach((cb) => cb({}));
})();
