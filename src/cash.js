// The cumulative cash timeline behind the cash report and the Insights balance chart.
// Starting from what the accounts opened with, it walks every transaction in date order and keeps a running balance,
// month by month and day by day. Repeating payments that haven't come due yet are added as "expected" items, so the
// days ahead show how low the balance will get before the next pay day.
// Pure functions (no database), so they can be tested in node.
import { addPeriod, monthBounds, shiftMonth } from "./fmt.js";

/** The expected future runs of each active repeating payment, after `after` and up to `until` (both "YYYY-MM-DD").
 *  Each run is keyed by its scheduled date (`orig`), which is what the one-off changes below are stored under:
 *  - r.skip: runs you skipped, or turned into a real transaction from Activity, are left out;
 *  - r.once ({ orig: cents }): its own amount (for a save, what's put away) for that run only; the item then carries
 *    `usual` (the normal amount);
 *  - r.moved ({ orig: "YYYY-MM-DD" }): that run happens on another day, just this once. "" means it has been added
 *    already on its new day. A run moved later than the next scheduled one still shows until it's added. */
export function projectRecurring(reps, after, until) {
  const out = [];
  for (const r of reps) {
    if (!r.active || !(r.amount || r.saved) || !r.next) continue;
    const moved = r.moved || {}, skip = r.skip || [];
    const usual = r.saved || r.amount;
    const add = (orig, at) => {
      if (at === "" || !(at > after) || at > until || skip.includes(orig)) return;
      const own = r.once?.[orig], v = own ?? usual;
      out.push({ id: `p${r.id}-${orig}`, date: at, orig, ...(at !== orig ? { movedFrom: orig } : {}), amount: r.saved ? 0 : v, ...(own != null ? { usual } : {}),
        categoryId: r.categoryId, accountId: r.accountId, payee: r.payee, recurringId: r.id, fromCategory: !!r.fromCategory, projected: true,
        ...(r.saved ? { kind: "save", saved: v, amount: 0 } : {}) });
    };
    // one period past `until`, so a run moved earlier into the range is still found
    const stop = addPeriod(until, r.every);
    let d = r.next, guard = 0;
    while (d <= stop && guard++ < 400) { add(d, moved[d] ?? d); d = addPeriod(d, r.every); }
    for (const [o, at] of Object.entries(moved)) if (o < r.next) add(o, at);   // moved later, past the schedule
  }
  return out;
}

/**
 * "Every month" with a new date: the schedule moves to the new day from run `orig` on. Runs before it keep their
 * dates, and one-off changes (amount, skip, a moved day) stay with the run they were made for. Returns
 * { next, moved, once, skip, key } (key: what `orig` is called from now on), or null if orig isn't a run of r.
 */
export function reanchor(r, orig, newDate) {
  const moved = r.moved || {}, once = r.once || {}, skip = r.skip || [];
  let k = 0, d = r.next;
  while (d < orig && k < 400) { d = addPeriod(d, r.every); k++; }
  if (d !== orig) return null;
  const next = addPeriod(newDate, r.every, -k);
  const out = { next, moved: {}, once: {}, skip: [], key: null };
  // anything from before the schedule (moved later, not added yet) stays as it is
  for (const [o, at] of Object.entries(moved)) if (o < r.next) out.moved[o] = at;
  for (const [o, v] of Object.entries(once)) if (o < r.next) out.once[o] = v;
  for (const o of skip) if (o < r.next) out.skip.push(o);
  const last = [...Object.keys(moved), ...Object.keys(once), ...skip, orig].sort().at(-1);
  let e = next, i = 0;
  for (d = r.next; i < 400 && (d <= last || i <= k); i++, d = addPeriod(d, r.every), e = addPeriod(e, r.every)) {
    const at = i < k ? moved[d] ?? d : i === k ? newDate : moved[d];
    if (at != null && at !== e) out.moved[e] = at;
    if (once[d] != null) out.once[e] = once[d];
    if (skip.includes(d)) out.skip.push(e);
    if (i === k) out.key = e;
  }
  return out;
}

/**
 * Months that are still to come assume every budget is spent in full (this month counts only what you've actually
 * spent). For each month after `afterMonth` up to `toMonth`, each budgeted expense category gets what's left of its
 * budget once its scheduled and repeating payments that month are taken off, spread evenly over the month's days
 * (cents left over go on the first days). Items are marked `budget: true` and `projected: true`.
 * categories: [{ id, name, kind, budget }]. items: transactions plus projected repeating items.
 */
