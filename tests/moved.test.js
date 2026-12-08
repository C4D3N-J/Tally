import { test } from "node:test";
import assert from "node:assert/strict";
import { projectRecurring, reanchor } from "../src/cash.js";

const base = { id: 3, active: 1, amount: -270700, every: "month", next: "2027-01-01", payee: "Medical Aid" };
const runs = (r, until = "2027-04-30") => projectRecurring([r], "2026-12-08", until).map((x) => [x.orig, x.date, x.amount]);

test("a run moved to another day, just this once", () => {
  assert.deepEqual(runs({ ...base, moved: { "2027-02-01": "2027-02-10" }, once: { "2027-02-01": -250000 } }), [
    ["2027-01-01", "2027-01-01", -270700], ["2027-02-01", "2027-02-10", -250000], ["2027-03-01", "2027-03-01", -270700], ["2027-04-01", "2027-04-01", -270700]]);
});

test("moved later than the next run, and moved into the range from after it", () => {
  // January's run was due already (next has moved on to Feb), but it was moved to 20 Jan: still expected
  assert.deepEqual(runs({ ...base, next: "2027-02-01", moved: { "2027-01-01": "2027-01-20" } }, "2027-02-28"), [["2027-02-01", "2027-02-01", -270700], ["2027-01-01", "2027-01-20", -270700]]);
  // May's run moved to 28 April shows up by the end of April
  assert.deepEqual(runs({ ...base, moved: { "2027-05-01": "2027-04-28" } }).at(-1), ["2027-05-01", "2027-04-28", -270700]);
  // added already on its new day
  assert.equal(runs({ ...base, moved: { "2027-02-01": "" } }).length, 3);
});

test("every month from a new date keeps the earlier runs where they were", () => {
  const r = { ...base, once: { "2027-01-01": -100000 }, skip: ["2027-04-01"] };
  const a = reanchor(r, "2027-02-01", "2027-02-15");
  assert.equal(a.next, "2027-01-15");
  assert.equal(a.key, "2027-02-15");
  assert.deepEqual(runs({ ...r, ...a }, "2027-05-31"), [
    ["2027-01-15", "2027-01-01", -100000], ["2027-02-15", "2027-02-15", -270700], ["2027-03-15", "2027-03-15", -270700], ["2027-05-15", "2027-05-15", -270700]]);
  assert.equal(reanchor(r, "2027-02-02", "2027-02-15"), null);
});
