// Bank CSV import: parse, guess which column is which, read dates and amounts in the many shapes banks export.
// Pure functions only (no DOM, no database), so tests/csv.test.js can run them under Node.

/** Split CSV text into rows of cells. Handles quotes, escaped quotes, CRLF and , ; or tab separators. */
export function parseCSV(text) {
  text = String(text || "").replace(/^﻿/, "");
  const delim = sniffDelimiter(text);
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row.map((x) => x.trim()));
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row.map((x) => x.trim()));
  return rows;
}

function sniffDelimiter(text) {
  const sample = text.split(/\r?\n/).slice(0, 8).join("\n");
  let best = ",", n = -1;
  for (const d of [",", ";", "\t", "|"]) {
    let count = 0, q = false;
    for (const c of sample) { if (c === '"') q = !q; else if (!q && c === d) count++; }
    if (count > n) { n = count; best = d; }
  }
  return best;
}

// ---- amounts ----------------------------------------------------------------------------------------------------
/** "$1,234.56" "-12.00" "(12.00)" "12.00 CR" "1.234,56" "12.00-" -> cents (integer) or null */
export function parseAmount(raw) {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/\bDR\b|\bDEBIT\b/i.test(s)) neg = true;
  s = s.replace(/\b(CR|DR|CREDIT|DEBIT)\b/gi, "");
  if (/-\s*$/.test(s)) { neg = true; s = s.replace(/-\s*$/, ""); }
  if (/^\s*[-−–]/.test(s) || /[-−–]\s*[^\d\s.,]*\s*\d/.test(s.slice(0, 4))) neg = true;
  s = s.replace(/[^\d.,]/g, "");
  if (!s || !/\d/.test(s)) return null;
  const lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
  if (lastComma > lastDot) {
    // "1.234,56" or "12,50" -> comma is the decimal mark if followed by 1-2 digits
    const tail = s.length - lastComma - 1;
    s = tail > 0 && tail <= 2 ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else s = s.replace(/,/g, "");
  const v = Number(s);
  if (!isFinite(v)) return null;
  const cents = Math.round(v * 100);
  return neg ? -cents : cents;
}

// ---- dates ------------------------------------------------------------------------------------------------------
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

/** Which way round are numeric dates in this column? Looks for a first or second part over 12. */
export function guessDateOrder(values) {
  let dmy = 0, mdy = 0;
  for (const v of values) {
    const m = String(v).trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
    if (!m) continue;
    if (+m[1] > 12) dmy++;
    if (+m[2] > 12) mdy++;
  }
  if (mdy > dmy) return "mdy";
  if (dmy > mdy) return "dmy";
  // No evidence either way: follow the phone's locale. Only the US (and a few others) put the month first.
  const lang = (typeof navigator !== "undefined" && navigator.language) || "en-AU";
  return /^en-US|^en-PH|^es-US/i.test(lang) ? "mdy" : "dmy";
}

/** -> "YYYY-MM-DD" or null */
export function parseDate(raw, order = "dmy") {
  const s = String(raw || "").trim();
  if (!s) return null;
  let y, m, d, x;
  if ((x = s.match(/^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})/))) { y = +x[1]; m = +x[2]; d = +x[3]; }
  else if ((x = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/))) {
    y = +x[3]; if (y < 100) y += 2000;
    if (order === "mdy") { m = +x[1]; d = +x[2]; } else { d = +x[1]; m = +x[2]; }
  } else if ((x = s.match(/^(\d{1,2})[\s\-\/]+([A-Za-z]{3,9})[\s\-\/,]+(\d{2,4})/))) {
    d = +x[1]; m = MONTHS[x[2].toLowerCase().slice(0, 4)] || MONTHS[x[2].toLowerCase().slice(0, 3)]; y = +x[3]; if (y < 100) y += 2000;
  } else if ((x = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/))) {
    m = MONTHS[x[1].toLowerCase().slice(0, 3)]; d = +x[2]; y = +x[3];
  } else if ((x = s.match(/^(\d{4})(\d{2})(\d{2})$/))) { y = +x[1]; m = +x[2]; d = +x[3]; }
  else return null;
  if (!m || m < 1 || m > 12 || d < 1 || d > 31 || y < 1970 || y > 2100) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getMonth() !== m - 1) return null;
  return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
}

