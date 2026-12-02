// Motion, light and touch. Ported from the Aurora look (jelly presses, blooms, sparks, ripples, leaning cards) and
// taken further for a phone: the gyroscope tilts the cards and drifts the sky, presses buzz, numbers roll, and
// good moments throw confetti. Transform and opacity for anything per-frame. Everything respects Calm / Off and
// the system's reduced-motion setting.
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

const root = document.documentElement;
const mq = matchMedia("(prefers-reduced-motion: reduce)");
const native = Capacitor.isNativePlatform();
let hapticsOn = true;

export function motion() { return mq.matches ? "off" : root.dataset.motion || "full"; }
export function live() { return motion() !== "off"; }
export function full() { return motion() === "full"; }
export function setHaptics(on) { hapticsOn = on; }

// ---- haptics ----------------------------------------------------------------------------------------------------
export const buzz = {
  tap() { if (hapticsOn && native) Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}); },
  soft() { if (hapticsOn && native) Haptics.selectionChanged().catch(() => {}); },
  thud() { if (hapticsOn && native) Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {}); },
  ok() { if (hapticsOn && native) Haptics.notification({ type: NotificationType.Success }).catch(() => {}); },
  warn() { if (hapticsOn && native) Haptics.notification({ type: NotificationType.Warning }).catch(() => {}); },
};

// ---- 1+2. presses: jelly squash, ripple, buzz ----------------------------------------------------------------------
// A finger landing on a card might be the start of a scroll, so nothing reacts straight away. The press "counts"
// once the finger has stayed put for a moment, or lifts without moving; a scroll (pointercancel, or moving more than
// a few pixels) cancels it. The squash runs through the Web Animations API on the `scale` property, so it layers on
// top of whatever CSS animation the element already has instead of replacing (and restarting) it.
const JELLY = "button, a[href], [role='button'], [data-act], .chip, .cat-pick, .key, label.set-row, .ring-card, .swatch, .emoji, .theme-card";
const NO_JELLY = "input:not([type=checkbox]):not([type=file]), select, textarea, .no-jelly";
const HOLD_MS = 90, SLOP = 9;
let cand = null;

function firePress(c) {
  if (c.fired) return;
  c.fired = true;
  const el = c.el;
  if (!el.closest(".no-buzz")) buzz.tap();
  if (!live()) return;
  const r = el.getBoundingClientRect();
  const jx = Math.min(1, 44 / Math.max(1, r.width)), jy = Math.min(1, 44 / Math.max(1, r.height));
  el.animate([
    { scale: "1 1" },
    { scale: `${1 - 0.09 * jx} ${1 - 0.13 * jy}`, offset: 0.22 },
    { scale: `${1 + 0.05 * jx} ${1 + 0.04 * jy}`, offset: 0.48 },
    { scale: `${1 - 0.02 * jx} ${1 - 0.01 * jy}`, offset: 0.7 },
    { scale: "1 1" },
  ], { duration: 480, easing: "cubic-bezier(.2,.9,.3,1.2)", composite: "replace" });
  const b = el.closest(".btn-primary, .fab, .ripple");
  if (b && !b.disabled) {
    const br = b.getBoundingClientRect(), size = Math.max(br.width, br.height) * 2.2;
    const w = document.createElement("span");
    w.className = "au-ripple";
    w.style.cssText = `left:${c.x - br.left}px;top:${c.y - br.top}px;width:${size}px;height:${size}px`;
    b.appendChild(w);
    w.animate([{ transform: "translate(-50%,-50%) scale(0)", opacity: .5 }, { transform: "translate(-50%,-50%) scale(1)", opacity: 0 }],
      { duration: 700, easing: "cubic-bezier(.2,.8,.3,1)" }).onfinish = () => w.remove();
  }
}
function dropPress() { if (cand) { clearTimeout(cand.timer); cand = null; } }

document.addEventListener("pointerdown", (e) => {
  dropPress();
  if (!e.target.closest || e.button) return;
  if (e.target.closest(NO_JELLY)) return;
  const el = e.target.closest(JELLY);
  if (!el || el.disabled) return;
  const c = { el, x: e.clientX, y: e.clientY, fired: false };
  c.timer = setTimeout(() => firePress(c), e.pointerType === "mouse" ? 0 : HOLD_MS);
  cand = c;
}, { capture: true, passive: true });
document.addEventListener("pointermove", (e) => {
  if (cand && !cand.fired && Math.hypot(e.clientX - cand.x, e.clientY - cand.y) > SLOP) dropPress();
}, { capture: true, passive: true });
document.addEventListener("pointerup", () => { if (cand && !cand.fired) firePress(cand); cand = null; }, { capture: true, passive: true });
document.addEventListener("pointercancel", dropPress, { capture: true, passive: true });
window.addEventListener("scroll", dropPress, { passive: true, capture: true });

