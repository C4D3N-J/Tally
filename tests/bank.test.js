import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAlert, looksLikeBank } from "../src/bankparse.js";

const at = new Date(2026, 11, 9, 14, 2).getTime();
const p = (text, title = "") => { const r = parseAlert({ text, title, at }); return r && [r.kind, r.amount, r.payee]; };

test("card purchases: amount, merchant, and not the balance", () => {
  assert.deepEqual(p("FNB :-) R450.00 paid from cheq a/c..123456 @ Woolworths Sandton. Avail R12 345.67. 9Dec 14:02"), ["expense", 45000, "Woolworths Sandton"]);
  assert.deepEqual(p("Capitec: Purchase R450.00 at WOOLWORTHS SANDTON from Main acc. Available bal R12 345.67"), ["expense", 45000, "Woolworths Sandton"]);
  assert.deepEqual(p("Purchase at CHECKERS for R1,234.56 on 09/12/26 from card ...1234. Avail bal R5,000.00"), ["expense", 123456, "Checkers"]);
  assert.deepEqual(p("Absa: CHEQ1234, Pur, 09/12/26 CHECKERS HYPER, R-1,234.56, Total Avail Bal R5,000.00."), ["expense", 123456, "Checkers Hyper"]);
  assert.deepEqual(p("You spent $45.20 at Starbucks"), ["expense", 4520, "Starbucks"]);
  assert.deepEqual(p("Paid £4.50 at Pret A Manger"), ["expense", 450, "Pret A Manger"]);
});

test("money coming in", () => {
  assert.deepEqual(p("You received $100.00 from Jane Smith"), ["income", 10000, "Jane Smith"]);
  assert.deepEqual(p("FNB :-) R2,500.00 paid to cheq a/c..123456 @ Ref:Salary Dec. 9Dec 08:00"), ["income", 250000, "Salary Dec"]);
  assert.deepEqual(p("Nedbank: R1 200,00 deposited into acc ..9876. Ref: ACME PAYROLL"), ["income", 120000, "Acme Payroll"]);
});

test("the date is the alert's day; no amount, no transaction", () => {
  assert.equal(parseAlert({ text: "You spent R10 at Spar", at }).date, "2026-12-09");
  assert.equal(parseAlert({ text: "Your statement is ready to view", at }), null);
  assert.equal(parseAlert({ text: "Your OTP is 123456. Do not share it", at }), null);
});

test("bank apps are suggested first", () => {
  assert.equal(looksLikeBank({ id: "za.co.fnb.connect.itt", name: "FNB" }), true);
  assert.equal(looksLikeBank({ id: "com.revolut.revolut", name: "Revolut" }), true);
  assert.equal(looksLikeBank({ id: "com.whatsapp", name: "WhatsApp" }), false);
});
