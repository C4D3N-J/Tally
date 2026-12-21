import "@fontsource-variable/inter";
import "./styles.css";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { App } from "@capacitor/app";
import { db, ensureSeeded, loadRefs, getSetting, postDueRecurring, expectedBetween, MONTHS_AHEAD } from "./db.js";
import { setCurrency, guessCurrency, thisMonth, shiftMonth, today, iso } from "./fmt.js";
import { icon, closeTop, toast } from "./ui.js";
import { swapViews, setHaptics, buzz, sparksAt, live, wobble } from "./fx.js";
import { openEntry } from "./views/entry.js";
import { playIntro, introMode } from "./intro.js";
import { startSky } from "./sky.js";
import { upgrade } from "./pickers.js";
import { watchForBackup, driveStatus, driveCatchUp } from "./drive.js";
import { termsAccepted, requireTerms } from "./terms.js";
import { initLock, lockAtStart, unlocked } from "./lock.js";
import { watchForWidget } from "./widget.js";
import { watchReminders } from "./remind.js";

const views = {
  home: () => import("./views/home.js"),
  activity: () => import("./views/activity.js"),
  budgets: () => import("./views/budgets.js"),
  insights: () => import("./views/insights.js"),
  settings: () => import("./views/settings.js"),
};
const ORDER = ["home", "activity", "budgets", "insights", "settings"];
const TABS = [["home", "home", "Home"], ["activity", "list", "Activity"], ["budgets", "target", "Budgets"], ["insights", "trend", "Cumulative insights"]];

const root = document.documentElement;
const app = document.getElementById("app");
let current = "home";

// The look is mirrored in localStorage so the intro can wear the right theme before the database has opened.
let early = {};
try { early = JSON.parse(localStorage.getItem("tally-look") || "{}"); } catch { /* first run or private mode */ }
if (early.theme) root.dataset.theme = early.theme;
if (early.motion) root.dataset.motion = early.motion;
setHaptics(early.haptics !== false);
startSky();

