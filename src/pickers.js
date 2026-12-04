// Themed stand-ins for the browser's own controls. Tally never shows a stock date picker, dropdown, suggestion list or
// search "x": they look like Android, not like the app. Instead:
//   <input type="date">   -> a button that opens the themed calendar sheet (datePicker)
//   <select>              -> a button that opens a themed list sheet (pickSheet)
//   <input type="search"> -> the browser's clear "x" hidden, a themed one added
//   <input inputmode="decimal"> (money) -> opens the calculator pad instead of the keyboard (amountpad.js)
// upgrade(root) swaps them in place, keeping name / class / data-* and a working `.value`, and fires "change" (or
// "input" for the clear button) like the original, so screens keep their usual code. Sheets and pages call it as they
// open; a MutationObserver catches anything added later.
import { sheet, icon, setSheetUpgrader } from "./ui.js";
import { esc, iso, parseIso, today } from "./fmt.js";
import { buzz, pop, live } from "./fx.js";
import { upgradeMoney } from "./amountpad.js";

// ---- the calendar ------------------------------------------------------------------------------------------------
const DOW = ["M", "T", "W", "T", "F", "S", "S"];
const monthTitle = (y, m) => new Date(y, m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
export const longDate = (s) => parseIso(s).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

function gridHtml(y, m, value, min, max) {
  const first = new Date(y, m, 1);
  const start = new Date(y, m, 1 - ((first.getDay() + 6) % 7));     // the Monday on or before the 1st
  const t = today();
  let cells = "";
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const k = iso(d), out = d.getMonth() !== m, off = (min && k < min) || (max && k > max);
    cells += `<button type="button" class="dp-day ${out ? "out" : ""} ${k === t ? "today" : ""} ${k === value ? "on" : ""}" data-day="${k}" ${off ? "disabled" : ""} style="--i:${i}">${d.getDate()}</button>`;
  }
  return cells;
}

/** The themed date picker. Resolves with "YYYY-MM-DD", or null if closed. */
export function datePicker({ value = today(), min = "", max = "", from = null, title = "Pick a date" } = {}) {
  const v = parseIso(value || today());
  let y = v.getFullYear(), m = v.getMonth();
  const t = today(), yd = iso(new Date(Date.now() - 864e5));
  const quick = [[t, "Today"], [yd, "Yesterday"]].filter(([k]) => (!min || k >= min) && (!max || k <= max));
  const s = sheet(`
    <div class="dp">
      <div class="dp-head">
        <button type="button" class="icon-btn sm" data-dp="-1" aria-label="Previous month">${icon("left")}</button>
        <b class="dp-title" aria-live="polite">${esc(monthTitle(y, m))}</b>
        <button type="button" class="icon-btn sm" data-dp="1" aria-label="Next month">${icon("right")}</button>
      </div>
      <div class="dp-dow">${DOW.map((d) => `<span>${d}</span>`).join("")}</div>
      <div class="dp-grid">${gridHtml(y, m, value, min, max)}</div>
      ${quick.length ? `<div class="dp-quick">${quick.map(([k, l]) => `<button type="button" class="chip ${k === value ? "on" : ""}" data-day="${k}">${l}</button>`).join("")}</div>` : ""}
    </div>`, { from, title });
  const el = s.el, grid = el.querySelector(".dp-grid"), head = el.querySelector(".dp-title");
  const go = (dir) => {
    m += dir; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; }
    head.textContent = monthTitle(y, m);
    grid.innerHTML = gridHtml(y, m, value, min, max);
    buzz.soft();
    if (live()) {
      grid.animate([{ transform: `translateX(${dir * 36}px) scale(.97,1.02)`, opacity: 0 }, { transform: "scale(1.01,.99)", opacity: 1, offset: .6 }, { transform: "none", opacity: 1 }],
        { duration: 380, easing: "cubic-bezier(.2,.9,.3,1.2)" });
      pop(head);
    }
  };
  el.addEventListener("click", (e) => {
    const nav = e.target.closest("[data-dp]");
    if (nav) return go(+nav.dataset.dp);
    const d = e.target.closest("[data-day]");
    if (!d || d.disabled) return;
    el.querySelectorAll(".dp-day.on, .dp-quick .on").forEach((x) => x.classList.remove("on"));
    d.classList.add("on"); pop(d); buzz.soft();
    setTimeout(() => s.close(d.dataset.day), live() ? 170 : 0);
  });
  // swipe the month sideways
  let sx = null, sy = 0;
  grid.addEventListener("pointerdown", (e) => { sx = e.clientX; sy = e.clientY; });
  grid.addEventListener("pointerup", (e) => {
    if (sx === null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  });
  return s.done.then((r) => r || null);
}

