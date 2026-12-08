import { test } from "node:test";
import assert from "node:assert/strict";
import { testItems, affordTests, testsEnd } from "../src/cash.js";

// R1000 now, salary R5000 on the 25th of each month, rent R4000 on the 1st
const base = {
  opening: 100000, toMonth: "2027-03",
  items: [
    { id: 1, date: "2026-12-25", amount: 500000 }, { id: 2, date: "2027-01-01", amount: -400000 },
    { id: 3, date: "2027-01-25", amount: 500000 }, { id: 4, date: "2027-02-01", amount: -400000 },
    { id: 5, date: "2027-02-25", amount: 500000 }, { id: 6, date: "2027-03-01", amount: -400000 },
  ],
};

test("instalments make one payment a month", () => {
  const items = testItems([{ id: 1, name: "TV", amount: 50000, date: "2026-12-10", months: 3 }]);
  assert.deepEqual(items.map((x) => [x.date, x.amount, x.part]), [["2026-12-10", -50000, "1 of 3"], ["2027-01-10", -50000, "2 of 3"], ["2027-02-10", -50000, "3 of 3"]]);
  assert.equal(testsEnd([{ amount: 1, date: "2026-12-10", months: 3 }]), "2027-02");
});

test("a small purchase is affordable", () => {
  const r = affordTests(base, [{ id: 1, name: "Shoes", amount: 50000, date: "2026-12-10", months: 1 }], "2026-12-04");
  assert.equal(r.ok, true);
  assert.equal(r.low.bal, 50000);   // R1000 - R500 before pay day
});

test("too big now: fine once pay day covers the rent after it too", () => {
  const r = affordTests(base, [{ id: 1, name: "Phone", amount: 300000, date: "2026-12-10", months: 1 }], "2026-12-04");
  assert.equal(r.ok, false);
  assert.ok(r.low.bal < 0);
  // after the 25 Dec salary the 1 Jan rent would still take it below zero, so the first safe day is the next pay day
  assert.equal(r.earliest, "2027-01-25");
});

test("nothing would make it fit inside the projection", () => {
  const r = affordTests(base, [{ id: 1, name: "Car", amount: 9000000, date: "2026-12-10", months: 1 }], "2026-12-04");
  assert.equal(r.ok, false);
  assert.equal(r.earliest, null);
});

test("lowWith matches rebuilding the timeline", async () => {
  const { cashTimeline, lowestFrom, lowWith } = await import("../src/cash.js");
  const without = cashTimeline(base);
  const days = without.flatMap((m) => m.days);
  for (const shift of [0, 3, 17, 40]) {
    const extra = testItems([{ id: 1, name: "TV", amount: 300000, date: "2026-12-10", months: 3 }], shift);
    const slow = lowestFrom(cashTimeline({ ...base, items: [...base.items, ...extra] }), "2026-12-08").low.bal;
    assert.equal(lowWith(days, without[0].start, "2026-12-08", extra), slow);
  }
});