const ctx = {
  refs: null,
  month: thisMonth(),
  lastMonth: thisMonth(),   // the furthest month you can step to: this one, or later if something is scheduled then
  settings: {},
  lastHero: null,
  replayIntro: () => playIntro({ mode: ctx.settings.motion === "off" ? "still" : "full" }),
  // open one of the app's own links (see openLink), e.g. "app.tally.budget://test"
  link(url) { return openLink(url); },
  go(route) {
    if (location.hash.slice(2) === route) return;
    location.hash = "#/" + route;
  },
  setMonth(delta) {
    const next = shiftMonth(ctx.month, delta);
    if (next > ctx.lastMonth) return;
    ctx.month = next;
    buzz.soft();
    show(current, delta > 0 ? "fwd" : "back");
  },
  async refresh({ refs = false, settings = false, flash = false } = {}) {
    if (refs || settings) ctx.refs = await loadRefs();
    if (settings) await loadSettings();
    await show(current, "same", { keepScroll: true });
    if (flash) document.querySelector(".hero, .list .row-wrap")?.classList.add("flash");
  },
  async applySettings(patch) {
    Object.assign(ctx.settings, patch);
    const s = ctx.settings;
    root.dataset.theme = s.theme;
    root.dataset.motion = s.motion;
    setHaptics(!!s.haptics);
    setCurrency(s.currency);
    const meta = document.querySelector('meta[name="theme-color"]');
    const bg = getComputedStyle(root).getPropertyValue("--bg").trim();
    if (meta && bg) meta.content = bg;
    try { localStorage.setItem("tally-look", JSON.stringify({ theme: s.theme, motion: s.motion, haptics: !!s.haptics, intro: s.intro })); } catch { /* ignore */ }
    if (Capacitor.isNativePlatform()) {
      SystemBars.setStyle({ style: s.theme === "light" ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(() => {});
    }
  },
};

async function loadSettings() {
  const [theme, motion, haptics, currency, intro] = await Promise.all([
    getSetting("theme", "cobalt"), getSetting("motion", "full"), getSetting("haptics", true), getSetting("currency", guessCurrency()), getSetting("intro", "full"),
  ]);
  await ctx.applySettings({ theme, motion, haptics, currency, intro });
}

// ---- shell: tab bar with a liquid blob, and the add button --------------------------------------------------------
function shell() {
  app.innerHTML = `<main class="view" id="view"></main>
  <nav class="tabbar" aria-label="Main">
    <i class="tab-blob" aria-hidden="true"></i>
    ${TABS.slice(0, 2).map(tab).join("")}
    <span class="fab-slot"></span>
    ${TABS.slice(2).map(tab).join("")}
  </nav>
  <button class="fab" aria-label="Add a transaction">${icon("plus")}<i class="fab-halo" aria-hidden="true"></i></button>`;
  app.querySelector(".tabbar").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (b) ctx.go(b.dataset.tab);
  });
  const fab = app.querySelector(".fab");
  fab.addEventListener("click", () => openEntry(ctx, { from: fab }));
  // long-press the add button for income
  let lp;
  fab.addEventListener("pointerdown", () => { lp = setTimeout(() => { lp = null; buzz.thud(); sparksAt(fab, "var(--good)", 14); openEntry(ctx, { from: fab, kind: "income" }); }, 480); });
  const cancel = () => clearTimeout(lp);
  fab.addEventListener("pointerup", cancel);
  fab.addEventListener("pointerleave", cancel);
  fab.addEventListener("click", (e) => { if (lp === null) { e.stopImmediatePropagation(); lp = undefined; } }, true);
}
function tab([key, ic, label]) {
  return `<button class="tab" data-tab="${key}" aria-label="${label}">${icon(ic)}<span class="${label.length > 12 ? "two" : ""}">${label}</span></button>`;
}
function moveBlob(route) {
  const nav = app.querySelector(".tabbar");
  const blob = nav.querySelector(".tab-blob");
  const btn = nav.querySelector(`[data-tab="${route}"]`);
  nav.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", t === btn));
  nav.classList.toggle("no-tab", !btn);
  if (!btn) return;
  const nr = nav.getBoundingClientRect(), br = btn.getBoundingClientRect();
  const x = br.left - nr.left + br.width / 2;
  const prev = parseFloat(blob.dataset.x || x);
  blob.dataset.x = x;
  blob.style.setProperty("--x", x + "px");
  if (Math.abs(prev - x) > 4) wobble(btn.querySelector(".ic"), 1.1, 560);   // the new tab's icon does a little jelly
  // stretch towards where it's going, then settle (the liquid bit)
  if (live() && Math.abs(prev - x) > 4) {
    blob.animate([{ scale: "1 1" }, { scale: `${1 + Math.min(1.4, Math.abs(x - prev) / 90)} .7` }, { scale: ".9 1.12" }, { scale: "1 1" }],
      { duration: 560, easing: "cubic-bezier(.3,1.4,.5,1)" });
  }
}

// ---- routing ------------------------------------------------------------------------------------------------------
let showing = Promise.resolve();
function show(routeFull, dir, opts) {
  // one page change at a time, in order, so quick taps can't interleave two renders
  showing = showing.then(() => doShow(routeFull, dir, opts)).catch((e) => console.error(e));
  return showing;
}
async function doShow(routeFull, dir, { keepScroll = false } = {}) {
  const latest = (await db.txns.orderBy("date").last())?.date?.slice(0, 7);
  // you can always look six months ahead (repeating items expected then show in Activity), or further if something's scheduled
  // ...and up to a year ahead when something repeats, so any run of a repeating payment can be changed for its month
  const reps = await db.recurring.filter((r) => !!r.active).count();
  const ahead = shiftMonth(thisMonth(), reps ? 12 : MONTHS_AHEAD);
  ctx.lastMonth = latest && latest > ahead ? latest : ahead;
  const [route, sub] = routeFull.split("/");
  const mod = await (views[route] || views.home)();
  const old = document.getElementById("view");
  const y = keepScroll ? scrollY : 0;
  const fresh = document.createElement("main");
  fresh.className = "view";
  fresh.dataset.route = route;
  root.dataset.route = route;
  moveBlob(route);
  await swapViews(old, fresh, async () => { await mod.render(fresh, ctx, sub); upgrade(fresh); }, dir);
  fresh.id = "view";
  if (keepScroll) scrollTo(0, y);
}