// ---- columns ----------------------------------------------------------------------------------------------------
const H = {
  date: /^(transaction |posted |posting |value |trans\.? )?date|^when$|^time$/i,
  desc: /desc|payee|merchant|narrat|details|memo|particular|reference|name|transaction$|^item/i,
  amount: /^amount|^value$|^amt|amount \(|^sum$|^total$/i,
  debit: /debit|withdraw|money out|paid out|^out$|spent|outflow/i,
  credit: /credit|deposit|money in|paid in|^in$|received|inflow/i,
  balance: /balance/i,
};

/**
 * Guess the column mapping. Returns { hasHeader, date, desc, amount, debit, credit } as column indexes (or -1).
 * Works with or without a header row: falls back to what the values look like.
 */
export function detectColumns(rows) {
  const first = rows[0] || [];
  const looksLikeData = first.some((c) => parseDate(c)) && first.some((c) => parseAmount(c) !== null && /\d[.,]\d{2}\b/.test(c));
  const hasHeader = !looksLikeData;
  const body = (hasHeader ? rows.slice(1) : rows).slice(0, 40);
  const cols = Math.max(...rows.map((r) => r.length));
  const pick = { hasHeader, date: -1, desc: -1, amount: -1, debit: -1, credit: -1 };
  if (hasHeader) {
    first.forEach((h, i) => {
      if (pick.date < 0 && H.date.test(h)) pick.date = i;
      else if (H.balance.test(h)) return;
      else if (pick.debit < 0 && H.debit.test(h) && !H.amount.test(h)) pick.debit = i;
      else if (pick.credit < 0 && H.credit.test(h) && !H.amount.test(h)) pick.credit = i;
      else if (pick.amount < 0 && H.amount.test(h)) pick.amount = i;
      else if (pick.desc < 0 && H.desc.test(h)) pick.desc = i;
    });
  }
  const score = (i, fn) => body.filter((r) => fn(r[i])).length / Math.max(1, body.length);
  if (pick.date < 0) {
    for (let i = 0; i < cols; i++) if (score(i, (v) => parseDate(v)) > 0.8) { pick.date = i; break; }
  }
  if (pick.amount < 0 && (pick.debit < 0 || pick.credit < 0)) {
    pick.debit = pick.debit >= 0 && pick.credit >= 0 ? pick.debit : -1;
    if (pick.debit < 0) pick.credit = -1;
    for (let i = 0; i < cols; i++) {
      if (i === pick.date || (hasHeader && H.balance.test(first[i] || ""))) continue;
      if (score(i, (v) => parseAmount(v) !== null && /\d[.,]\d{2}\b|^-?\d+$/.test(String(v).trim())) > 0.8) { pick.amount = i; break; }
    }
  }
  if (pick.desc < 0) {
    let best = -1, len = 0;
    for (let i = 0; i < cols; i++) {
      if ([pick.date, pick.amount, pick.debit, pick.credit].includes(i)) continue;
      const avg = body.reduce((a, r) => a + (/[a-z]/i.test(r[i] || "") ? (r[i] || "").length : 0), 0) / Math.max(1, body.length);
      if (avg > len) { len = avg; best = i; }
    }
    pick.desc = best;
  }
  return pick;
}

/** Turn rows + mapping into transactions { date, amount, payee, hash }. Rows that do not read are returned as skipped. */
export function toTransactions(rows, map, { invert = false } = {}) {
  const body = map.hasHeader ? rows.slice(1) : rows;
  const order = guessDateOrder(body.map((r) => r[map.date]));
  const out = [], skipped = [];
  for (const r of body) {
    const date = parseDate(r[map.date], order);
    let amount = null;
    if (map.amount >= 0) amount = parseAmount(r[map.amount]);
    else {
      const dr = parseAmount(r[map.debit]), cr = parseAmount(r[map.credit]);
      if (dr !== null && dr !== 0) amount = -Math.abs(dr);
      else if (cr !== null && cr !== 0) amount = Math.abs(cr);
      else if (dr === 0 || cr === 0) amount = 0;
    }
    if (!date || amount === null || amount === 0) { skipped.push(r); continue; }
    if (invert) amount = -amount;
    const payee = cleanPayee(r[map.desc] || "");
    out.push({ date, amount, payee, hash: hashTxn(date, amount, payee) });
  }
  return { txns: out, skipped, order };
}

/** Tidy bank noise: card numbers, long reference codes, repeated spaces, SHOUTING. */
export function cleanPayee(s) {
  let t = String(s).replace(/\s+/g, " ").trim();
  t = t.replace(/\b(card|crd)\s*x*\d{4}\b/gi, "").replace(/\bx{2,}\d{2,}\b/gi, "");
  t = t.replace(/\b(value date|eftpos|visa purchase|purchase|pos|debit card|card purchase)\b[:\s]*/gi, "");
  t = t.replace(/(^|\s)\d{3,}(?=\s|$)/g, " ").replace(/\s{2,}/g, " ").replace(/^[\s\-:]+|[\s\-:]+$/g, "");
  if (t && t === t.toUpperCase() && /[A-Z]{3}/.test(t)) {
    t = t.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }
  return t.slice(0, 80) || "Unknown";
}

export function hashTxn(date, amount, payee) {
  return date + "|" + amount + "|" + String(payee).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24);
}

