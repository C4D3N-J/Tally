// Everything lives on the phone, in IndexedDB (via Dexie). Amounts are integer cents: negative = money out.
import Dexie from "dexie";
import { today, addPeriod, monthBounds, iso, shiftMonth } from "./fmt.js";
import { ruleKey } from "./csv.js";

export const db = new Dexie("tally");
db.version(1).stores({
  accounts: "++id, name, archived",
  categories: "++id, name, kind, order",
  txns: "++id, date, categoryId, accountId, importHash, recurringId, [accountId+date]",
  recurring: "++id, next, active",
  rules: "++id, &match",
  kv: "key",
});
// 2: savings goals. A save (and a repeating save) can count towards one with `goalId`. Nothing to change in what's
// there already: saves made before simply aren't towards any goal.
db.version(2).stores({
  txns: "++id, date, categoryId, accountId, importHash, recurringId, goalId, [accountId+date]",
  goals: "++id, order",
}).upgrade(() => {});

export const PALETTE = ["#3b82f6", "#8b5cf6", "#ec4899", "#f43f5e", "#f97316", "#f59e0b", "#eab308", "#84cc16", "#22c55e", "#14b8a6", "#06b6d4", "#0ea5e9", "#6366f1", "#a855f7", "#d946ef", "#64748b"];

const DEFAULT_CATEGORIES = [
  ["Groceries", "🛒", "#22c55e", "expense", 60000],
  ["Eating out", "🍜", "#f97316", "expense", 25000],
  ["Transport", "🚗", "#0ea5e9", "expense", 20000],
  ["Bills", "💡", "#eab308", "expense", 40000],
  ["Home", "🏠", "#8b5cf6", "expense", 0],
  ["Subscriptions", "📺", "#ec4899", "expense", 6000],
  ["Shopping", "🛍️", "#d946ef", "expense", 15000],
  ["Health", "💊", "#14b8a6", "expense", 10000],
  ["Fun", "🎉", "#f43f5e", "expense", 10000],
  ["Gifts", "🎁", "#a855f7", "expense", 0],
  ["Other", "✨", "#64748b", "expense", 0],
  ["Income", "💰", "#22c55e", "income", 0],
  ["Side hustle", "🚀", "#06b6d4", "income", 0],
  ["Refunds", "↩️", "#84cc16", "income", 0],
];

// ---- savings ------------------------------------------------------------------------------------------------------
// A save is money you set aside without it leaving your cash: R2 000 of R8 066 marked as savings. It's stored as a
// transaction with amount 0 (so balances, income and spending never change) and `saved` in cents: positive puts money
// away, negative takes it back out. A repeating save is a recurring item with kind "save" and the same `saved` field.
export const isSave = (t) => t?.kind === "save" || !!t?.saved;
export const SAVE_LOOK = { emoji: "🐷", color: "#14b8a6", name: "Savings" };

// ---- balance adjustments ------------------------------------------------------------------------------------------
// When you set an account's balance to what the bank says, the difference is added as a transaction in its own
// category (kind "adjust"), so the history shows where the balance moved. Like a transfer it moves the balance but
// isn't income or spending (t.transfer), and the category isn't offered when adding ordinary transactions.
export const ADJUST_LOOK = { emoji: "⚖️", color: "#64748b", name: "Balance adjustment" };
export async function adjustCategory() {
  const have = await db.categories.filter((c) => !!c.adjust).first();
  if (have) return have.id;
  const last = await db.categories.orderBy("order").last();
  return db.categories.add({ ...ADJUST_LOOK, kind: "adjust", budget: 0, adjust: 1, order: (last?.order ?? 0) + 1 });
}

// ---- settings ---------------------------------------------------------------------------------------------------
export async function getSetting(key, fallback) {
  const row = await db.kv.get(key);
  return row ? row.value : fallback;
}
export async function setSetting(key, value) { await db.kv.put({ key, value }); }

// ---- first run --------------------------------------------------------------------------------------------------
export async function ensureSeeded() {
  // Ask for "persistent" storage so Android never clears the database to free up space (it only goes if the app is uninstalled).
  try { await navigator.storage?.persist?.(); } catch { /* not supported: storage is still kept, just not guaranteed under pressure */ }
  if (await getSetting("seeded", false)) return false;
  await db.transaction("rw", db.categories, db.accounts, db.kv, async () => {
    if ((await db.categories.count()) === 0) {
      await db.categories.bulkAdd(DEFAULT_CATEGORIES.map(([name, emoji, color, kind, budget], order) => ({ name, emoji, color, kind, budget, order })));
    }
    if ((await db.accounts.count()) === 0) {
      await db.accounts.add({ name: "Everyday", emoji: "💳", color: "#3b82f6", type: "bank", opening: 0, archived: 0, createdAt: Date.now() });
    }
    await setSetting("seeded", true);
  });
  return true;
}

