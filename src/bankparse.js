// Reading a bank's notification ("R450.00 paid from cheq a/c @ Woolworths. Avail R12 345.67") into a transaction to
// offer: { kind: "expense" | "income", amount (cents, > 0), payee, date }. A best guess you check before it's added
// (src/bank.js), so it leans on the patterns banks commonly use rather than knowing every bank.
import { iso } from "./fmt.js";

// money with a currency in front: R450.00, R 1 234,56, $45.20, £4.50, R-1,234.56
const MONEY = /(?<![A-Za-z])(R|ZAR|\$|USD|€|EUR|£|GBP)\s?-?\s?(\d{1,3}(?:[ ,.]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?!\d)/gi;
// a balance, a limit or a total: not the transaction's amount
const NOT_IT = /(bal(ance)?|avail(able)?|limit|total|outstanding|due)\W*$/i;
const IN = /\b(received|deposit(ed)?|credited|credit\b|refund(ed)?|reversal|incoming|inward|paid (to|into) (your|cheq|savings|sav|acc|a\/c)|into (your|acc|a\/c|cheq))/i;
const OUT = /\b(purchase|pur\b|spent|paid|debit(ed)?|withdrawal|payment|sent|card)/i;
const ACCOUNT = /^(your |the )?(cheq|cheque|savings?|sav|main|acc(ount)?|a\/c|card|credit card|debit card)\b/i;

function cents(raw) {
  let s = raw.replace(/\s/g, "");
  const dot = s.lastIndexOf("."), comma = s.lastIndexOf(",");
  if (dot > -1 && comma > -1) s = dot > comma ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  else if (comma > -1) s = /,\d{1,2}$/.test(s) ? s.replace(",", ".") : s.replace(/,/g, "");
  else if ((s.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(s)) s = s.replace(/\./g, "");
  const v = Math.round(parseFloat(s) * 100);
  return Number.isFinite(v) ? v : 0;
}

const tidy = (s) => {
  let t = s.replace(/^(ref(erence)?\s*[:.-]?\s*)/i, "").replace(/\s+/g, " ").replace(/[\s:;,.-]+$/, "").trim();
  if (t === t.toUpperCase() && /[A-Z]/.test(t)) t = t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return t.slice(0, 40);
};

function payeeOf(text, kind) {
  const stop = String.raw`(?=\s+(?:on|for|from|using|with|via|ref)\b|\s+\d{1,2}[A-Za-z]{3}\b|[.,;\n]|$)`;
  const tries = [
    /@\s*([^.,;\n]+?)(?=[.,;\n]|\s+\d{1,2}[A-Za-z]{3}\b|$)/,   // FNB: "@ Woolworths"
    new RegExp(String.raw`\bref(?:erence)?\s*[:.-]\s*([^.,;\n]+?)${stop}`, "i"),
    new RegExp(String.raw`\bat\s+([A-Za-z0-9][^.,;\n]*?)${stop}`, "i"),
    kind === "income" ? new RegExp(String.raw`\bfrom\s+([A-Za-z][^.,;\n]*?)${stop}`, "i") : new RegExp(String.raw`\bto\s+([A-Za-z][^.,;\n]*?)${stop}`, "i"),
    /\d{2}\/\d{2}\/\d{2,4},?\s+([A-Z][A-Z0-9 &'*-]{2,}?)(?=,|\s+R-?\d|$)/,   // Absa: "09/12/26 CHECKERS HYPER,"
  ];
  for (const re of tries) {
    const m = re.exec(text);
    if (m && m[1] && !ACCOUNT.test(m[1].trim()) && /[A-Za-z]{2}/.test(m[1])) return tidy(m[1]);
  }
  return "";
}

/** { text, title, at } from the phone -> { kind, amount, payee, date }, or null when there's no amount in it. */
export function parseAlert({ text = "", title = "", at = Date.now() }) {
  const all = `${title ? title + ". " : ""}${text}`;
  let amount = 0;
  for (const m of all.matchAll(MONEY)) {
    if (NOT_IT.test(all.slice(Math.max(0, m.index - 18), m.index))) continue;
    amount = cents(m[2]);
    if (amount) break;
  }
  if (!amount) return null;
  const kind = IN.test(all) && !/\bpaid from\b/i.test(all) ? "income" : "expense";
  return { kind, amount, payee: payeeOf(text, kind) || payeeOf(all, kind), date: iso(new Date(at)) };
}

// banks, card and payment apps, for "Suggested" when you pick which apps to listen to
const BANKISH = /bank|fnb|absa|capitec|nedbank|standard ?bank|sbsa|investec|discovery|tyme|african ?bank|old ?mutual|revolut|wise|paypal|monzo|starling|chase|barclays|hsbc|lloyds|natwest|santander|wells|citi|amex|american express|visa|mastercard|cash ?app|venmo|zelle|n26|bunq|ing\b|commbank|westpac|anz|nab\b|kotak|hdfc|icici|sbi\b|axis|payoneer|curve|zapper|snapscan|money|wallet|pay\b|card/i;
export const looksLikeBank = (a) => BANKISH.test(`${a.name} ${a.id}`);