// A tap on the home-screen widget. The balance (app.tally.budget://home): Home, this month. The + (…://add): the add window.
// A payment (app.tally.budget://item/<id>): Activity at its month, with it open, as if you'd tapped it there.
// id: "p<repeat>-<date>" for an expected repeating one, or a transaction's id.
/** Go to a page and wait until it's drawn. */
async function goTo(route) {
  if (current === route) await show(route, "same");
  else { location.hash = "#/" + route; await new Promise((r) => setTimeout(r, 0)); }
  await showing;
}

let lastLink = { url: "", at: 0 };
async function openLink(url) {
  // the same tap can arrive twice (start-up, and Android handing the link over again): only act on it once
  if (url === lastLink.url && Date.now() - lastLink.at < 4000) return;
  lastLink = { url, at: Date.now() };
  if (/^app\.tally\.budget:\/\/home\/?$/.test(url || "")) {
    while (closeTop()) { /* close any open windows first */ }
    ctx.month = thisMonth();
    if (current === "home") await show("home", "same"); else location.hash = "#/home";
    return;
  }
  // the widget's +, and the app icon's long-press shortcuts (res/xml/shortcuts.xml)
  const add = /^app\.tally\.budget:\/\/add(?:\/(income|save))?\/?$/.exec(url || "");
  if (add) {
    while (closeTop()) { /* close any open windows first */ }
    openEntry(ctx, { from: app.querySelector(".fab"), kind: add[1] || "expense" });
    return;
  }
  if (/^app\.tally\.budget:\/\/test\/?$/.test(url || "")) {
    while (closeTop()) { /* close any open windows first */ }
    await goTo("insights/report");
    document.querySelector('#view [data-act="testNew"]')?.click();
    return;
  }
  // a bank alert ("Add to Tally?" notification): the add window, filled in from it
  const bank = /^app\.tally\.budget:\/\/bank\/(.+)$/.exec(url || "");
  if (bank) {
    while (closeTop()) { /* close any open windows first */ }
    const { pendingAlerts } = await import("./bank.js");
    const a = (await pendingAlerts(ctx.refs)).find((x) => x.id === decodeURIComponent(bank[1]));
    if (!a) { await goTo("home"); toast("That alert's been added or dismissed already"); return; }
    await goTo("home");
    (await import("./views/bankinbox.js")).addFromAlert(ctx, a, document.querySelector(`[data-alert="${CSS.escape(a.id)}"]`));
    return;
  }
  const m = /\/\/item\/(.+)$/.exec(url || "");
  if (!m) return;
  const id = decodeURIComponent(m[1]);
  while (closeTop()) { /* close any open windows first */ }
  let expected = null, txn = null;
  if (id.startsWith("p")) {
    const until = new Date(); until.setDate(until.getDate() + 75);
    expected = (await expectedBetween(today(), iso(until))).find((x) => x.id === id) || null;
    // it's gone through since the widget last updated: open what was added for it
    const [, rid, orig] = /^p(\d+)-(.+)$/.exec(id) || [];
    if (!expected && rid) txn = (await db.txns.where("date").equals(orig).filter((t) => t.recurringId === +rid).first()) || null;
  } else txn = (await db.txns.get(+id)) || null;
  const item = expected || txn;
  if (!item) { ctx.go("activity"); toast("That one has gone through or changed since"); return; }
  ctx.month = item.date.slice(0, 7);
  await goTo("activity");
  const from = document.querySelector(`.row[data-id="${CSS.escape(String(item.id))}"]`);
  from?.scrollIntoView({ block: "center" });
  openEntry(ctx, expected ? { expected, from } : { txn, from });
}

function onHash() {
  const next = location.hash.slice(2) || "home";
  const a = ORDER.indexOf(current.split("/")[0]), b = ORDER.indexOf(next.split("/")[0]);
  const dir = next.includes("/") && !current.includes("/") ? "fwd" : current.includes("/") && !next.includes("/") && a === b ? "back" : b > a ? "fwd" : b < a ? "back" : "same";
  current = next;
  closeTop();
  show(next, dir);
}

