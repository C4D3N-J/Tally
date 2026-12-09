import { test } from "node:test";
import assert from "node:assert/strict";
import { noSpend } from "../src/streaks.js";

const t = (date, amount, more = {}) => ({ date, amount, ...more });

test("streaks count no-spend days; repeating payments, saves and income don't break them", () => {
  const txns = [
    t("2026-12-01", -5000), t("2026-12-02", 100000), t("2026-12-03", -270700, { recurringId: 4 }), t("2026-12-04", 0, { saved: 5000 }),
    t("2026-12-05", -1200), t("2026-12-09", -900), t("2026-12-20", -999),   // the 20th is in the future
  ];
  const s = noSpend(txns, "2026-12-12");
  assert.equal(s.best, 3);      // the 2nd to the 4th, and the 6th to the 8th
  assert.equal(s.current, 3);   // the 10th, 11th and today
  const m = s.month("2026-12");
  assert.equal(m.free, 9);      // 12 days so far; spending on the 1st, 5th and 9th
  assert.equal(m.counted, 12);
  assert.equal(m.days[19].future, true);
  assert.equal(m.days[0].spent, 5000);
});

test("no transactions: nothing to count", () => {
  const s = noSpend([], "2026-12-12");
  assert.deepEqual([s.current, s.best, s.month("2026-12").free], [0, 0, 0]);
});

test("spending today ends the streak", () => {
  assert.equal(noSpend([t("2026-12-01", -100), t("2026-12-12", -100)], "2026-12-12").current, 0);
});