// ---- auto categorising ------------------------------------------------------------------------------------------
// Keyed by default category name. Learned rules (from the person's own choices) always win over these.
export const KEYWORDS = {
  Groceries: ["woolworths", "coles", "aldi", "iga", "tesco", "sainsbury", "kroger", "safeway", "walmart", "costco", "whole foods", "trader joe", "lidl", "countdown", "grocer", "supermarket", "foodland", "harris farm"],
  "Eating out": ["mcdonald", "kfc", "domino", "pizza", "uber eats", "ubereats", "doordash", "deliveroo", "menulog", "cafe", "coffee", "starbucks", "restaurant", "burger", "sushi", "grill", "bar ", "pub", "bakery", "subway", "hungry jack", "nando", "guzman", "grilld"],
  Transport: ["coles express", "shell coles", "uber", "lyft", "didi", "ola ", "taxi", "shell", "bp ", "caltex", "ampol", "7-eleven", "fuel", "petrol", "parking", "toll", "linkt", "opal", "myki", "transit", "train", "metro", "go card", "translink", "rego"],
  Bills: ["electric", "energy", "agl", "origin", "water", "gas ", "telstra", "optus", "vodafone", "internet", "insurance", "council", "rates", "phone", "mobile", "nbn", "aussie broadband"],
  Subscriptions: ["netflix", "spotify", "disney", "stan ", "binge", "youtube", "apple.com", "icloud", "google one", "amazon prime", "prime video", "patreon", "xbox", "playstation", "steam", "chatgpt", "openai", "anthropic", "claude", "adobe", "microsoft"],
  Shopping: ["amazon", "ebay", "kmart", "target", "big w", "jb hi", "officeworks", "bunnings", "ikea", "myer", "david jones", "temu", "shein", "uniqlo", "h&m", "zara", "best buy", "harvey norman"],
  Health: ["chemist", "pharmacy", "priceline", "doctor", "medical", "dental", "dentist", "physio", "hospital", "medicare", "gym", "fitness", "optometrist"],
  Fun: ["cinema", "hoyts", "event cinemas", "ticketek", "ticketmaster", "concert", "bowling", "game", "museum", "zoo"],
  Home: ["rent", "mortgage", "real estate", "strata", "home loan"],
  Income: ["salary", "payroll", "wage", "pay ", "dividend", "interest", "refund", "transfer from"],
};

/**
 * Pick a category id for a payee. rules: [{ match, categoryId }], categories: [{ id, name, kind }].
 * Returns a category id or null.
 */
export function categorise(payee, amount, rules, categories) {
  const p = " " + String(payee).toLowerCase() + " ";
  const sorted = [...rules].sort((a, b) => b.match.length - a.match.length);
  for (const r of sorted) if (r.match && p.includes(r.match)) return r.categoryId;
  // The longest keyword wins, so "Shell Coles Express" is fuel, not groceries.
  const kind = amount > 0 ? "income" : "expense";
  let best = null, len = 0;
  for (const [name, words] of Object.entries(KEYWORDS)) {
    const cat = categories.find((c) => c.name === name);
    if (!cat || cat.kind !== kind) continue;
    for (const w of words) if (w.length > len && p.includes(w)) { best = cat.id; len = w.length; }
  }
  return best;
}

/** The part of a payee worth remembering as a rule: first two meaningful words, lower case. */
export function ruleKey(payee) {
  const words = String(payee).toLowerCase().replace(/[^a-z0-9& ]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !/^\d+$/.test(w));
  return words.slice(0, 2).join(" ");
}
