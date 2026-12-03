import { test } from "node:test";
import assert from "node:assert/strict";
import { cashTimeline, projectRecurring, dailyBalances, lowestFrom, dropPosted, summarizeMonth } from "../src/cash.js";

const t = (id, date, amount, extra = {}) => ({ id, date, amount, ...extra });

test("months carry the balance: start + income - spending = end", () => {
  const months = cashTimeline({
    opening: 100000,
    items: [t(1, "2026-11-23", 2000000), t(2, "2026-12-01", -500000), t(3, "2026-12-01", -20000), t(4, "2026-12-02", -5000)],
    toMonth: "2026-12",
  });
  assert.deepEqual(months.map((m) => m.key), ["2026-11", "2026-12"]);
  const [nov, dec] = months;
  assert.equal(nov.start, 100000);
  assert.equal(nov.end, 2100000);
  assert.equal(dec.start, 2100000);
  assert.equal(dec.spent, 525000);
  assert.equal(dec.end, 2100000 - 525000);
  // Dec 2nd: everything that came in, minus everything gone, at that point
  assert.equal(dec.days[0].end, 2100000 - 520000);
  assert.equal(dec.days[1].end, 2100000 - 525000);
  assert.deepEqual(dec.low, { date: "2026-12-02", bal: 1575000 });
});

test("empty months in between still appear and carry the balance", () => {
  const months = cashTimeline({ opening: 0, items: [t(1, "2026-09-10", 1000), t(2, "2026-12-01", -100)], toMonth: "2026-12" });
  assert.deepEqual(months.map((m) => [m.key, m.start, m.end]), [["2026-09", 0, 1000], ["2026-10", 1000, 1000], ["2026-11", 1000, 1000], ["2026-12", 1000, 900]]);
});

test("transfers move the balance but aren't income or spending", () => {
  const [m] = cashTimeline({ opening: 0, items: [t(1, "2026-12-05", -1000, { transfer: true }), t(2, "2026-12-05", 300)], toMonth: "2026-12" });
  assert.equal(m.spent, 0);
  assert.equal(m.income, 300);
  assert.equal(m.end, -700);
});

test("repeating payments are projected after today up to the horizon", () => {
  const reps = [
    { id: 1, active: 1, amount: -150000, every: "month", next: "2026-12-25", categoryId: 3, accountId: 1, payee: "Rent" },
    { id: 2, active: 1, amount: 2000000, every: "month", next: "2026-12-23", categoryId: 9, accountId: 1, payee: "Salary" },
    { id: 3, active: 0, amount: -999, every: "week", next: "2026-12-10", accountId: 1 },
    { id: 4, active: 1, amount: 0, every: "week", next: "2026-12-10", accountId: 1 },
  ];
  const p = projectRecurring(reps, "2026-12-03", "2027-01-31");
  assert.deepEqual(p.map((x) => [x.payee, x.date]).sort(), [["Rent", "2026-12-25"], ["Rent", "2027-01-25"], ["Salary", "2026-12-23"], ["Salary", "2027-01-23"]]);
  assert.ok(p.every((x) => x.projected));
});

test("daily balances and the lowest point ahead", () => {
  const months = cashTimeline({
    opening: 50000,
    items: [t(1, "2026-12-01", -20000), t(2, "2026-12-10", -25000, { projected: true }), t(3, "2026-12-23", 300000, { projected: true })],
    toMonth: "2026-12",
  });
  const daily = dailyBalances(months[0]);
  assert.equal(daily.length, 31);
  assert.equal(daily[0], 30000);
  assert.equal(daily[5], 30000);
  assert.equal(daily[9], 5000);
  assert.equal(daily[30], 305000);
  assert.deepEqual(lowestFrom(months, "2026-12-03"), { now: 30000, low: { date: "2026-12-10", bal: 5000 } });
});

