// Shared UI: icons, bottom sheets (bloom out of their button, drag down to dismiss), toasts with undo, confirm.
import { bloom, pour, buzz, live } from "./fx.js";
import { esc } from "./fmt.js";

// ---- icons (24px stroke icons, drawn to match) ------------------------------------------------------------------
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  pie: '<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  upload: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  wallet: '<path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15V7"/><circle cx="16" cy="14" r="1.2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  cloud: '<path d="M17.5 19H7a5 5 0 1 1 1.6-9.7A6 6 0 0 1 20 11a4 4 0 0 1-2.5 8z"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>',
  cal: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  palette: '<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2a10 10 0 0 0 0 20 2 2 0 0 0 2-2c0-.5-.2-1-.5-1.4-.3-.4-.5-.8-.5-1.3a2 2 0 0 1 2-2H17a5 5 0 0 0 5-5c0-4.4-4.5-8.3-10-8.3z"/>',
  bolt: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  backspace: '<path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/><path d="m18 9-6 6M12 9l6 6"/>',
  up: '<path d="m18 15-6-6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
  finger: '<path d="M6.5 5.8A8 8 0 0 1 20 11.5c0 1.6-.2 3.2-.6 4.7"/><path d="M4.3 9.2A8 8 0 0 0 4 11.5c0 2.6-.5 4.2-1 5.4"/><path d="M8.1 19.6c.9-1.7 1.4-4.4 1.4-8.1a2.5 2.5 0 0 1 5 0c0 3.3-.4 6.3-1.3 9"/><path d="M12 11.5c0 3.9-.6 7-1.9 9.6"/><path d="M17 13.6c-.1 2.4-.5 4.6-1.3 6.6"/><path d="M7 11.5a5 5 0 0 1 9.9-1"/>',
};
export function icon(name, cls = "") {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>`;
}

// ---- sheets -----------------------------------------------------------------------------------------------------
const stack = [];

/**
 * Open a bottom sheet. html is its body. from: the element that opened it (it blooms out of that).
 * Returns { el, close(result) , done: Promise }.
 */
// pickers.js registers itself here, so every sheet gets the themed date / list / search controls as it opens
let upgradeControls = () => {};
export function setSheetUpgrader(fn) { upgradeControls = fn; }

export function sheet(html, { from = null, title = "", tall = false, onMount } = {}) {
  const scrim = document.createElement("div");
  scrim.className = "scrim";
  scrim.innerHTML = `<div class="sheet ${tall ? "sheet-tall" : ""}" role="dialog" aria-modal="true" ${title ? `aria-label="${esc(title)}"` : ""}>
      <div class="sheet-grab" aria-hidden="true"><i></i></div>
      ${title ? `<div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">${icon("x")}</button></div>` : ""}
      <div class="sheet-body">${html}</div>
    </div>`;
  document.body.appendChild(scrim);
  const panel = scrim.querySelector(".sheet");
  upgradeControls(panel);
  let resolve, closed = false;
  const done = new Promise((r) => (resolve = r));
  const ctl = {
    el: panel, scrim, done, tall, settled: false, dragging: false,
    async close(result) {
      if (closed) return;
      closed = true;
      stack.splice(stack.indexOf(ctl), 1);
      cover();                         // show what's underneath again before this one animates away
      scrim.classList.add("closing");
      await pour(panel, from);
      scrim.remove();
      resolve(result);
    },
  };
  stack.push(ctl);
  requestAnimationFrame(() => {
    scrim.classList.add("open");
    bloom(panel, from, { big: tall }).then(() => {
      ctl.settled = true; cover();
      if (window.ResizeObserver) new ResizeObserver(() => !closed && cover()).observe(panel);   // content grew or shrank
    });
  });
  // Tap outside to close, but only when the tap also *started* outside: if the sheet moves under a finger (the keyboard
  // opening, content changing) the lift-off must not count as a tap on the backdrop.
  let downOnScrim = false;
  scrim.addEventListener("pointerdown", (e) => { downOnScrim = e.target === scrim; });
  scrim.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) return ctl.close();
    if (e.target === scrim && downOnScrim) ctl.close();
    downOnScrim = false;
  });
  dragToDismiss(panel, ctl);
  onMount && onMount(panel, ctl);
  return ctl;
}

export function topSheet() { return stack[stack.length - 1]; }
/**
 * Graphics memory: with sheets open the phone still keeps everything below them drawn, and with two tall sheets
 * that ran the GPU short (the top sheet dropped out for a few frames at a time). So, once a sheet has finished
 * opening:
 *  - a sheet that's completely hidden behind a later one (its top edge is covered too) stops being drawn;
 *  - the page stays visible (it shows above a sheet that doesn't fill the screen), but its looping animations and
 *    the sky pause, so nothing behind the sheet is being redrawn.
 * It all comes back the moment the sheet starts to close or is dragged.
 */
function cover() {
  const live = stack.filter((s) => s.settled && !s.dragging);
  stack.forEach((s) => {
    const r = s.el.getBoundingClientRect();
    const hidden = live.some((o) => stack.indexOf(o) > stack.indexOf(s) && o.el.getBoundingClientRect().top <= r.top + 1);
    s.scrim.classList.toggle("covered", hidden);
  });
  document.documentElement.classList.toggle("sheet-cover", live.length > 0);
}

export function closeTop() { const s = topSheet(); if (s) { s.close(); return true; } return false; }

function dragToDismiss(panel, ctl) {
  const grab = panel.querySelector(".sheet-grab");
  const head = panel.querySelector(".sheet-head");
  let y0 = null, dy = 0, t0 = 0;
  const start = (e) => { y0 = e.clientY; dy = 0; t0 = performance.now(); panel.style.transition = "none"; e.target.setPointerCapture?.(e.pointerId); ctl.dragging = true; cover(); };
  const move = (e) => {
    if (y0 === null) return;
    dy = e.clientY - y0;
    const d = dy > 0 ? dy : -Math.pow(-dy, 0.6);    // rubber band upwards
    panel.style.transform = `translateY(${d}px)`;
  };
  const end = () => {
    if (y0 === null) return;
    const v = dy / Math.max(1, performance.now() - t0);
    y0 = null;
    ctl.dragging = false; cover();
    panel.style.transition = "transform .45s cubic-bezier(.2,1.3,.4,1)";
    if (dy > 120 || v > 0.7) { buzz.soft(); panel.style.transform = ""; ctl.close(); }
    else panel.style.transform = "";
  };
  for (const el of [grab, head].filter(Boolean)) {
    el.addEventListener("pointerdown", start);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }
}

// ---- toasts -----------------------------------------------------------------------------------------------------
let toastHost = null;
export function toast(msg, { action, onAction, ms = 3800, tone = "" } = {}) {
  if (!toastHost) { toastHost = document.createElement("div"); toastHost.className = "toasts"; document.body.appendChild(toastHost); }
  const t = document.createElement("div");
  t.className = "toast " + tone;
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button class="toast-btn">${esc(action)}</button>` : ""}<i class="toast-timer" style="animation-duration:${ms}ms"></i>`;
  toastHost.appendChild(t);
  let gone = false;
  const kill = () => {
    if (gone) return; gone = true;
    t.classList.add("out");
    setTimeout(() => t.remove(), live() ? 380 : 0);
  };
  const timer = setTimeout(kill, ms);
  t.querySelector(".toast-btn")?.addEventListener("click", () => { clearTimeout(timer); onAction && onAction(); kill(); });
  return kill;
}

// ---- confirm ----------------------------------------------------------------------------------------------------
export function confirmSheet({ title, body = "", yes = "Yes", danger = false, from }) {
  const s = sheet(`<p class="text-ink-2 mb-5 leading-relaxed">${esc(body)}</p>
    <div class="flex gap-3"><button class="btn btn-quiet flex-1" data-close>Cancel</button>
    <button class="btn ${danger ? "btn-danger" : "btn-primary"} flex-1" data-yes>${esc(yes)}</button></div>`, { title, from });
  s.el.querySelector("[data-yes]").addEventListener("click", () => s.close(true));
  return s.done.then((r) => !!r);
}

/** Small helper: delegate clicks on [data-act] inside root to handlers[act](el, event). */
export function actions(rootEl, handlers) {
  rootEl.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (!el || !rootEl.contains(el)) return;
    const fn = handlers[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el, e); }
  });
}