// ---- the list picker -----------------------------------------------------------------------------------------------
/** options: [{ value, label }]. Resolves with the picked value (a string), or null if closed. */
export function pickSheet({ options, value = "", title = "Choose", from = null } = {}) {
  const searchable = options.length > 12;
  const row = (o) => `<button type="button" class="pk-row ${o.value === value ? "on" : ""}" data-v="${esc(o.value)}"><span>${esc(o.label)}</span>${o.value === value ? icon("check") : ""}</button>`;
  const s = sheet(`
    ${searchable ? `<label class="field">${icon("search")}<input class="no-jelly" type="text" data-pk-q placeholder="Search" autocomplete="off" enterkeyhint="search"></label>` : ""}
    <div class="pk-list">${options.map(row).join("")}</div>`, { from, title, tall: options.length > 9 });
  const list = s.el.querySelector(".pk-list");
  s.el.querySelector("[data-pk-q]")?.addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    list.innerHTML = options.filter((o) => o.label.toLowerCase().includes(q)).map(row).join("") || `<p class="emoji-none">Nothing matches.</p>`;
  });
  list.addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]");
    if (!b) return;
    list.querySelectorAll(".pk-row.on").forEach((x) => x.classList.remove("on"));
    b.classList.add("on"); pop(b); buzz.soft();
    setTimeout(() => s.close(b.dataset.v), live() ? 150 : 0);
  });
  // scroll the current choice into view
  requestAnimationFrame(() => list.querySelector(".pk-row.on")?.scrollIntoView({ block: "center" }));
  return s.done.then((r) => (r == null ? null : r));
}

// ---- swapping them in --------------------------------------------------------------------------------------------
const optionsOf = new WeakMap();
const copyAttrs = (from, to, skip = []) => { for (const a of from.attributes) if (!skip.includes(a.name)) to.setAttribute(a.name, a.value); };
const fire = (el, type = "change") => el.dispatchEvent(new Event(type, { bubbles: true }));

/** Set a themed select's value from code (keeps its label in step). */
export function setSelect(btn, value) {
  btn.value = value;
  const o = (optionsOf.get(btn) || []).find((x) => x.value === String(value));
  const lab = btn.querySelector(".tsel-label");
  if (lab) lab.textContent = o ? o.label : "—";
}

function upgradeSelect(sel) {
  const options = [...sel.options].map((o) => ({ value: o.value, label: o.textContent.trim() }));
  const b = document.createElement("button");
  b.type = "button";
  copyAttrs(sel, b, ["class"]);
  b.className = sel.className + " tsel";
  b.innerHTML = `<span class="tsel-label"></span>${icon("down", "tsel-ic")}`;
  optionsOf.set(b, options);
  setSelect(b, sel.value);
  const title = sel.getAttribute("aria-label") || sel.closest("label")?.firstChild?.textContent?.trim() || "Choose";
  b.addEventListener("click", async (e) => {
    e.preventDefault();
    const v = await pickSheet({ options: optionsOf.get(b), value: b.value, title, from: b });
    if (v === null || v === b.value) return;
    setSelect(b, v); pop(b); fire(b);
  });
  sel.replaceWith(b);
}

function upgradeDate(inp) {
  const b = document.createElement("button");
  b.type = "button";
  copyAttrs(inp, b, ["type", "class"]);
  b.className = inp.className + " tdate";
  b.value = inp.value || today();
  const paint = () => { b.innerHTML = `<span>${esc(longDate(b.value))}</span>`; };
  paint();
  b.addEventListener("click", async (e) => {
    e.preventDefault();
    const v = await datePicker({ value: b.value, min: inp.min, max: inp.max, from: b, title: b.getAttribute("aria-label") || "Pick a date" });
    if (!v || v === b.value) return;
    b.value = v; paint(); pop(b); fire(b);
  });
  inp.replaceWith(b);
}

function upgradeSearch(inp) {
  inp.type = "text";
  inp.setAttribute("enterkeyhint", "search");
  inp.dataset.tsearch = "";
  const x = document.createElement("button");
  x.type = "button"; x.className = "tclear"; x.setAttribute("aria-label", "Clear"); x.innerHTML = icon("x");
  const sync = () => x.classList.toggle("on", !!inp.value);
  inp.addEventListener("input", sync);
  x.addEventListener("click", () => { inp.value = ""; sync(); fire(inp, "input"); inp.focus(); });
  inp.after(x); sync();
}

export function upgrade(root) {
  if (!root?.querySelectorAll) return;
  root.querySelectorAll("select").forEach(upgradeSelect);
  root.querySelectorAll('input[type="date"]').forEach(upgradeDate);
  root.querySelectorAll('input[type="search"]').forEach(upgradeSearch);
  root.querySelectorAll('input[inputmode="decimal"]').forEach(upgradeMoney);   // money: the calculator pad, not the keyboard
}

const UPGRADE = 'select, input[type="date"], input[type="search"], input[inputmode="decimal"]';
setSheetUpgrader(upgrade);
new MutationObserver((muts) => {
  for (const mu of muts) for (const n of mu.addedNodes) if (n.nodeType === 1) {
    if (n.matches?.(UPGRADE)) upgrade(n.parentNode);
    else if (n.querySelector?.(UPGRADE)) upgrade(n);
  }
}).observe(document.documentElement, { childList: true, subtree: true });
