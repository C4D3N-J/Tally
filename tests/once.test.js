import { test } from "node:test";
import assert from "node:assert/strict";
import { projectRecurring } from "../src/cash.js";

test("a one-off amount changes only that month's run", () => {
  const r = { id: 7, active: 1, amount: -270700, every: "month", next: "2027-01-01", payee: "Medical Aid", once: { "2027-02-01": -250000 } };
  const runs = projectRecurring([r], "2026-12-08", "2027-03-31");
  assert.deepEqual(runs.map((x) => [x.date, x.amount, x.usual]), [
    ["2027-01-01", -270700, undefined], ["2027-02-01", -250000, -270700], ["2027-03-01", -270700, undefined],
  ]);
});

test("a repeating save can have its own amount for one month", () => {
  const r = { id: 8, active: 1, amount: 0, saved: 100000, kind: "save", every: "month", next: "2027-01-05", payee: "Savings", once: { "2027-01-05": 50000 } };
  const runs = projectRecurring([r], "2026-12-08", "2027-02-28");
  assert.deepEqual(runs.map((x) => [x.date, x.amount, x.saved, x.usual]), [["2027-01-05", 0, 50000, 100000], ["2027-02-05", 0, 100000, undefined]]);
});