// ---- 2b. jelly on change: switches, segmented controls, fields -------------------------------------------------------
// Small wobbles on the thing that just changed, through `scale` only (cheap for the GPU), and only while it's on screen.
export function wobble(el, amt = 1, ms = 520, pseudoElement) {
  if (!el || !live()) return;
  el.animate([
    { scale: "1 1" },
    { scale: `${1 + 0.12 * amt} ${1 - 0.1 * amt}`, offset: 0.25 },
    { scale: `${1 - 0.06 * amt} ${1 + 0.06 * amt}`, offset: 0.5 },
    { scale: `${1 + 0.025 * amt} ${1 - 0.02 * amt}`, offset: 0.75 },
    { scale: "1 1" },
  ], { duration: ms, easing: "cubic-bezier(.2,.9,.3,1.2)", pseudoElement });
}
document.addEventListener("change", (e) => {
  const sw = e.target.closest?.(".switch");
  if (sw) { wobble(sw, 0.5); wobble(sw.querySelector("i"), 1.4, 560, "::after"); }
}, true);
document.addEventListener("click", (e) => {
  const seg = e.target.closest?.(".seg button")?.closest(".seg");
  if (seg) requestAnimationFrame(() => wobble(seg.querySelector(".seg-blob"), 0.8, 600));
}, true);
document.addEventListener("focusin", (e) => {
  const f = e.target.matches?.("input, textarea") && e.target.closest(".field, .search, .input");
  if (f) wobble(f, 0.12, 420);
  else if (e.target.matches?.(".input")) wobble(e.target, 0.12, 420);
}, true);

// ---- 3. tilt: the gyroscope leans the cards; sky.js reads it to drift the sky --------------------------------------
// Each .tilt card carries --tx/--ty in -1..1, set on the cards themselves (setting them on the page root made the
// browser re-check every element's style on every frame). Updated at most 30 times a second. The neutral pose
// follows how you are holding the phone, slowly, so it never feels "stuck" at an angle.
let base = null, tx = 0, ty = 0, gx = 0, gy = 0, rafT = 0, lastT = 0;
const tilted = document.getElementsByClassName("tilt");   // live list: always the cards on screen now
export function tilt() { return { tx, ty }; }
function onOrient(e) {
  if (!full() || e.beta == null) return;
  const b = e.beta, g = e.gamma;
  if (!base) base = { b, g };
  base.b += (b - base.b) * 0.012;
  base.g += (g - base.g) * 0.012;
  gx = Math.max(-1, Math.min(1, (g - base.g) / 22));
  gy = Math.max(-1, Math.min(1, (b - base.b) / 22));
  if (!rafT) rafT = requestAnimationFrame(stepTilt);
}
function stepTilt(now) {
  rafT = 0;
  if (now - lastT < 33) { rafT = requestAnimationFrame(stepTilt); return; }
  lastT = now;
  tx += (gx - tx) * 0.3;
  ty += (gy - ty) * 0.3;
  const X = tx.toFixed(3), Y = ty.toFixed(3);
  for (let i = 0; i < tilted.length; i++) { tilted[i].style.setProperty("--tx", X); tilted[i].style.setProperty("--ty", Y); }
  if (Math.abs(gx - tx) > 0.004 || Math.abs(gy - ty) > 0.004) rafT = requestAnimationFrame(stepTilt);
}
window.addEventListener("deviceorientation", onOrient, { passive: true });
document.addEventListener("visibilitychange", () => { if (!document.hidden) base = null; });

// A mouse over a .tilt card leans it towards the pointer (for desktop browsers; on the phone the gyroscope does it).
document.addEventListener("pointermove", (e) => {
  if (!full() || e.pointerType === "touch" || !e.target.closest) return;
  const c = e.target.closest(".tilt");
  if (!c) return;
  const r = c.getBoundingClientRect();
  const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
  c.style.setProperty("--mx", (px * 100).toFixed(1) + "%");
  c.style.setProperty("--my", (py * 100).toFixed(1) + "%");
  c.style.setProperty("--px", ((px - 0.5) * 2).toFixed(3));
  c.style.setProperty("--py", ((py - 0.5) * 2).toFixed(3));
}, { passive: true });
const untilt = (e) => {
  const c = e.target.closest && e.target.closest(".tilt");
  if (c) ["--mx", "--my", "--px", "--py"].forEach((k) => c.style.removeProperty(k));
};
document.addEventListener("pointerup", untilt, { passive: true });
document.addEventListener("pointercancel", untilt, { passive: true });
document.addEventListener("pointerleave", untilt, { passive: true });

