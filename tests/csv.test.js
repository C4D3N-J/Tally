import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCSV, parseAmount, parseDate, guessDateOrder, detectColumns, toTransactions, cleanPayee, categorise, ruleKey } from "../src/csv.js";

test("parseCSV: quotes, escaped quotes, CRLF, blank lines", () => {
  const rows = parseCSV('a,b,c\r\n"x, y","say ""hi""",3\r\n\r\n4,5,6');
  assert.deepEqual(rows, [["a", "b", "c"], ["x, y", 'say "hi"', "3"], ["4", "5", "6"]]);
});

test("parseCSV: semicolon and tab separators, BOM", () => {
  assert.deepEqual(parseCSV("﻿Date;Amount\n01/02/2026;-12,50"), [["Date", "Amount"], ["01/02/2026", "-12,50"]]);
  assert.deepEqual(parseCSV("a\tb\n1\t2"), [["a", "b"], ["1", "2"]]);
});

test("parseAmount: many shapes", () => {
  assert.equal(parseAmount("12.34"), 1234);
  assert.equal(parseAmount("-12.34"), -1234);
  assert.equal(parseAmount("$1,234.56"), 123456);
  assert.equal(parseAmount("-$1,234.56"), -123456);
  assert.equal(parseAmount("$-5.00"), -500);
  assert.equal(parseAmount("(45.00)"), -4500);
  assert.equal(parseAmount("45.00 DR"), -4500);
  assert.equal(parseAmount("45.00 CR"), 4500);
  assert.equal(parseAmount("12.00-"), -1200);
  assert.equal(parseAmount("1.234,56"), 123456);
  assert.equal(parseAmount("-12,50"), -1250);
  assert.equal(parseAmount("1,000"), 100000);
  assert.equal(parseAmount("−7.10"), -710);
  assert.equal(parseAmount(""), null);
  assert.equal(parseAmount("abc"), null);
});

test("parseDate: ISO, d/m/y, m/d/y, month names, compact", () => {
  assert.equal(parseDate("2026-03-05"), "2026-03-05");
  assert.equal(parseDate("05/03/2026", "dmy"), "2026-03-05");
  assert.equal(parseDate("03/05/2026", "mdy"), "2026-03-05");
  assert.equal(parseDate("5/3/26", "dmy"), "2026-03-05");
  assert.equal(parseDate("5 Mar 2026"), "2026-03-05");
  assert.equal(parseDate("05-Mar-2026"), "2026-03-05");
  assert.equal(parseDate("March 5, 2026"), "2026-03-05");
  assert.equal(parseDate("20260305"), "2026-03-05");
  assert.equal(parseDate("31/02/2026", "dmy"), null);
  assert.equal(parseDate("hello"), null);
});

test("guessDateOrder: finds evidence", () => {
  assert.equal(guessDateOrder(["01/02/2026", "25/02/2026"]), "dmy");
  assert.equal(guessDateOrder(["02/01/2026", "02/25/2026"]), "mdy");
});

test("detectColumns + toTransactions: single amount column with header", () => {
  const rows = parseCSV(`Date,Description,Amount,Balance
25/11/2026,WOOLWORTHS 1234 SYDNEY CARD xx1234,-84.20,1000.00
26/11/2026,SALARY ACME PTY LTD,3200.00,4200.00
27/11/2026,NETFLIX.COM,-22.99,4177.01`);
  const map = detectColumns(rows);
  assert.equal(map.hasHeader, true);
  assert.equal(map.date, 0);
  assert.equal(map.desc, 1);
  assert.equal(map.amount, 2);
  const { txns, skipped } = toTransactions(rows, map);
  assert.equal(skipped.length, 0);
  assert.deepEqual(txns.map((t) => [t.date, t.amount]), [["2026-11-25", -8420], ["2026-11-26", 320000], ["2026-11-27", -2299]]);
  assert.equal(txns[0].payee, "Woolworths Sydney");
});

test("detectColumns + toTransactions: debit and credit columns", () => {
  const rows = parseCSV(`Transaction Date,Narrative,Debit Amount,Credit Amount,Balance
2026-11-01,Coffee,4.50,,95.50
2026-11-02,Refund,,10.00,105.50`);
  const map = detectColumns(rows);
  assert.equal(map.debit, 2);
  assert.equal(map.credit, 3);
  assert.equal(map.amount, -1);
  const { txns } = toTransactions(rows, map);
  assert.deepEqual(txns.map((t) => t.amount), [-450, 1000]);
});

test("detectColumns: no header row", () => {
  const rows = parseCSV(`01/11/2026,"-12.00","Uber trip"
02/11/2026,"-30.50","Shell Coles Express"`);
  const map = detectColumns(rows);
  assert.equal(map.hasHeader, false);
  assert.equal(map.date, 0);
  assert.equal(map.amount, 1);
  assert.equal(map.desc, 2);
});

test("cleanPayee and ruleKey", () => {
  assert.equal(cleanPayee("VISA PURCHASE   UBER   *TRIP 123456789"), "Uber *Trip");
  assert.equal(ruleKey("Uber *Trip Help.Uber.Com"), "uber trip");
});

test("categorise: learned rules beat keywords; income vs expense", () => {
  const cats = [{ id: 1, name: "Groceries", kind: "expense" }, { id: 2, name: "Income", kind: "income" }, { id: 3, name: "Fun", kind: "expense" }];
  assert.equal(categorise("Woolworths Metro", -1000, [], cats), 1);
  assert.equal(categorise("Woolworths Metro", -1000, [{ match: "woolworths", categoryId: 3 }], cats), 3);
  assert.equal(categorise("Salary Acme", 500000, [], cats), 2);
  assert.equal(categorise("Mystery Shop", -100, [], cats), null);
  const withFuel = [...cats, { id: 4, name: "Transport", kind: "expense" }];
  assert.equal(categorise("Shell Coles Express", -7000, [], withFuel), 4);
});
