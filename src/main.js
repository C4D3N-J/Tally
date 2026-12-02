import "@fontsource-variable/inter";
import "./styles.css";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { App } from "@capacitor/app";
import { ensureSeeded, loadRefs, getSetting, postDueRecurring } from "./db.js";
import { setCurrency, guessCurrency, thisMonth, shiftMonth } from "./fmt.js";
import { icon, closeTop, toast } from "./ui.js";
import { transition, setHaptics, buzz, sparksAt, live } from "./fx.js";
import { openEntry } from "./views/entry.js";

const views = {
  home: () => import("./views/home.js"),
  activity: () => import("./views/activity.js"),
  budgets: () => import("./views/budgets.js"),
  insights: () => import("./views/insights.js"),
  settings: () => import("./views/settings.js"),
};
const ORDER = ["home", "activity", "budgets", "insights", "settings"];
const TABS = [["home", "home", "Home"], ["activity", "list", "Activity"], ["budgets", "target", "Budgets"], ["insights", "pie", "Insights"]];

const root = document.documentElement;
const app = document.getElementById("app");
let current = "home";

const ctx = {
  refs: null,
  month: thisMonth(),
  settings: {},
  lastHero: null,
  go(route) {
    if (location.hash.slice(2) === route) return;
    location.hash = "#/" + route;
  },
  setMonth(delta) {
    const next = shiftMonth(ctx.month, delta);
    if (next > thisMonth()) return;
    ctx.month = next;
    buzz.soft();
    show(current, delta > 0 ? "fwd" : "back");
  },
  async refresh({ refs = false, settings = false, flash = false, quiet = false } = {}) {
    if (refs || settings) ctx.refs = await loadRefs();
    if (settings) await loadSettings();
    await show(current, quiet ? "none" : "same", { keepScroll: true });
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
    if (Capacitor.isNativePlatform()) {
      SystemBars.setStyle({ style: s.theme === "light" ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(() => {});
    }
  },
};

async function loadSettings() {
  const [theme, motion, haptics, currency] = await Promise.all([
    getSetting("theme", "cobalt"), getSetting("motion", "full"), getSetting("haptics", true), getSetting("currency", guessCurrency()),
  ]);
  await ctx.applySettings({ theme, motion, haptics, currency });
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
  return `<button class="tab" data-tab="${key}" aria-label="${label}">${icon(ic)}<span>${label}</span></button>`;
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
  // stretch towards where it's going, then settle (the liquid bit)
  if (live() && Math.abs(prev - x) > 4) {
    blob.animate([{ scale: "1 1" }, { scale: `${1 + Math.min(1.4, Math.abs(x - prev) / 90)} .7` }, { scale: ".9 1.12" }, { scale: "1 1" }],
      { duration: 560, easing: "cubic-bezier(.3,1.4,.5,1)" });
  }
}

// ---- routing ------------------------------------------------------------------------------------------------------
async function show(routeFull, dir, { keepScroll = false } = {}) {
  const [route, sub] = routeFull.split("/");
  const mod = await (views[route] || views.home)();
  const old = document.getElementById("view");
  const y = keepScroll ? scrollY : 0;
  const fresh = document.createElement("main");
  fresh.className = "view";
  fresh.id = "view";
  fresh.dataset.route = route;
  await transition(async () => {
    old.replaceWith(fresh);
    await mod.render(fresh, ctx, sub);
    scrollTo(0, y);
  }, dir);
  root.dataset.route = route;
  moveBlob(route);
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
async function boot() {
  await ensureSeeded();
  await loadSettings();
  ctx.refs = await loadRefs();
  const posted = await postDueRecurring();
  shell();
  current = location.hash.slice(2) || "home";
  await show(current, "none");
  window.addEventListener("hashchange", onHash);
  window.addEventListener("resize", () => moveBlob(current.split("/")[0]));

  const splash = document.getElementById("splash");
  splash.classList.add("done");
  setTimeout(() => splash.remove(), 900);
  if (posted) setTimeout(() => toast(`Added ${posted} repeating item${posted === 1 ? "" : "s"} that came due`), 900);

  if (Capacitor.isNativePlatform()) {
    App.addListener("backButton", () => {
      if (closeTop()) return;
      if (current !== "home") history.back();
      else App.minimizeApp();
    });
    App.addListener("resume", async () => {
      const n = await postDueRecurring();
      if (ctx.month !== thisMonth() && current === "home") ctx.month = thisMonth();
      if (n) { toast(`Added ${n} repeating item${n === 1 ? "" : "s"} that came due`); ctx.refresh(); }
    });
  }
}

boot().catch((err) => {
  console.error(err);
  document.getElementById("splash")?.remove();
  app.innerHTML = `<div class="fatal"><h1>Something went wrong</h1><p>${String(err && err.message || err).replace(/</g, "&lt;")}</p></div>`;
});
