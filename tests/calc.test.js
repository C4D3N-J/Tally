import { test } from "node:test";
import assert from "node:assert/strict";
import { press, evaluate, fromCents, pretty, hasOp } from "../src/calc.js";

const type = (keys, start = "") => keys.reduce((e, k) => press(e, k), start);

test("typing numbers", () => {
  assert.equal(type(["1", "2", ".", "5"]), "12.5");
  assert.equal(type([".", "5"]), "0.5");
  assert.equal(type(["0", "0", "7"]), "7");
  assert.equal(type(["1", ".", "2", "3", "4"]), "1.23");          // cents only
  assert.equal(type(["1", ".", "."]), "1.");
});

test("operators", () => {
  assert.equal(type(["+"]), "");                                    // nothing to add to yet
  assert.equal(type(["5", "+", "×"]), "5×");                        // swap operator
  assert.equal(type(["5", ".", "+"]), "5+");
});

test("evaluate with precedence", () => {
  assert.equal(evaluate("12.5+8"), 2050);
  assert.equal(evaluate("2+3×4"), 1400);
  assert.equal(evaluate("10−2.5×2"), 500);
  assert.equal(evaluate("100÷3"), 3333);
  assert.equal(evaluate("0.1+0.2"), 30);
  assert.equal(evaluate("5+"), 500);                                // trailing operator ignored
  assert.equal(evaluate("5÷0"), null);
  assert.equal(evaluate(""), null);
  assert.equal(evaluate("3−5"), -200);
});

test("equals collapses to the result", () => {
  assert.equal(type(["1", "2", "+", "8", ".", "5", "="]), "20.5");
  assert.equal(type(["5", "÷", "0", "="]), "5÷0");                  // can't: left alone
});

test("helpers", () => {
  assert.equal(fromCents(2050), "20.5");
  assert.equal(fromCents(2000), "20");
  assert.equal(fromCents(5), "0.05");
  assert.equal(pretty("1250.5+30"), "1,250.5 + 30");
  assert.equal(pretty(""), "0");
  assert.equal(hasOp("5+"), false);
  assert.equal(hasOp("5+2"), true);
});

import { pressAt, rebuild, prettyCaret } from "../src/calc.js";
test("cursor: typing in the middle", () => {
  assert.deepEqual(pressAt("1250", 1, "9"), { expr: "19250", pos: 2 });
  assert.deepEqual(pressAt("12+8", 2, "×"), null);                      // "12×+8" isn't valid
  assert.deepEqual(pressAt("12+8", 0, "5"), { expr: "512+8", pos: 1 });
  assert.equal(pressAt("12.34", 3, "5"), null);                         // a third decimal
  assert.deepEqual(pressAt("1234", 2, "."), { expr: "12.34", pos: 3 });
  assert.equal(pressAt("1234", 1, "."), null);                          // 1.234
  assert.equal(pressAt("50", 0, "0"), null);                            // leading zero
  assert.deepEqual(pressAt("12", 2, "3"), { expr: "123", pos: 3 });     // at the end: as before
});
test("cursor: deleting in the middle", () => {
  assert.deepEqual(pressAt("1250", 2, "del"), { expr: "150", pos: 1 });
  assert.deepEqual(pressAt("1.5", 1, "del"), { expr: "0.5", pos: 1 });
  assert.equal(pressAt("125", 0, "del"), null);
  assert.deepEqual(pressAt("12+8", 3, "del"), { expr: "128", pos: 2 });
  assert.equal(rebuild("12+8"), "12+8");
});
test("cursor: caret in the pretty amount", () => {
  assert.equal(prettyCaret("12500", 2), '12<i class="caret"></i>,500');
  assert.equal(prettyCaret("1250", 4), "1,250");
  assert.equal(prettyCaret("12+8", 3), '12 +<i class="caret"></i> 8');
  assert.equal(prettyCaret("12", 0), '<i class="caret"></i>12');
  assert.equal(prettyCaret("12+8", 2), '12<i class="caret"></i> + 8');
});
