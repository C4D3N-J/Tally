// The home-screen widget (phone app only; android/.../BalanceWidget.java draws it). Java can't read the database,
// so this sends it the numbers: today's balance, and every payment expected in the next 60 days (repeating ones,
// with any one-off amount or day, and anything added with a future date). The widget counts the ones that come due
// into the balance by itself, so it stays right on days Tally isn't opened. Sent a moment after anything changes, at
// start-up, and when Tally goes to the background.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { db, balances, expectedBetween, getSetting, SAVE_LOOK } from "./db.js";
import { today, moneyLayout } from "./fmt.js";

const Plugin = Capacitor.isNativePlatform() ? registerPlugin("Widget") : null;
export const widgetSupported = !!Plugin;
const DAYS = 60;

/** What the widget shows. Exported for the tests. */
export async function widgetData() {
  const t = today();
  const end = new Date(); end.setDate(end.getDate() + DAYS);
  const until = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
  const [bal, expected, later, accounts, categories, show] = await Promise.all([
    balances(), expectedBetween(t, until), db.txns.where("date").between(t, until, false, true).toArray(),
    db.accounts.toArray(), db.categories.toArray(), getSetting("widgetAmounts", true),
  ]);
  const live = new Set(accounts.filter((a) => !a.archived).map((a) => a.id));
  const cat = Object.fromEntries(categories.map((c) => [c.id, c]));
  const name = (x) => (x.saved ? x.payee || SAVE_LOOK.name : (x.fromCategory && cat[x.categoryId]?.name) || x.payee || cat[x.categoryId]?.name || "Payment");
  const items = [...expected, ...later.filter((x) => live.has(x.accountId))]
    .filter((x) => x.amount || x.saved)
    .sort((a, b) => a.date.localeCompare(b.date))
    // i: what the row opens (src/main.js openItem): "p…" an expected repeating one, or a transaction's id
    .map((x) => ({ i: String(x.id), n: name(x), d: x.date, a: x.saved ? 0 : x.amount, ...(x.saved ? { s: true, v: x.saved } : {}) }));
  return { asOf: t, balance: bal.total, items, hidden: !show, theme: themeColors(), ...moneyLayout() };
}

/** The app theme's colours as "#rrggbb", so the widget can be painted to match (BalanceWidget draws its own card). */
function themeColors() {
  if (typeof document === "undefined") return null;
  const cs = getComputedStyle(document.documentElement);
  const cx = document.createElement("canvas").getContext("2d");
  const hex = (v, fb) => {
    // the canvas turns any CSS colour into #rrggbb (or rgba() when it's see-through: then keep the fallback)
    cx.fillStyle = fb; cx.fillStyle = cs.getPropertyValue(v).trim() || fb;
    return /^#[0-9a-f]{6}$/i.test(cx.fillStyle) ? cx.fillStyle : fb;
  };
  return {
    bg: hex("--bg", "#04070f"), ink: hex("--ink", "#e6efff"), ink3: hex("--ink-3", "#6a82a8"),
    accent: hex("--accent-2", "#60a5fa"), c1: hex("--accent", "#3b82f6"), c2: hex("--au-c2", "#8b5cf6"),
    pos: hex("--good", "#34d399"), neg: hex("--bad", "#fb7185"), save: hex("--save", "#2dd4bf"),
    light: document.documentElement.dataset.theme === "light",
  };
}

let timer = null;
async function send() {
  clearTimeout(timer); timer = null;
  if (!Plugin) return;
  try { await Plugin.update({ json: JSON.stringify(await widgetData()) }); } catch (err) { console.warn("widget", err); }
}
/** Send the widget fresh numbers now (e.g. after the currency or the "show amounts" setting changes). */
export const refreshWidget = () => send();

/** Keep the widget up to date. Call once, after the database is open. */
export function watchForWidget() {
  if (!Plugin) return;
  const soon = () => { clearTimeout(timer); timer = setTimeout(send, 1500); };
  // kv: settings such as the currency and "show amounts on the widget"
  for (const tb of [db.txns, db.recurring, db.accounts, db.categories, db.kv]) for (const ev of ["creating", "updating", "deleting"]) tb.hook(ev, soon);
  App.addListener("pause", () => send());
  send();
}
