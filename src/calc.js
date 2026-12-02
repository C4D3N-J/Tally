// The calculator behind the amount keypad. The expression is a plain string like "12.5+8×3" (operators: + − × ÷).
// press() applies one key, evaluate() turns the expression into whole cents (× and ÷ before + and −).

export const OPS = ["+", "−", "×", "÷"];
const isOp = (c) => OPS.includes(c);
const MAX_LEN = 48;

/** The number being typed at the end of the expression ("" if it ends in an operator). */
function lastNumber(expr) {
  const m = expr.match(/[\d.]*$/);
  return m ? m[0] : "";
}

/** Apply one key: a digit, ".", an operator, "del", "clear" or "=". Returns the new expression. */
export function press(expr, key) {
  if (key === "clear") return "";
  if (key === "del") return expr.slice(0, -1);
  if (key === "=") {
    const c = evaluate(expr);
    return c === null ? expr : fromCents(c);
  }
  if (isOp(key)) {
    if (!expr) return expr;                                  // nothing to operate on yet
    if (expr.endsWith(".")) expr = expr.slice(0, -1);
    if (isOp(expr.at(-1))) return expr.slice(0, -1) + key;   // change your mind: swap the operator
    return expr.length >= MAX_LEN ? expr : expr + key;
  }
  if (expr.length >= MAX_LEN) return expr;
  const num = lastNumber(expr);
  if (key === ".") {
    if (num.includes(".")) return expr;
    return expr + (num === "" ? "0." : ".");
  }
  if (!/^\d$/.test(key)) return expr;
  const [int, dec] = num.split(".");
  if (dec !== undefined && dec.length >= 2) return expr;     // cents, no further
  if (dec === undefined && int.replace(/^0+/, "").length >= 9) return expr;
  if (num === "0") return expr.slice(0, -1) + key;           // no leading zeros
  return expr + key;
}

/** Whole cents, or null when there's nothing to work out (empty, or dividing by zero). A trailing operator is ignored. */
export function evaluate(expr) {
  let e = expr;
  while (e && (isOp(e.at(-1)) || e.endsWith("."))) e = e.slice(0, -1);
  if (!e) return null;
  const tokens = e.match(/\d+\.?\d*|\.\d+|[+−×÷]/g) || [];
  // first pass: × and ÷
  const terms = [parseFloat(tokens[0])], ops = [];
  for (let i = 1; i < tokens.length; i += 2) {
    const op = tokens[i], n = parseFloat(tokens[i + 1]);
    if (op === "×") terms[terms.length - 1] *= n;
    else if (op === "÷") { if (n === 0) return null; terms[terms.length - 1] /= n; }
    else { ops.push(op); terms.push(n); }
  }
  let total = terms[0];
  ops.forEach((op, i) => { total = op === "+" ? total + terms[i + 1] : total - terms[i + 1]; });
  if (!Number.isFinite(total)) return null;
  return Math.round(Number((total * 100).toPrecision(12)));
}

export const hasOp = (expr) => /[+−×÷]/.test(expr.replace(/[+−×÷]$/, ""));

/** Cents back to an expression: 2050 -> "20.5", 2000 -> "20", 5 -> "0.05". */
export function fromCents(c) {
  const neg = c < 0, a = Math.abs(c);
  const s = (a / 100).toFixed(2).replace(/\.?0+$/, "");
  return (neg ? "−" : "") + s;
}

/** For display: thousands separators on each number, spaces around operators. */
export function pretty(expr) {
  if (!expr) return "0";
  return expr.replace(/\d+(\.\d*)?/g, (n) => {
    const [i, d] = n.split(".");
    return Number(i).toLocaleString("en-US") + (d !== undefined ? "." + d : "");
  }).replace(/([+−×÷])/g, " $1 ").trim();
}