// ---- reads ------------------------------------------------------------------------------------------------------
// The month's plan has two kinds of money going out:
//   budgets   - what you expect to spend in a category over the month, on no particular day (Groceries R500);
//   recurring - payments on a set date (debit orders, subscriptions), counted at what they come to in a month.
// They're kept apart. (v0.1.20 briefly gave repeating categories a budget of their own, marked `budgetAuto`;
// undoAutoBudgets clears those so the payments show as recurring payments again.)
const PER_MONTH = { week: 52 / 12, fortnight: 26 / 12, month: 1, year: 1 / 12 };
export const perMonth = (amount, every) => Math.round(Math.abs(amount) * (PER_MONTH[every] ?? 1));
async function undoAutoBudgets() {
  const auto = await db.categories.filter((c) => !!c.budgetAuto).toArray();
  for (const c of auto) await db.categories.update(c.id, { budget: 0, budgetAuto: 0 });
}
export async function monthPlan(categories) {
  const budgets = categories.filter((c) => c.kind === "expense" && c.budget > 0).reduce((s, c) => s + c.budget, 0);
  const reps = await db.recurring.filter((r) => !!r.active && r.amount < 0).toArray();
  const recurring = reps.reduce((s, r) => s + perMonth(r.amount, r.every), 0);
  return { budgets, recurring, total: budgets + recurring, reps };
}

export async function loadRefs() {
  await undoAutoBudgets();
  const [categories, accounts] = await Promise.all([db.categories.orderBy("order").toArray(), db.accounts.toArray()]);
  return {
    categories, accounts,
    cat: Object.fromEntries(categories.map((c) => [c.id, c])),
    acct: Object.fromEntries(accounts.map((a) => [a.id, a])),
  };
}

export function txnsBetween(start, end) {
  return db.txns.where("date").between(start, end, true, true).toArray();
}

export async function monthSummary(key) {
  const { start, end, days } = monthBounds(key);
  const list = await txnsBetween(start, end);
  let income = 0, spent = 0, saved = 0;
  const byCat = {};
  const daily = new Array(days).fill(0);
  for (const t of list) {
    if (isSave(t)) { saved += t.saved || 0; continue; }
    if (t.transfer) continue;
    if (t.amount > 0) income += t.amount;
    else {
      spent += -t.amount;
      daily[+t.date.slice(8) - 1] += -t.amount;
    }
    byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount;
  }
  return { key, list, income, spent, net: income - spent, saved, byCat, daily, days };
}

/** Balances as of today: opening + everything up to today. Future-dated (scheduled) transactions count on their day. */
export async function balances() {
  const accounts = await db.accounts.toArray();
  const t = today();
  const sums = {};
  let scheduled = 0, saved = 0;
  const live = new Set(accounts.filter((a) => !a.archived).map((a) => a.id));
  await db.txns.each((x) => {
    if (x.date > t) { scheduled += x.amount; return; }
    if (x.saved && live.has(x.accountId)) saved += x.saved;   // part of the balance, set aside as savings
    sums[x.accountId] = (sums[x.accountId] || 0) + x.amount;
  });
  const out = accounts.map((a) => ({ ...a, balance: (a.opening || 0) + (sums[a.id] || 0) }));
  return { accounts: out, total: out.filter((a) => !a.archived).reduce((s, a) => s + a.balance, 0), scheduled, saved };
}

/**
 * Everything the cash report needs: the accounts' opening total, every transaction, and the repeating payments
 * expected between tomorrow and the end of next month (or of `upTo`, "YYYY-MM", if that's later). Months after this
 * one also spend each budget in full, spread over the month (projectBudgets). Archived accounts are left out, like the Home balance.
 */
export async function cashTimelineData(upTo) {
  const { cashTimeline } = await import("./cash.js");
  const { opening, items, toMonth } = await cashInputs(upTo);
  return { months: cashTimeline({ opening, items, toMonth }), opening };
}

/** How far ahead the cash report, Insights and the month switcher always reach. */
export const MONTHS_AHEAD = 6;

/** What the timeline is built from: the opening balance, every transaction plus the expected repeating payments and
 *  (months ahead) budgets, and the last month to show. The cash report adds test purchases to these. */
