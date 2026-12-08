// Fingerprint unlock (phone app only). The work is Android's own prompt (android/.../BiometricPlugin.java): a
// fingerprint or face, with the phone's PIN, pattern or password as the way in if that doesn't work.
//
// With the lock on, Tally opens behind a themed lock screen and asks straight away, and asks again when you come back
// to it: right away ("Now"), or after it's been in the background for 1 or 5 minutes (Settings > Privacy > Relock). With "Now",
// the lock screen goes up as Tally leaves the screen, so the recent-apps preview doesn't show your money either.
//
// Coming back from a screen Tally opened itself (the file chooser for a CSV or a backup, Google's sign-in for Drive,
// the battery prompt, a link in the browser) doesn't lock it: call expectAway() before opening one. File inputs and
// links that open outside are caught here by themselves.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { getSetting, setSetting } from "./db.js";
import { icon } from "./ui.js";
import { buzz, pop, shake, live } from "./fx.js";

const Bio = Capacitor.isNativePlatform() ? registerPlugin("Biometric") : null;
export const lockSupported = !!Bio;

const AWAY_OK = 10 * 60 * 1000;   // how long a screen we opened ourselves may keep Tally in the background
let pref = { on: false, after: 0 };   // after: seconds in the background before it locks again
let cover = null, locked = false, authing = false, waiters = [];
let pausedAt = 0, awayAt = 0, quietUntil = 0;

/** { available, fingerprint, reason } from the phone. */
export const lockStatus = () => (Bio ? Bio.status() : Promise.resolve({ available: false, fingerprint: false, reason: "In the phone app" }));
export const lockPref = () => ({ ...pref });
export async function setLockPref(patch) { pref = { ...pref, ...patch }; await setSetting("lock", pref); }
/** About to open a screen outside Tally (file chooser, Google sign-in...): coming back from it doesn't lock. */
export function expectAway() { awayAt = Date.now(); }
const awayRecently = () => Date.now() - awayAt < AWAY_OK;

/** Show the prompt. Resolves { ok, code, message }; code is "cancel", "lockout" or "error" when it's not ok. */
export async function verify(subtitle = "Use your fingerprint") {
  if (!Bio) return { ok: false, code: "error", message: "In the phone app" };
  authing = true;
  try { await Bio.authenticate({ title: "Unlock Tally", subtitle }); return { ok: true }; }
  catch (e) { return { ok: false, code: e?.code || "error", message: e?.message || "" }; }
  finally { authing = false; quietUntil = Date.now() + 1500; }   // the PIN screen pauses and resumes Tally as it closes
}

/** Load the setting and start watching Tally go to the background and back. Call once, after the database is open. */
export async function initLock() {
  if (!Bio) return;
  pref = { ...pref, ...(await getSetting("lock", {})) };
  // a file chooser or a link in the browser: Tally goes to the background for it, so don't lock on the way back
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest?.('input[type="file"], a[target="_blank"]') || t.closest?.("label")?.querySelector('input[type="file"]')) expectAway();
  }, true);
  App.addListener("pause", () => {
    if (authing) return;
    pausedAt = Date.now();
    if (pref.on && !pref.after && !awayRecently()) mount();   // covers the recent-apps preview too
  });
  App.addListener("resume", () => {
    if (authing || Date.now() < quietUntil) return;
    if (awayRecently()) { awayAt = 0; if (!locked) unmount(); return; }
    if (pref.on && Date.now() - pausedAt >= pref.after * 1000) lockNow();
    else if (!locked) unmount();
  });
}

/** At start-up, before the intro: put the lock screen up if the lock is on. Returns true if it did (then call
 *  unlocked(), which asks and waits until it's you). */
export async function lockAtStart() {
  if (!Bio || !pref.on) return false;
  const st = await lockStatus().catch(() => null);
  if (!st?.available) return false;   // the phone's lock was removed: never leave anyone locked out of their own data
  mount(); locked = true;
  return true;
}
/** Ask now if the lock screen is up, and resolve once it's down. */
export function unlocked() {
  if (!locked) return Promise.resolve();
  ask();
  return new Promise((r) => waiters.push(r));
}

async function lockNow() {
  const st = await lockStatus().catch(() => null);
  if (!st?.available) { unmount(); return; }
  mount(); locked = true;
  ask();
}

async function ask() {
  if (authing || !cover) return;
  const msg = cover.querySelector(".lock-msg");
  msg.textContent = "Use your fingerprint to open it";
  const r = await verify();
  if (r.ok) { buzz.ok?.(); return open(); }
  if (!cover) return;
  msg.textContent = r.code === "cancel" ? "Tap Unlock when you're ready" : r.code === "lockout" ? "Too many tries. Wait a moment, or use your phone's PIN" : r.message || "That didn't work. Try again";
  if (r.code !== "cancel") shake(cover.querySelector(".lock-ic"));
}

function open() {
  locked = false;
  const w = waiters; waiters = [];
  w.forEach((r) => r());
  unmount(true);
}

function mount() {
  if (cover) return;
  cover = document.createElement("div");
  cover.className = "lock";
  cover.setAttribute("role", "dialog");
  cover.setAttribute("aria-label", "Tally is locked");
  cover.innerHTML = `<div class="lock-in">
      <span class="lock-ic">${icon("finger")}</span>
      <h2>Tally is locked</h2>
      <p class="lock-msg">Use your fingerprint to open it</p>
      <button type="button" class="btn btn-primary btn-big lock-btn" data-unlock>${icon("finger")} Unlock</button>
    </div>`;
  cover.querySelector("[data-unlock]").addEventListener("click", () => { buzz.tap?.(); ask(); });
  document.body.appendChild(cover);
  document.documentElement.classList.add("locked");   // pauses the sky and the page's animations behind it
  if (live()) pop(cover.querySelector(".lock-ic"));
}

function unmount(fade = false) {
  const el = cover;
  if (!el) return;
  cover = null;
  document.documentElement.classList.remove("locked");
  if (!fade || !live()) { el.remove(); return; }
  // removed as soon as it has faded, so its layer goes with it
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: "ease-out" }).finished.then(() => el.remove(), () => el.remove());
  el.style.pointerEvents = "none";
}