test("an expected item already added ahead of time isn't counted twice", () => {
  // salary added ahead as "the 23 Jan one", then the schedule moved back to 23 Dec
  const reps = [{ id: 7, active: 1, amount: 923045, every: "month", next: "2026-12-23", categoryId: 20, accountId: 1, payee: "salary", fromCategory: 1 }];
  const txns = [{ id: 1, date: "2027-01-23", amount: 923045, categoryId: 20, accountId: 1 }];
  const p = dropPosted(projectRecurring(reps, "2026-12-03", "2027-01-31"), txns);
  assert.deepEqual(p.map((x) => x.date), ["2026-12-23"]);
});

test("summarizeMonth: a projected month's income, spending and categories come from its timeline items", () => {
  const [, jan] = cashTimeline({
    opening: 0,
    items: [t(1, "2026-12-25", 100000), t(2, "2027-01-02", -30000, { categoryId: 7, projected: true }), t(3, "2027-01-25", 900000, { categoryId: 1, projected: true }),
      t(4, "2027-01-10", -5000, { transfer: true })],
    toMonth: "2027-01",
  });
  const s = summarizeMonth(jan);
  assert.equal(s.income, 900000);
  assert.equal(s.spent, 30000);
  assert.equal(s.net, 870000);
  assert.equal(s.byCat[7], -30000);
  assert.equal(s.daily[1], 30000);
  assert.equal(s.days, 31);
});

test("saves never move the balance or count as income/spending, but are summed as saved", () => {
  const items = [
    { id: 1, date: "2026-12-01", amount: 806600 },
    { id: 2, date: "2026-12-02", amount: 0, kind: "save", saved: 200000 },
    { id: 3, date: "2026-12-03", amount: -5500 },
    { id: 4, date: "2026-12-04", amount: 0, kind: "save", saved: -50000 },
  ];
  const [m] = cashTimeline({ opening: 0, items, toMonth: "2026-12" });
  assert.equal(m.end, 806600 - 5500);
  assert.equal(m.income, 806600);
  assert.equal(m.spent, 5500);
  const s = summarizeMonth(m);
  assert.equal(s.saved, 150000);
  assert.equal(s.net, 806600 - 5500);
  assert.equal(Object.keys(s.byCat).length, 1);
});

test("a repeating save is projected with its saved amount and no cash effect", () => {
  const reps = [{ id: 9, active: 1, amount: 0, saved: 100000, kind: "save", every: "month", next: "2027-01-02", accountId: 1 }];
  const out = projectRecurring(reps, "2026-12-03", "2027-02-28");
  assert.deepEqual(out.map((x) => [x.date, x.amount, x.saved]), [["2027-01-02", 0, 100000], ["2027-02-02", 0, 100000]]);
});

test("months ahead spend each budget in full, less what's already going out in that category, spread evenly", async () => {
  const { projectBudgets } = await import("../src/cash.js");
  const cats = [{ id: 1, name: "Groceries", kind: "expense", budget: 60000 }, { id: 2, name: "Subs", kind: "expense", budget: 6000 },
    { id: 3, name: "Income", kind: "income", budget: 0 }];
  const items = [{ id: "p1", date: "2027-01-05", amount: -5500, categoryId: 2, projected: true }, { id: 7, date: "2026-12-02", amount: -9999, categoryId: 1 }];
  const out = projectBudgets(cats, items, "2026-12", "2027-01");
  const jan = out.filter((x) => x.date.startsWith("2027-01"));
  assert.equal(out.length, jan.length);   // nothing for this month
  const sum = (c) => jan.filter((x) => x.categoryId === c).reduce((s, x) => s - x.amount, 0);
  assert.equal(sum(1), 60000);
  assert.equal(sum(2), 500);              // R60 budget, R55 already repeating
  assert.equal(new Set(jan.filter((x) => x.categoryId === 1).map((x) => x.date)).size, 31);
  assert.ok(jan.every((x) => x.budget && x.projected));
});