export async function cashInputs(upTo) {
  const { projectRecurring, projectBudgets, dropPosted } = await import("./cash.js");
  const [accounts, txns, reps, categories] = await Promise.all([db.accounts.toArray(), db.txns.toArray(), db.recurring.toArray(), db.categories.toArray()]);
  const live = new Set(accounts.filter((a) => !a.archived).map((a) => a.id));
  const opening = accounts.filter((a) => !a.archived).reduce((s, a) => s + (a.opening || 0), 0);
  // always six months ahead (the cash report and Insights look that far); further when a later month is being looked at
  const next = shiftMonth(today().slice(0, 7), MONTHS_AHEAD);
  const toMonth = upTo && upTo > next ? upTo : next;
  const until = monthBounds(toMonth).end;
  const projected = dropPosted(projectRecurring(reps.filter((r) => live.has(r.accountId)), today(), until), txns);
  const items = [...txns.filter((t) => live.has(t.accountId)), ...projected];
  // months still to come count every budget as spent in full; this month only counts what's actually been spent
  items.push(...projectBudgets(categories, items, today().slice(0, 7), toMonth));
  return { opening, items, toMonth };
}

// ---- writes -----------------------------------------------------------------------------------------------------
export async function saveTxn(t) {
  const now = Date.now();
  const row = {
    date: t.date || today(), amount: Math.round(t.amount), categoryId: t.categoryId ?? null, accountId: t.accountId,
    payee: (t.payee || "").trim(), note: (t.note || "").trim(), importHash: t.importHash || null,
    recurringId: t.recurringId || null, updatedAt: now,
    kind: t.saved ? "save" : null, saved: t.saved ? Math.round(t.saved) : 0,   // a save: amount stays 0
    goalId: t.saved && t.goalId ? t.goalId : null,   // the savings goal it counts towards
  };
  // a balance adjustment: moves the balance, but isn't income or spending
  const adj = !row.kind && row.categoryId != null && !!(await db.categories.get(row.categoryId))?.adjust;
  row.transfer = adj; if (adj) row.kind = "adjust";
  if (row.kind === "save") { row.amount = 0; row.categoryId = null; }
  if (t.id) { await db.txns.update(t.id, row); return t.id; }
  return db.txns.add({ ...row, createdAt: now });
}

/** Remember "this payee goes in this category" so imports and the add sheet can suggest it next time. */
export async function learnRule(payee, categoryId) {
  const match = ruleKey(payee);
  if (!match || match.length < 3 || !categoryId) return;
  const existing = await db.rules.where("match").equals(match).first();
  if (existing) await db.rules.update(existing.id, { categoryId });
  else await db.rules.add({ match, categoryId });
}

/** Post any recurring bills/income that have come due, up to today. Returns how many were added.
 *  A run moved to another day (r.moved) is added on that day instead: earlier or later than scheduled. */
export async function postDueRecurring() {
  const t = today();
  // amount 0 = a repeating category with no amount yet (it's taken from the first one you add): nothing to add
  const due = (await db.recurring.filter((r) => r.active && (!!r.amount || !!r.saved)).toArray())
    .filter((r) => (r.next && r.next <= t) || Object.values(r.moved || {}).some((at) => at && at <= t));
  let n = 0;
  for (const r of due) {
    const moved = { ...(r.moved || {}) }, skip = r.skip || [];
    const post = async (orig, date) => {
      if (skip.includes(orig)) return;   // skipped from Activity
      // already there (e.g. added ahead as "the 23 Jan one" and the schedule was moved back afterwards): don't add it twice
      const have = await db.txns.where("date").equals(date).filter((x) => x.recurringId === r.id || (!!r.fromCategory && x.categoryId === r.categoryId)).count();
      if (have) return;
      const own = r.once?.[orig];   // a different amount for this run only
      await saveTxn({ date, amount: r.saved ? 0 : own ?? (r.amount || 0), saved: r.saved ? own ?? r.saved : 0, categoryId: r.categoryId, accountId: r.accountId, payee: r.payee, note: "Repeats " + r.every, recurringId: r.id, goalId: r.goalId || null });
      n++;
    };
    // runs moved to a day that has come: add them on that day, and mark them done ("")
    for (const [o, at] of Object.entries(moved)) if (at && at <= t) { await post(o, at); moved[o] = ""; }
    let next = r.next, guard = 0;
    while (next <= t && guard++ < 60) {
      const at = moved[next];
      if (at === "") delete moved[next];   // added on its moved day already
      else if (!at) await post(next, next);
      // else: moved to a later day, still to come (it stays in r.moved until then)
      next = addPeriod(next, r.every);
    }
    for (const [o, at] of Object.entries(moved)) if (at === "" && o < next) delete moved[o];
    await db.recurring.update(r.id, { next, moved, once: pruneOnce(r.once, moved) });
  }
  return n;
}