// ---- boot ---------------------------------------------------------------------------------------------------------
// The intro starts at once; the database opens behind it. The first page is drawn just as the iris opens.
async function boot() {
  let posted = 0;
  const prep = (async () => {
    await ensureSeeded();
    await loadSettings();
    ctx.refs = await loadRefs();
    posted = await postDueRecurring();
    watchForBackup();
    watchForWidget();
    shell();
    current = location.hash.slice(2) || "home";
  })();
  // fingerprint lock: the lock screen comes first (over the blank splash), and the intro plays once it's you
  await initLock();
  if (await lockAtStart()) await unlocked();
  await playIntro({
    mode: introMode(early.intro, early.motion),
    // never leave anyone stuck on the intro: a start-up error still opens the iris, onto the error message
    beforeReveal: async () => {
      try { await prep; await show(current, "none"); } catch (err) { fatal(err); }
    },
  });
  window.addEventListener("hashchange", onHash);
  window.addEventListener("resize", () => moveBlob(current.split("/")[0]));
  if (!termsAccepted()) {
    // the page is dimmed behind it: finish its entrances now, or the sheet pauses them half-way and each keeps a GPU layer
    for (const a of document.getAnimations()) if (a.effect?.getComputedTiming().iterations !== Infinity) a.finish();
    await requireTerms();   // use at your own risk: once, before anything else
  }
  if (posted) toast(`Added ${posted} repeating item${posted === 1 ? "" : "s"} that came due`);
  // Drive: catch up on a missed daily backup (Android often holds the job back while Tally is closed), now and each
  // time Tally comes back to the front. A backup that's stopped working shouldn't go unnoticed either.
  const catchUp = async () => {
    const r = await driveCatchUp();
    if (r === "done") toast("Backed up to Drive");
    else if (r === "signin") toast("Drive backup needs you to sign in again", { tone: "bad", action: "Fix", onAction: () => ctx.go("settings") });
    else if (r === "failed") {
      const d = await driveStatus().catch(() => ({}));
      toast(`Drive backup didn't run: ${d.lastError || "no connection?"}`, { tone: "bad", action: "Fix", onAction: () => ctx.go("settings") });
    }
  };
  setTimeout(catchUp, 4000);   // after the snapshot that watchForBackup writes on start
  if (Capacitor.isNativePlatform()) App.addListener("resume", () => setTimeout(catchUp, 1500));

  if (Capacitor.isNativePlatform()) {
    // a tap on the home-screen widget: while Tally is open, or the tap that started it (Capacitor keeps that one
    // for this listener, so App.getLaunchUrl() isn't needed: asking it too opened the window twice)
    App.addListener("appUrlOpen", (e) => openLink(e.url));
    watchReminders(openLink);   // and a tapped reminder
    App.addListener("backButton", () => {
      if (document.querySelector("#splash")) return;
      if (closeTop()) return;
      if (current !== "home") history.back();
      else App.minimizeApp();
    });
    App.addListener("resume", async () => {
      // new bank alerts while Tally was away: Home shows them
      if (current === "home" && !document.querySelector(".scrim")) {
        const { bankSupported, pendingAlerts } = await import("./bank.js");
        if (bankSupported) { const n = (await pendingAlerts(ctx.refs)).length; if (n !== document.querySelectorAll("[data-alert]").length) ctx.refresh(); }
      }
      const n = await postDueRecurring();
      if (ctx.month !== thisMonth() && current === "home") ctx.month = thisMonth();
      if (n) { toast(`Added ${n} repeating item${n === 1 ? "" : "s"} that came due`); ctx.refresh(); }
    });
  }
}

function fatal(err) {
  console.error(err);
  app.innerHTML = `<div class="fatal"><h1>Something went wrong</h1><p>${String(err && err.message || err).replace(/</g, "&lt;")}</p></div>`;
}
boot().catch((err) => { document.getElementById("splash")?.remove(); fatal(err); });
