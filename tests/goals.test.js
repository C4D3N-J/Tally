import { test } from "node:test";
import assert from "node:assert/strict";
import { goalProgress } from "../src/goals.js";

const goal = { id: 1, name: "PS6", target: 1200000, by: "2027-06-01" };

test("a goal counts the saves towards it up to today, and repeating saves give the day it's reached", () => {
  const txns = [
    { goalId: 1, date: "2026-11-01", saved: 300000 }, { goalId: 1, date: "2026-12-01", saved: 100000 },
    { goalId: 1, date: "2026-12-05", saved: -50000 },   // taken back out
    { goalId: 2, date: "2026-12-01", saved: 999999 }, { goalId: 1, date: "2027-01-01", saved: 100000 },   // another goal; the future
  ];
  const reps = [{ id: 5, active: 1, saved: 200000, every: "month", next: "2027-01-01", goalId: 1 }];
  const [g] = goalProgress([goal], txns, reps, "2026-12-10");
  assert.equal(g.saved, 350000);
  assert.equal(g.left, 850000);
  assert.equal(g.eta, "2027-05-01");   // 350k + 200k a month: 1.15m by April, 1.35m by May
  assert.equal(g.monthly, 200000);
  assert.equal(g.late, false);
  assert.equal(g.perMonthNeeded, Math.ceil(850000 / 5));
});

test("no repeating saves: no date, but what it takes each month to make it by the date", () => {
  const [g] = goalProgress([goal], [], [], "2026-12-10");
  assert.equal(g.eta, null);
  assert.equal(g.perMonthNeeded, Math.ceil(1200000 / 5));
});

test("reached", () => {
  const [g] = goalProgress([goal], [{ goalId: 1, date: "2026-12-01", saved: 1300000 }], [], "2026-12-10");
  assert.deepEqual([g.done, g.pct, g.left], [true, 1, 0]);
});
