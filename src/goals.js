// Savings goals: { id, name, emoji, color, target (cents), by ("YYYY-MM-DD" or ""), order, createdAt }.
// Saves count towards a goal through `goalId` (a save you add, or a repeating save, which passes it on to each one it
// adds). Taking money out of savings with a goal picked takes it off that goal.
import { addPeriod, today, parseIso } from "./fmt.js";
import { projectRecurring } from "./cash.js";

const monthsBetween = (a, b) => { const x = parseIso(a), y = parseIso(b); return (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth() + (y.getDate() >= x.getDate() ? 0 : -1); };

/**
 * Where each goal stands: { ...goal, saved, left, pct, done, eta, monthly, perMonthNeeded }.
 *   saved: put towards it so far (saves up to today); eta: the day the repeating saves towards it reach the target
 *   (null if they don't within five years, or there are none); monthly: those repeating saves, per month;
 *   perMonthNeeded: with a `by` date and the target not met, what it takes each month from now to make it.
 */
export function goalProgress(goals, txns, reps, now = today()) {
  return goals.map((g) => {
    const saved = txns.filter((t) => t.goalId === g.id && t.date <= now).reduce((s, t) => s + (t.saved || 0), 0);
    const left = Math.max(0, g.target - saved);
    const mine = reps.filter((r) => r.active && r.saved > 0 && r.goalId === g.id);
    let eta = null;
    if (left === 0) eta = now;
    else if (mine.length) {
      let sum = saved;
      for (const x of projectRecurring(mine, now, addPeriod(now, "year", 5)).filter((x) => x.date > now).sort((a, b) => a.date.localeCompare(b.date))) {
        sum += x.saved || 0;
        if (sum >= g.target) { eta = x.date; break; }
      }
    }
    const per = { week: 52 / 12, fortnight: 26 / 12, month: 1, quarter: 1 / 3, year: 1 / 12 };
    const monthly = Math.round(mine.reduce((s, r) => s + r.saved * (per[r.every] ?? 1), 0));
    const months = g.by && g.by > now ? Math.max(1, monthsBetween(now, g.by)) : 0;
    return { ...g, saved, left, pct: g.target ? Math.min(1, Math.max(0, saved / g.target)) : 0, done: left === 0 && g.target > 0, eta, monthly,
      perMonthNeeded: left && months ? Math.ceil(left / months) : 0, late: !!(g.by && eta && eta > g.by) };
  });
}