export function projectBudgets(categories, items, afterMonth, toMonth) {
  const budgeted = categories.filter((c) => c.kind === "expense" && c.budget > 0);
  if (!budgeted.length) return [];
  const used = {};   // "YYYY-MM|categoryId" -> cents already going out in that category that month
  for (const t of items) {
    if (t.amount >= 0 || t.transfer || t.saved) continue;
    const k = t.date.slice(0, 7) + "|" + t.categoryId;
    used[k] = (used[k] || 0) - t.amount;
  }
  const out = [];
  for (let key = shiftMonth(afterMonth, 1); key <= toMonth; key = shiftMonth(key, 1)) {
    const { days } = monthBounds(key);
    for (const c of budgeted) {
      const left = Math.max(0, c.budget - (used[key + "|" + c.id] || 0));
      if (!left) continue;
      const per = Math.floor(left / days), extra = left - per * days;
      for (let d = 1; d <= days; d++) {
        const amt = per + (d <= extra ? 1 : 0);
        if (!amt) continue;
        const date = `${key}-${String(d).padStart(2, "0")}`;
        out.push({ id: `b${c.id}-${date}`, date, amount: -amt, categoryId: c.id, payee: c.name, projected: true, budget: true });
      }
    }
  }
  return out;
}

/** Leave out expected items that are already there as a transaction on the same day (one added ahead of time, e.g.
 *  "it's the 23 Jan one"), so they aren't counted twice. */
export function dropPosted(projected, txns) {
  const have = new Set();
  for (const t of txns) { have.add(`r${t.recurringId}|${t.date}`); have.add(`c${t.categoryId}|${t.date}`); }
  return projected.filter((p) => !have.has(`r${p.recurringId}|${p.date}`) && !(p.fromCategory && have.has(`c${p.categoryId}|${p.date}`)));
}

/**
 * Build the timeline. opening: cents the accounts started with. items: transactions plus projected items.
 * Returns months from the first item (or `fromMonth`) to `toMonth`, each:
 *   { key, start, income, spent, end, low: { date, bal } | null, days: [{ date, items, income, spent, end }] }
 * `start` is what you came into the month with, `end` what's left after its last day. Days list only days with items.
 * Transfers (t.transfer) move the balance but aren't counted as income or spending.
 */
export function cashTimeline({ opening = 0, items = [], toMonth, fromMonth }) {
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date) || (a.projected === b.projected ? 0 : a.projected ? 1 : -1) || String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
  const first = fromMonth || sorted[0]?.date.slice(0, 7) || toMonth;
  const last = [toMonth, sorted.at(-1)?.date.slice(0, 7)].filter(Boolean).sort().at(-1);
  const months = [];
  let bal = opening, i = 0;
  // anything before the first month (when fromMonth cuts the start) still counts towards the balance
  while (i < sorted.length && sorted[i].date.slice(0, 7) < first) bal += sorted[i++].amount;
  for (let key = first; key <= last; key = shiftMonth(key, 1)) {
    const { end: monthEnd } = monthBounds(key);
    const m = { key, start: bal, income: 0, spent: 0, end: bal, low: null, days: [] };
    while (i < sorted.length && sorted[i].date <= monthEnd) {
      const date = sorted[i].date;
      const day = { date, items: [], income: 0, spent: 0, end: 0 };
      while (i < sorted.length && sorted[i].date === date) {
        const t = sorted[i++];
        day.items.push(t);
        bal += t.amount;
        if (t.transfer || t.saved) continue;   // a save stays in your cash: amount 0, not income or spending
        if (t.amount > 0) day.income += t.amount; else day.spent -= t.amount;
      }
      day.end = bal;
      m.income += day.income; m.spent += day.spent;
      if (!m.low || bal < m.low.bal) m.low = { date, bal };
      m.days.push(day);
    }
    m.end = bal;
    months.push(m);
  }
  return months;
}

/** End-of-day balance for every day of one month of the timeline (days without items carry the balance forward). */
export function dailyBalances(month) {
  const { days } = monthBounds(month.key);
  const out = new Array(days);
  let bal = month.start, j = 0;
  for (let d = 1; d <= days; d++) {
    while (j < month.days.length && +month.days[j].date.slice(8) === d) bal = month.days[j++].end;
    out[d - 1] = bal;
  }
  return out;
}

/** The lowest end-of-day balance from `from` (inclusive) onwards, with its date; and the balance at the end of `from`. */
export function lowestFrom(months, from) {
  const days = months.flatMap((m) => m.days);
  let now = months[0]?.start ?? 0;
  for (const d of days) if (d.date <= from) now = d.end;
  let low = { date: from, bal: now };
  for (const d of days) if (d.date > from && d.end < low.bal) low = { date: d.date, bal: d.end };
  return { low, now };
}

/** A month summary (same shape as monthSummary in db.js) built from a timeline month's items, so a month that's
 *  still to come can show its expected income, spending and categories: what's scheduled plus repeating items. */
