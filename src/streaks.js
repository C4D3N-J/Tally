// No-spend days: days you didn't buy anything. Repeating payments (rent, subscriptions...) don't count as spending
// here, since they go out by themselves, and neither do saves or moving money between accounts. Only days up to
// today count, and today counts as no-spend until you spend something.
import { monthBounds, today, parseIso, iso } from "./fmt.js";

/** Is this transaction spending, for no-spend days? */
export const isSpend = (t) => t.amount < 0 && !t.recurringId && !t.transfer && !t.saved && !t.projected && !t.budget;

const nextDay = (s) => { const d = parseIso(s); d.setDate(d.getDate() + 1); return iso(d); };

/**
 * From every transaction: { current, best, since } streaks of no-spend days (current runs back from today; since:
 * the first day you have any transaction, as streaks only count from then), and `month(key)`, the days of one month
 * as [{ date, spent (cents), future }] with that month's count of no-spend days.
 */
export function noSpend(txns, now = today()) {
  const spent = new Map();
  let since = null;
  for (const t of txns) {
    if (t.date > now) continue;
    if (!since || t.date < since) since = t.date;
    if (isSpend(t)) spent.set(t.date, (spent.get(t.date) || 0) - t.amount);
  }
  let best = 0, run = 0, current = 0;
  if (since) {
    for (let d = since; d <= now; d = nextDay(d)) {
      run = spent.has(d) ? 0 : run + 1;
      if (run > best) best = run;
    }
    current = run;
  }
  const month = (key) => {
    const { days } = monthBounds(key);
    const list = Array.from({ length: days }, (_, i) => {
      const date = `${key}-${String(i + 1).padStart(2, "0")}`;
      return { date, spent: spent.get(date) || 0, future: date > now, before: !since || date < since };
    });
    const free = list.filter((d) => !d.future && !d.before && !d.spent).length;
    return { days: list, free, counted: list.filter((d) => !d.future && !d.before).length };
  };
  return { current, best, since, month };
}
