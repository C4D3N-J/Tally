// For the probe only: pretend to be the Android app, enough to show the fingerprint lock screen (plugin calls are
// answered here; window.__fire("pause") stands in for Tally going to the background).
(() => {
  const methods = ["addListener", "removeListener", "removeAllListeners", "status", "authenticate", "saveSnapshot", "ensure", "signIn", "signOut", "setSchedule", "backupNow", "listBackups", "download", "allowBackground",
    "setStyle", "show", "hide", "getInfo", "getState", "impact", "vibrate", "notification", "selectionStart", "selectionChanged", "selectionEnd", "exitApp", "getLaunchUrl", "writeFile", "share", "setOverlaysWebView", "setBackgroundColor"]
    .map((name) => ({ name, rtype: name === "addListener" ? "callback" : "promise" }));
  const names = ["App", "Biometric", "DriveBackup", "SystemBars", "Haptics", "Filesystem", "Share", "SplashScreen", "StatusBar", "Keyboard", "Browser"];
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
      return Promise.resolve({});
    },
  };
  window.__fire = (ev) => (window.__listeners[ev] || []).forEach((cb) => cb({}));
})();