export function summarizeMonth(m) {
  const { days } = monthBounds(m.key);
  const list = m.days.flatMap((d) => d.items);
  let income = 0, spent = 0, saved = 0;
  const byCat = {};
  const daily = new Array(days).fill(0);
  for (const t of list) {
    if (t.saved || t.kind === "save") { saved += t.saved || 0; continue; }
    if (t.transfer) continue;
    if (t.amount > 0) income += t.amount;
    else { spent += -t.amount; daily[+t.date.slice(8) - 1] += -t.amount; }
    byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount;
  }
  return { key: m.key, list, income, spent, net: income - spent, saved, byCat, daily, days };
}

// ---- test purchases ("what if I bought this?") ---------------------------------------------------------------------
// A test purchase is never saved as a transaction. It's { id, name, amount (cents, > 0), date, months (1 = all at once,
// more = that many monthly instalments of `amount`) }. The cash report adds its payments to the timeline, marked
// `whatIf`, and asks: does the balance stay out of the red from today on?

/** The payments a set of test purchases would make, as timeline items. `shift` moves them all that many days later. */
export function testItems(tests, shift = 0) {
  const out = [];
  for (const t of tests) {
    const first = shift ? addDays(t.date, shift) : t.date;
    for (let k = 0; k < Math.max(1, t.months || 1); k++) {
      const date = k ? addPeriod(first, "month", k) : first;
      out.push({ id: `w${t.id}-${k}`, testId: t.id, date, amount: -Math.abs(t.amount), payee: t.name, categoryId: null,
        projected: true, whatIf: true, part: (t.months || 1) > 1 ? `${k + 1} of ${t.months}` : "" });
    }
  }
  return out;
}

/** The same number as lowestFrom(cashTimeline(base + extra), from).low.bal, from the base's days ({ date, end }, in
 *  order) and the extra items, without rebuilding the timeline. */
export function lowWith(baseDays, start, from, extra) {
  const ex = [...extra].sort((a, b) => a.date.localeCompare(b.date));
  let bal = start, add = 0, i = 0, j = 0, now = start, low = Infinity;
  while (i < baseDays.length || j < ex.length) {
    const d = j >= ex.length || (i < baseDays.length && baseDays[i].date <= ex[j].date) ? baseDays[i].date : ex[j].date;
    while (i < baseDays.length && baseDays[i].date === d) bal = baseDays[i++].end;
    while (j < ex.length && ex[j].date === d) add += ex[j++].amount;
    if (d <= from) now = bal + add; else low = Math.min(low, bal + add);
  }
  return Math.min(now, low);
}

const addDays = (s, n) => { const [y, m, d] = s.split("-").map(Number); const x = new Date(y, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };

/** The last month a test purchase pays in. */
export const testsEnd = (tests) => tests.map((t) => addPeriod(t.date, "month", Math.max(1, t.months || 1) - 1).slice(0, 7)).sort().at(-1);

/**
 * Can you afford them? Builds the timeline with and without the test purchases and compares the lowest balance from
 * `from` (today) on. It's affordable if the balance never goes below zero, or, when it's already expected to dip below
 * zero without them, never lower than that. If it isn't, looks for the first day they could be moved to (all of them
 * together, up to 6 months on) that would be affordable, staying inside the months the projection covers.
 * base: { opening, items, toMonth } from cashInputs.
 */
export function affordTests(base, tests, from) {
  const run = (shift) => cashTimeline({ opening: base.opening, items: [...base.items, ...testItems(tests, shift)], toMonth: base.toMonth });
  const without = cashTimeline(base);
  const baseLow = lowestFrom(without, from).low;
  const floor = Math.min(0, baseLow.bal);
  const months = run(0);
  const { low } = lowestFrom(months, from);
  const ok = low.bal >= floor;
  const endOf = (ms, key) => ms.find((m) => m.key === key)?.end;
  const lastKey = months.at(-1)?.key;
  let earliest = null;
  // the search tries up to 183 dates: each one walks the base days once with the moved payments merged in, rather than
  // rebuilding the whole timeline (six months of days and budget items) every time
  const baseDays = without.flatMap((m) => m.days), baseStart = without[0]?.start ?? base.opening;
  if (!ok) {
    for (let shift = 1; shift <= 183; shift++) {
      const moved = tests.map((t) => ({ ...t, date: addDays(t.date, shift) }));
      if (testsEnd(moved) > base.toMonth) break;   // past what the projection covers: can't tell
      if (lowWith(baseDays, baseStart, from, testItems(tests, shift)) >= floor) { earliest = addDays(tests.map((t) => t.date).sort()[0], shift); break; }
    }
  }
  return { months, ok, low, baseLow, floor, earliest, endWith: endOf(months, lastKey), endWithout: endOf(without, lastKey), lastKey };
}
