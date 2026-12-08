// Money is stored as integer cents everywhere. Dates are local "YYYY-MM-DD" strings.

let currency = "USD";
let nf = null;
let nfWhole = null;

export const CURRENCIES = ["AUD", "USD", "GBP", "EUR", "NZD", "CAD", "INR", "JPY", "SGD", "ZAR"];

export function guessCurrency() {
  const lang = (navigator.language || "en-US").toUpperCase();
  const region = lang.split("-")[1] || "";
  const map = { AU: "AUD", US: "USD", GB: "GBP", NZ: "NZD", CA: "CAD", IN: "INR", JP: "JPY", SG: "SGD", ZA: "ZAR",
    IE: "EUR", DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR", NL: "EUR", PT: "EUR", AT: "EUR", BE: "EUR", FI: "EUR" };
  return map[region] || "USD";
}

export function setCurrency(code) {
  currency = code || "USD";
  nf = new Intl.NumberFormat(undefined, { style: "currency", currency });
  nfWhole = new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0, minimumFractionDigits: 0 });
}
setCurrency(currency);

export function getCurrency() { return currency; }

/** 123456 -> "$1,234.56" */
export function money(cents, { whole = false, sign = false } = {}) {
  const v = (cents || 0) / 100;
  const s = (whole ? nfWhole : nf).format(Math.abs(v));
  if (v < 0) return "−" + s;
  if (sign && v > 0) return "+" + s;
  return s;
}

/** Compact form for chart labels: $1.2k */
export function moneyShort(cents) {
  const v = Math.abs(cents || 0) / 100;
  const sym = nfWhole.formatToParts(0).find((p) => p.type === "currency")?.value || "$";
  if (v >= 1e6) return sym + (v / 1e6).toFixed(1).replace(/\.0$/, "") + "m";
  if (v >= 1e3) return sym + (v / 1e3).toFixed(1).replace(/\.0$/, "") + "k";
  return sym + Math.round(v);
}

/** How whole amounts are written (for the home-screen widget, which formats them itself): the symbol, the thousands
 *  separator, whether the symbol goes after the number, and what's between them. */
export function moneyLayout() {
  const parts = nfWhole.formatToParts(1234567);
  const i = parts.findIndex((p) => p.type === "currency"), n = parts.findIndex((p) => p.type === "integer");
  const between = parts.slice(Math.min(i, n) + 1, Math.max(i, n)).filter((p) => p.type === "literal").map((p) => p.value).join("");
  return { sym: parts[i]?.value || "$", group: parts.find((p) => p.type === "group")?.value ?? ",", symAfter: i > n, gap: between };
}

export function currencySymbol() {
  return nf.formatToParts(0).find((p) => p.type === "currency")?.value || "$";
}

// ---- dates ------------------------------------------------------------------------------------------------------
export function pad(n) { return String(n).padStart(2, "0"); }
export function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
export function today() { return iso(new Date()); }
export function parseIso(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
export function monthKey(s) { return s.slice(0, 7); }
export function thisMonth() { return today().slice(0, 7); }

export function monthBounds(key) {
  const [y, m] = key.split("-").map(Number);
  const start = new Date(y, m - 1, 1), end = new Date(y, m, 0);
  return { start: iso(start), end: iso(end), days: end.getDate() };
}
export function shiftMonth(key, delta) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return d.getFullYear() + "-" + pad(d.getMonth() + 1);
}
export function monthName(key, style = "long") {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1, 1);
  const name = d.toLocaleDateString(undefined, { month: style });
  return y === new Date().getFullYear() ? name : name + " " + y;
}

export function addPeriod(s, every, n = 1) {
  const d = parseIso(s);
  if (every === "week") d.setDate(d.getDate() + 7 * n);
  else if (every === "fortnight") d.setDate(d.getDate() + 14 * n);
  else if (every === "year") d.setFullYear(d.getFullYear() + n);
  else {
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
  }
  return iso(d);
}

export function dayLabel(s) {
  const t = today();
  if (s === t) return "Today";
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (s === iso(y)) return "Yesterday";
  const d = parseIso(s);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

export function shortDate(s) {
  return parseIso(s).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function daysUntil(s) {
  return Math.round((parseIso(s) - parseIso(today())) / 86400000);
}

// ---- html -------------------------------------------------------------------------------------------------------
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function esc(v) { return String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]); }

export function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Burning the midnight oil" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