// ---- 4. numbers that roll up ---------------------------------------------------------------------------------------
const rolling = new WeakMap();
export function countUp(el, to, format, { from, duration = 1100 } = {}) {
  if (!el) return;
  const start = from ?? +(el.dataset.v || 0);
  el.dataset.v = to;
  if (!live() || start === to) { el.textContent = format(to); return; }
  cancelAnimationFrame(rolling.get(el));
  const t0 = performance.now();
  const ease = (t) => 1 - Math.pow(1 - t, 4);
  const tick = (now) => {
    const t = Math.min(1, (now - t0) / duration);
    el.textContent = format(Math.round(start + (to - start) * ease(t)));
    if (t < 1) rolling.set(el, requestAnimationFrame(tick));
  };
  rolling.set(el, requestAnimationFrame(tick));
}

// ---- 5. sparks and confetti ------------------------------------------------------------------------------------------
export function sparks(x, y, color = "var(--accent)", n = 12) {
  if (!live()) return;
  for (let i = 0; i < n; i++) {
    const s = document.createElement("span");
    s.className = "au-spark";
    s.style.setProperty("--spark", color);
    s.style.left = x + "px";
    s.style.top = y + "px";
    document.body.appendChild(s);
    const ang = (i / n) * Math.PI * 2 + Math.random() * 0.5, dist = 22 + Math.random() * 26;
    s.animate([
      { transform: "translate(-50%,-50%) scale(1)", opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(ang) * dist}px), calc(-50% + ${Math.sin(ang) * dist}px)) scale(.2)`, opacity: 0 },
    ], { duration: 520 + Math.random() * 240, easing: "cubic-bezier(.2,.8,.3,1)" }).onfinish = () => s.remove();
  }
}
export function sparksAt(el, color, n) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  sparks(r.left + r.width / 2, r.top + r.height / 2, color, n);
}

let confettiCanvas = null;
export function confetti({ x = innerWidth / 2, y = innerHeight * 0.35, count = 140, colors } = {}) {
  if (!full()) return;
  const cs = getComputedStyle(root);
  colors = colors || [cs.getPropertyValue("--accent"), cs.getPropertyValue("--au-c2"), cs.getPropertyValue("--au-c3"), "#fde047", "#ffffff"].map((c) => c.trim()).filter(Boolean);
  if (!confettiCanvas) {
    confettiCanvas = document.createElement("canvas");
    confettiCanvas.className = "confetti";
    document.body.appendChild(confettiCanvas);
  }
  const cv = confettiCanvas, dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const parts = Array.from({ length: count }, () => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1, sp = 7 + Math.random() * 9;
    return { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
      w: 5 + Math.random() * 6, h: 8 + Math.random() * 8, c: colors[(Math.random() * colors.length) | 0], life: 1, shape: Math.random() < 0.3 };
  });
  let last = performance.now();
  cv.style.opacity = 1;
  const frame = (now) => {
    const dt = Math.min(2, (now - last) / 16.67); last = now;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let alive = 0;
    for (const p of parts) {
      if (p.life <= 0) continue;
      p.vy += 0.32 * dt; p.vx *= Math.pow(0.985, dt); p.vy *= Math.pow(0.985, dt);
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      if (p.y > innerHeight * 0.55) p.life -= 0.012 * dt;
      if (p.y > innerHeight + 20) p.life = 0;
      if (p.life <= 0) continue;
      alive++;
      ctx.save(); ctx.globalAlpha = Math.max(0, p.life); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      if (p.shape) { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2); ctx.fill(); }
      else { ctx.scale(1, Math.cos(p.r * 3)); ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); }
      ctx.restore();
    }
    if (alive) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, innerWidth, innerHeight);
  };
  requestAnimationFrame(frame);
}

// ---- 6. blooms: a panel grows out of the thing that opened it --------------------------------------------------------
function farthest(x, y, w, h) {
  const dx = Math.max(x, w - x), dy = Math.max(y, h - y);
  return Math.ceil(Math.hypot(dx, dy)) + 2;
}
function droplet(from, to) {
  const d = document.createElement("span");
  d.className = "au-drop";
  d.style.left = from.x + "px";
  d.style.top = from.y + "px";
  document.body.appendChild(d);
  d.animate([
    { transform: "translate(-50%,-50%) scale(.6)", opacity: .95 },
    { transform: `translate(calc(-50% + ${(to.x - from.x) * 0.55}px), calc(-50% + ${(to.y - from.y) * 0.55}px)) scale(1.6,.8)`, opacity: .9, offset: .55 },
    { transform: `translate(calc(-50% + ${to.x - from.x}px), calc(-50% + ${to.y - from.y}px)) scale(2.6)`, opacity: 0 },
  ], { duration: 420, easing: "cubic-bezier(.5,0,.3,1)" }).onfinish = () => d.remove();
}

export function bloom(panel, fromEl, { big = false } = {}) {
  if (!panel) return Promise.resolve();
  const pr = panel.getBoundingClientRect();
  if (!live() || !pr.width) return Promise.resolve();
  const tr = fromEl && fromEl.isConnected ? fromEl.getBoundingClientRect() : null;
  if (!full() || !tr) {
    return panel.animate([{ transform: "translateY(40px)", opacity: 0 }, { transform: "none", opacity: 1 }],
      { duration: 320, easing: "cubic-bezier(.2,.9,.3,1)" }).finished.catch(() => {});
  }
  const cx = tr.left + tr.width / 2, cy = tr.top + tr.height / 2;
  const bx = Math.min(Math.max(cx - pr.left, 0), pr.width), by = Math.min(Math.max(cy - pr.top, 0), pr.height);
  const R = farthest(bx, by, pr.width, pr.height);
  const dx = (cx - (pr.left + bx)) * 0.5, dy = (cy - (pr.top + by)) * 0.5;
  droplet({ x: cx, y: cy }, { x: pr.left + bx, y: pr.top + by });
  panel.style.transformOrigin = `${bx}px ${by}px`;
  const w = big ? 1.6 : 1;
  const a = panel.animate([
    { transform: `translate(${dx}px,${dy}px) scale(.3)`, opacity: 0 },
    { transform: `translate(0,0) scale(${1 + 0.035 * w},${1 - 0.035 * w})`, opacity: 1, offset: .45 },
    { transform: `scale(${1 - 0.014 * w},${1 + 0.018 * w})`, offset: .68 },
    { transform: `scale(${1 + 0.006 * w},${1 - 0.005 * w})`, offset: .85 },
    { transform: "none", opacity: 1 },
  ], { duration: big ? 780 : 640, easing: "cubic-bezier(.22,.9,.3,1)" });
  return a.finished.catch(() => {}).then(() => { panel.style.transformOrigin = ""; });
}

/** Closing: pour back into the button it came from (or drop away). */
export function pour(panel, toEl) {
  if (!panel || !live()) return Promise.resolve();
  const pr = panel.getBoundingClientRect();
  const tr = toEl && toEl.isConnected ? toEl.getBoundingClientRect() : null;
  if (!full() || !tr || tr.width === 0) {
    return panel.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(60px)", opacity: 0 }],
      { duration: 220, easing: "cubic-bezier(.6,0,.8,.4)", fill: "forwards" }).finished.catch(() => {});
  }
  const cx = tr.left + tr.width / 2, cy = tr.top + tr.height / 2;
  const bx = Math.min(Math.max(cx - pr.left, 0), pr.width), by = Math.min(Math.max(cy - pr.top, 0), pr.height);
  panel.style.transformOrigin = `${bx}px ${by}px`;
  return panel.animate([
    { transform: "none", opacity: 1 },
    { transform: "scale(.96,1.03)", opacity: .85, offset: .45 },
    { transform: `translate(${(cx - pr.left - bx) * 0.5}px,${(cy - pr.top - by) * 0.5}px) scale(.3)`, opacity: 0 },
  ], { duration: 340, easing: "cubic-bezier(.6,0,.8,.4)", fill: "forwards" }).finished.catch(() => {});
}

// ---- 7. small gestures -----------------------------------------------------------------------------------------------
export function shake(el) {
  if (!el) return;
  buzz.warn();
  if (!live()) return;
  el.animate([{ transform: "translateX(0)" }, { transform: "translateX(-9px)" }, { transform: "translateX(8px)" },
    { transform: "translateX(-5px)" }, { transform: "translateX(3px)" }, { transform: "translateX(0)" }], { duration: 420, easing: "ease-out" });
}

export function pop(el) {
  if (!el || !live()) return;
  el.animate([{ scale: "1 1" }, { scale: "1.18 .85" }, { scale: ".92 1.08" }, { scale: "1.04 .97" }, { scale: "1 1" }],
    { duration: 520, easing: "cubic-bezier(.2,.9,.3,1.2)" });
}

/**
 * Swap one page for the next. The swap itself is instant: the old page goes, the new one takes its place, and its
 * cards slide in from the side you're heading (the .rise stagger, with --rise-x set by direction). Nothing animates
 * a whole page and two pages never overlap: on Android's WebView that combination made the glass tab bar and some
 * cards drop out for a few frames (the black flashes).
 * dir: "fwd" | "back" from the side; "none" straight up; "same" lands settled (refresh after a save or delete).
 */
export async function swapViews(oldEl, newEl, render, dir = "none") {
  newEl.dataset.dir = dir;
  if (dir === "same" || !live()) newEl.classList.add("still");
  await render();                     // build the new page off-screen first, so it lands complete
  oldEl.replaceWith(newEl);
  if (dir !== "same") scrollTo(0, 0);
  if (newEl.classList.contains("still")) requestAnimationFrame(() => setTimeout(() => newEl.classList.remove("still"), 50));
}
