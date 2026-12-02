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