/** Repeating items expected between start and end (after today only), not yet there as a transaction. For Activity. */
export async function expectedBetween(start, end) {
  const { projectRecurring, dropPosted } = await import("./cash.js");
  const [reps, accounts, txns] = await Promise.all([db.recurring.toArray(), db.accounts.toArray(), txnsBetween(start, end)]);
  const live = new Set(accounts.filter((a) => !a.archived).map((a) => a.id));
  return dropPosted(projectRecurring(reps.filter((r) => live.has(r.accountId)), today(), end).filter((x) => x.date >= start), txns);
}

/** Skip (or un-skip) one expected date of a repeating item. Past dates are dropped from the list as it's saved. */
export async function skipOccurrence(recurringId, date, skip = true) {
  const r = await db.recurring.get(recurringId);
  if (!r) return;
  const set = new Set((r.skip || []).filter((d) => d >= today() || r.moved?.[d]));   // a moved run keeps its skip until its day
  if (skip) set.add(date); else set.delete(date);
  await db.recurring.update(r.id, { skip: [...set].sort() });
}

/** Set (or clear, with amount null) the amount of one run of a repeating item, for that date only. For a repeating
 *  save it's what's put away (like r.saved). */
export async function setOnceAmount(recurringId, date, amount) {
  const r = await db.recurring.get(recurringId);
  if (!r) return;
  const once = { ...pruneOnce(r.once, r.moved) };
  if (amount == null || amount === (r.saved || r.amount)) delete once[date]; else once[date] = Math.round(amount);
  await db.recurring.update(r.id, { once });
}
/** Move one run of a repeating item to another day, for that run only (date null or its own date: back to normal). */
export async function setOnceDate(recurringId, orig, date) {
  const r = await db.recurring.get(recurringId);
  if (!r) return;
  const moved = { ...(r.moved || {}) };
  if (!date || date === orig) delete moved[orig]; else moved[orig] = date;
  await db.recurring.update(r.id, { moved });
}
/** "Every month" with a new date: the schedule moves to that day from this run on (see reanchor in cash.js). Returns
 *  the run's new key. */
export async function moveSchedule(recurringId, orig, date) {
  const { reanchor } = await import("./cash.js");
  const r = await db.recurring.get(recurringId);
  const a = r && reanchor(r, orig, date);
  if (!a) return orig;
  await db.recurring.update(r.id, { next: a.next, moved: a.moved, once: a.once, skip: a.skip });
  return a.key;
}
/** Drop one-off amounts for runs that have passed (they've been added as transactions by then), except runs moved to a
 *  later day that haven't come yet. */
function pruneOnce(once, moved = {}) {
  const t = today();
  return Object.fromEntries(Object.entries(once || {}).filter(([d]) => d >= t || moved[d]));
}

/** What's coming: the next of each repeating payment, plus anything you've added with a future date. */
export async function upcoming(limit = 5) {
  const { projectRecurring } = await import("./cash.js");
  const reps = (await db.recurring.orderBy("next").filter((r) => r.active).toArray()).map((r) => {
    // the next run that's still coming: skipped ones aren't, a moved one is on its new day (amount 0: not set yet)
    const run = (r.amount || r.saved) && r.next ? projectRecurring([r], today(), addPeriod(r.next, "year")).sort((a, b) => a.date.localeCompare(b.date))[0] : null;
    if (!run) return { ...r };
    return { ...r, next: run.date, ...(run.usual != null ? (r.saved ? { saved: run.saved, usual: r.saved } : { amount: run.amount, usual: r.amount }) : {}) };
  });
  const later = (await db.txns.where("date").above(today()).toArray()).map((t) => ({ ...t, next: t.date, scheduled: true }));
  // a repeating item whose next one is already there as a scheduled transaction shows once, as that transaction
  const has = (r) => later.some((t) => t.next === r.next && (t.recurringId === r.id || (!!r.fromCategory && t.categoryId === r.categoryId)));
  return [...reps.filter((r) => !has(r)), ...later].sort((a, b) => a.next.localeCompare(b.next)).slice(0, limit);
}

