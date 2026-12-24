// The amount keypad, everywhere. Money is always typed on the same calculator as the add screen (7 8 9 ÷ ... = +), never
// on the phone's keyboard:
//   padHtml() + wirePad()  - the big amount and the keypad, inside a sheet of your own (the budget editor uses this);
//   amountSheet()          - a sheet with just the pad and Done, resolving with whole cents;
//   upgradeMoney(input)    - turns any money <input inputmode="decimal"> into a field that opens amountSheet when
//                            tapped (pickers.upgrade() does this for every sheet and page, so new fields get it too).
// The add screen (views/entry.js) has its own copy with the note button and Expense/Income colours.
import { sheet, icon } from "./ui.js";
import { esc, money, currencySymbol } from "./fmt.js";
import { press, pressAt, prettyCaret, evaluate, hasOp, pretty, fromCents } from "./calc.js";
import { buzz, pop, shake, sparksAt } from "./fx.js";

/**
 * Slide sideways on the amount or the keypad to move the cursor, like sliding on a keyboard's space bar. A tap on a
 * key still types it; a sideways slide (not up and down) moves the cursor a character per step instead, and the key
 * you started on isn't typed. move(steps) moves it (negative = left); onSlide(on) runs as a slide starts and ends.
 */
export function slideCursor(zones, { move, onSlide }) {
  const STEP = 16;
  let sx = 0, sy = 0, lx = 0, id = null, sliding = false, swallow = false;
  const down = (e) => { if (id !== null) return; id = e.pointerId; sx = lx = e.clientX; sy = e.clientY; sliding = false; };
  const moveH = (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!sliding) {
      if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      sliding = true; lx = sx; onSlide?.(true);
      try { e.currentTarget.setPointerCapture(id); } catch { /* the pointer is already gone */ }
    }
    const n = Math.trunc((e.clientX - lx) / STEP);
    if (n) { lx += n * STEP; move(n); }
  };
  const up = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    if (sliding) { sliding = false; swallow = true; setTimeout(() => (swallow = false), 350); onSlide?.(false); }
  };
  for (const z of zones) {
    if (!z) continue;
    z.style.touchAction = "pan-y";   // sideways moves come to us, not the page
    z.addEventListener("pointerdown", down);
    z.addEventListener("pointermove", moveH);
    z.addEventListener("pointerup", up);
    z.addEventListener("pointercancel", up);
    // the lift-off after a slide isn't a key press
    z.addEventListener("click", (e) => { if (swallow) { swallow = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  }
}

const KEYS = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", ".", "0", "=", "+"];
const LABEL = { "÷": "divide", "×": "times", "−": "minus", "+": "plus", "=": "equals" };

export function padHtml() {
  return `<div class="amount-wrap pad-wrap">
      <div class="amount" aria-live="polite"><span class="amount-cur">${esc(currencySymbol())}</span><span class="amount-num"></span></div>
      <button type="button" class="icon-btn amount-del no-buzz" data-pad-del aria-label="Delete (hold to clear)">${icon("backspace")}</button>
      <div class="amount-calc" aria-live="polite"></div>
    </div>
    <div class="keypad">${KEYS.map((k) => `<button type="button" class="key no-buzz ${"÷×−+".includes(k) ? "key-op" : k === "=" ? "key-eq" : ""}" data-pad-key="${k}" aria-label="${LABEL[k] || k}">${k}</button>`).join("")}</div>`;
}

/**
 * Wire the pad inside `el`. cents: the starting amount (0 or null for empty). minCents: the smallest allowed result
 * (0, or 1 when it has to be above zero). onChange(cents|null) runs after each key.
 * Returns { cents(), set(cents), valid() }.
 */
export function wirePad(el, cents, { minCents = 0, onChange } = {}) {
  let expr = cents ? fromCents(Math.abs(cents)) : "";
  let pos = null, sliding = false;   // the cursor: null = at the end
  const at = () => (pos == null || pos > expr.length ? expr.length : pos);
  const amt = el.querySelector(".pad-wrap .amount"), num = amt.querySelector(".amount-num");
  const calcEl = el.querySelector(".pad-wrap .amount-calc"), eq = el.querySelector(".keypad .key-eq");
  const fit = () => {
    num.style.fontSize = "";
    const cs = getComputedStyle(amt);
    const room = amt.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - amt.querySelector(".amount-cur").offsetWidth - parseFloat(cs.columnGap || 0) - 2;
    const w = num.scrollWidth;
    if (room > 0 && w > room) num.style.fontSize = Math.max(14, Math.floor(parseFloat(getComputedStyle(num).fontSize) * room / w)) + "px";
  };
  const paint = (bump) => {
    const sum = hasOp(expr), c = evaluate(expr);
    num.innerHTML = prettyCaret(expr, at(), sliding);
    amt.classList.toggle("is-zero", !expr);
    amt.classList.toggle("is-expr", sum);
    fit();
    calcEl.textContent = !sum ? "" : c === null ? "Can't divide by zero" : c < minCents ? `= ${money(c)} (${minCents > 0 ? "needs to be above zero" : "can't be below zero"})` : `= ${money(c)}`;
    eq?.classList.toggle("ready", sum);
    if (bump) pop(num);
    onChange?.(c);
  };
  el.querySelector(".keypad").addEventListener("click", (e) => {
    const k = e.target.closest("[data-pad-key]")?.dataset.padKey;
    if (!k) return;
    buzz.tap();
    const before = expr, r = pressAt(expr, at(), k);
    if (!r) { if ((k === "=" && hasOp(before)) || at() < expr.length) shake(amt); return; }
    expr = r.expr; pos = r.pos >= expr.length ? null : r.pos;
    paint(k !== "=");
    if (k === "=") { pop(amt); sparksAt(num, "var(--au-c3)", 10); }
  });
  // backspace beside the amount: tap to delete one, hold to clear
  const del = el.querySelector("[data-pad-del]");
  let hold = null;
  del.addEventListener("pointerdown", () => { hold = setTimeout(() => { hold = "fired"; if (expr) { expr = ""; pos = null; buzz.thud(); paint(); shake(amt); } }, 450); });
  const stop = () => { if (hold !== "fired") clearTimeout(hold); };
  del.addEventListener("pointerup", stop);
  del.addEventListener("pointerleave", stop);
  del.addEventListener("click", () => {
    if (hold === "fired") { hold = null; return; }
    hold = null;
    const r = pressAt(expr, at(), "del");
    if (!r) { if (expr) shake(amt); return; }
    buzz.tap(); expr = r.expr; pos = r.pos >= expr.length ? null : r.pos; paint();
  });
  slideCursor([amt, el.querySelector(".keypad")], {
    move: (n) => { const p = Math.max(0, Math.min(expr.length, at() + n)); if (p !== at()) { pos = p; buzz.tap(); paint(); } },
    onSlide: (on) => { sliding = on; amt.classList.toggle("sliding", on); if (!on && at() >= expr.length) pos = null; paint(); },
  });
  requestAnimationFrame(() => paint());
  return {
    cents: () => (expr ? evaluate(expr) : null),
    set: (c) => { expr = c ? fromCents(Math.abs(c)) : ""; pos = null; paint(true); },
    valid: () => { const c = expr ? evaluate(expr) : null; return c !== null && c >= minCents; },
    shake: () => shake(amt),
  };
}

/** Just the pad, in a sheet. Resolves with whole cents, or null if closed. */
export function amountSheet({ value = null, title = "Amount", from = null, minCents = 0 } = {}) {
  const s = sheet(`${padHtml()}<div class="entry-actions"><button type="button" class="btn btn-primary btn-big grow" data-pad-done>Done</button></div>`, { from, title });
  const pad = wirePad(s.el, value, { minCents });
  s.el.querySelector("[data-pad-done]").addEventListener("click", () => {
    if (!pad.valid()) { pad.shake(); buzz.thud?.(); return; }
    buzz.ok(); s.close(pad.cents());
  });
  return s.done.then((r) => (typeof r === "number" ? r : null));
}

/** Make a money <input> open the pad instead of the keyboard. Keeps it an <input>, so its value and its "input" /
 *  "change" events work as before; the value is written as plain "1234.50". */
export function upgradeMoney(inp) {
  if (inp.dataset.pad !== undefined) return;
  inp.dataset.pad = "";
  inp.readOnly = true;
  inp.setAttribute("inputmode", "none");
  inp.classList.add("pad-input");
  let open = false, closedAt = 0;
  const go = async (e) => {
    e?.preventDefault();
    inp.blur();
    if (open || Date.now() - closedAt < 500) return;   // focus coming back as the pad closes
    open = true;
    const now = parseFloat((inp.value || "").replace(/[^\d.]/g, ""));
    const title = inp.getAttribute("aria-label") || inp.placeholder || "Amount";
    const c = await amountSheet({ value: Number.isFinite(now) ? Math.round(now * 100) : null, title, from: inp.closest(".field") || inp });
    open = false; closedAt = Date.now();
    if (c === null) return;
    inp.value = (c / 100).toFixed(2);
    pop(inp.closest(".field") || inp);
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    inp.dispatchEvent(new Event("change", { bubbles: true }));
  };
  inp.addEventListener("click", go);
  inp.addEventListener("focus", go);
}