// ---- backup -----------------------------------------------------------------------------------------------------
export async function exportAll() {
  const out = { app: "tally", version: 1, exportedAt: new Date().toISOString() };
  for (const t of ["accounts", "categories", "txns", "recurring", "rules", "kv", "goals"]) out[t] = await db[t].toArray();
  return out;
}

export async function importAll(data) {
  if (!data || data.app !== "tally") throw new Error("That file isn't a Tally backup.");
  const tables = ["accounts", "categories", "txns", "recurring", "rules", "kv", "goals"];   // a backup from before goals has none
  await db.transaction("rw", tables.map((t) => db[t]), async () => {
    for (const t of tables) { await db[t].clear(); if (Array.isArray(data[t])) await db[t].bulkAdd(data[t]); }
  });
}

export async function wipeAll() {
  await db.delete();
  await db.open();
}

// ---- demo data: a believable few months so the charts have something to say ----------------------------------------
export async function loadDemo() {
  const { categories, accounts } = await loadRefs();
  const by = Object.fromEntries(categories.map((c) => [c.name, c.id]));
  let acct = accounts[0]?.id;
  if (!acct) acct = await db.accounts.add({ name: "Everyday", emoji: "💳", color: "#3b82f6", type: "bank", opening: 0, archived: 0, createdAt: Date.now() });
  const savings = await db.accounts.add({ name: "Savings", emoji: "🏦", color: "#22c55e", type: "savings", opening: 850000, archived: 0, createdAt: Date.now() });
  const rnd = (a, b) => Math.round(a + Math.random() * (b - a));
  const pickOne = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const rows = [];
  const end = new Date();
  const start = new Date(end.getFullYear(), end.getMonth() - 5, 1);
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const day = iso(d), dom = d.getDate(), dow = d.getDay();
    const add = (cat, amount, payee) => rows.push({ date: day, amount, categoryId: by[cat], accountId: acct, payee, note: "", createdAt: Date.now(), updatedAt: Date.now() });
    if (dom === 1 || dom === 15) add("Income", 265000, "Salary");
    if (dom === 3) add("Home", -180000, "Rent");
    if (dom === 8) add("Bills", -rnd(9000, 16000), pickOne(["Energy Co", "Power & Gas"]));
    if (dom === 12) add("Bills", -7500, "Mobile + Internet");
    if (dom === 5) add("Subscriptions", -2299, "Netflix");
    if (dom === 9) add("Subscriptions", -1399, "Spotify");
    if (dow === 6 || dow === 2) add("Groceries", -rnd(4000, 14000), pickOne(["Woolworths", "Coles", "Aldi"]));
    if (Math.random() < 0.45) add("Eating out", -rnd(600, 5500), pickOne(["Corner Café", "Sushi Train", "Pizza Place", "Burger Bar", "Thai Express", "Uber Eats"]));
    if (Math.random() < 0.3) add("Transport", -rnd(400, 7000), pickOne(["Uber", "Fuel", "Parking", "Train"]));
    if (Math.random() < 0.12) add("Shopping", -rnd(1500, 16000), pickOne(["Kmart", "Amazon", "JB Hi-Fi", "Uniqlo"]));
    if (Math.random() < 0.06) add("Health", -rnd(1500, 9000), pickOne(["Chemist", "Physio", "Gym"]));
    if (Math.random() < 0.08) add("Fun", -rnd(1500, 9000), pickOne(["Cinema", "Concert", "Bowling", "Steam"]));
    if (Math.random() < 0.04) add("Side hustle", rnd(5000, 40000), pickOne(["Etsy payout", "Freelance job"]));
  }
  await db.txns.bulkAdd(rows);
  const next = (dom) => { const n = new Date(); n.setDate(dom); if (iso(n) <= today()) n.setMonth(n.getMonth() + 1); return iso(n); };
  await db.recurring.bulkAdd([
    { payee: "Rent", amount: -180000, categoryId: by.Home, accountId: acct, every: "month", next: next(3), active: 1 },
    { payee: "Netflix", amount: -2299, categoryId: by.Subscriptions, accountId: acct, every: "month", next: next(5), active: 1 },
    { payee: "Spotify", amount: -1399, categoryId: by.Subscriptions, accountId: acct, every: "month", next: next(9), active: 1 },
    { payee: "Mobile + Internet", amount: -7500, categoryId: by.Bills, accountId: acct, every: "month", next: next(12), active: 1 },
  ]);
  await db.categories.where("name").equals("Home").modify({ budget: 180000 });
  return { savings };
}
