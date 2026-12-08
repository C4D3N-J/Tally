// The sky: the drifting aurora and the stars, drawn on two small canvases instead of a stack of giant CSS layers.
// The aurora is soft gradients, so it's drawn at a quarter of the screen's resolution and scaled up: it looks the
// same and costs a sliver of the graphics memory (the old layers were 1.5x the screen each, at the phone's full pixel
// density, which is what made things flicker when memory ran short). The stars are drawn at normal size. Both run at
// 30 frames a second, pause when the app is in the background, and hold still for Calm / Off.
import { tilt, motion } from "./fx.js";

const SCALE = 0.25;
let aur, sta, actx, sctx, colors = null, stars = [], w = 0, h = 0, raf = 0, last = 0, grid = null;

function readColors() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n) => cs.getPropertyValue(n).trim();
  colors = { bg: v("--bg"), a: v("--accent"), b: v("--au-c2"), c: v("--au-c3"), light: document.documentElement.dataset.theme === "light" };
}

function size() {
  w = innerWidth; h = innerHeight;
  aur.width = Math.ceil(w * SCALE); aur.height = Math.ceil(h * SCALE);
  const dpr = Math.min(2, devicePixelRatio || 1);
  sta.width = Math.ceil(w * dpr); sta.height = Math.ceil(h * dpr);
  sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  grid = null;   // redrawn for the new size on the next frame
  stars = Array.from({ length: Math.round((w * h) / 4200) }, () => ({
    x: Math.random() * w, y: Math.random() * h, r: 0.5 + Math.random() * 0.9, ph: Math.random() * 6.28, sp: 0.6 + Math.random() * 1.4,
  }));
}

function blob(ctx, x, y, rx, ry, color, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, color);
  g.addColorStop(1, "transparent");
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
  ctx.restore();
}

function draw(now) {
  const t = now / 1000;
  const live = motion() === "full";
  const { tx, ty } = live ? tilt() : { tx: 0, ty: 0 };
  const W = aur.width, H = aur.height, k = colors.light ? 0.55 : 1;
  const d = (p, amp) => (live ? Math.sin(t / p) * amp : 0);

  // aurora
  actx.globalCompositeOperation = "source-over";
  actx.globalAlpha = 1;
  actx.clearRect(0, 0, W, H);
  blob(actx, W * (0.18 + d(9, 0.05)) - tx * 6, H * (0.14 + d(11, 0.03)) - ty * 6, W * 0.62, H * 0.42, colors.a, 0.42 * k);
  blob(actx, W * (0.84 + d(13, 0.06)) + tx * 8, H * (0.18 + d(10, 0.04)) + ty * 5, W * 0.55, H * 0.36, colors.b, 0.34 * k);
  blob(actx, W * (0.55 + d(15, 0.05)) - tx * 4, H * (0.94 + d(12, 0.03)) + ty * 7, W * 0.7, H * 0.36, colors.c, 0.24 * k);
  blob(actx, W * (0.3 + d(8, 0.04)), H * (0.4 + d(9, 0.03)), W * 0.34, H * 0.2, colors.a, 0.14 * k);
  // the curtain: a soft band that sways near the top
  actx.save();
  actx.translate(W * (0.5 + d(18, 0.07)), H * 0.3);
  actx.rotate(-0.14 + d(14, 0.05));
  actx.scale(1, 0.22 + d(10, 0.04));
  const lg = actx.createLinearGradient(-W * 0.45, 0, W * 0.45, 0);
  lg.addColorStop(0, "transparent"); lg.addColorStop(0.3, colors.a); lg.addColorStop(0.55, colors.c); lg.addColorStop(0.78, colors.b); lg.addColorStop(1, "transparent");
  actx.globalAlpha = (0.32 + d(7, 0.08)) * k;
  actx.filter = "blur(5px)";
  actx.fillStyle = lg;
  actx.beginPath(); actx.ellipse(0, 0, W * 0.42, W * 0.42, 0, 0, 6.283); actx.fill();
  actx.filter = "none";
  actx.restore();

  // stars, over the faint grid (the grid used to be its own full-screen masked layer; now it's drawn once, here)
  sctx.clearRect(0, 0, w, h);
  if (!grid) grid = makeGrid();
  sctx.drawImage(grid, 0, 0, w, h);
  if (!colors.light) {
    sctx.fillStyle = "#fff";
    const ox = tx * 6, oy = ty * 6;
    for (const s of stars) {
      sctx.globalAlpha = 0.25 + 0.5 * (live ? (Math.sin(t * s.sp + s.ph) + 1) / 2 : 0.6);
      sctx.beginPath(); sctx.arc(s.x + ox, s.y + oy, s.r, 0, 6.283); sctx.fill();
    }
    sctx.globalAlpha = 1;
  }
}

function makeGrid() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const c = document.createElement("canvas");
  c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * 0.6 * dpr);
  const g = c.getContext("2d");
  g.scale(dpr, dpr);
  g.strokeStyle = colors.light ? "rgba(30,41,90,.10)" : "rgba(157,180,255,.07)";
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 0.5; x < w; x += 42) { g.moveTo(x, 0); g.lineTo(x, h * 0.6); }
  for (let y = 0.5; y < h * 0.6; y += 42) { g.moveTo(0, y); g.lineTo(w, y); }
  g.stroke();
  // fade it out from the top centre, like the old mask
  g.globalCompositeOperation = "destination-in";
  g.save(); g.translate(w / 2, 0); g.scale(1, (h * 0.5) / (w * 0.9));
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, w * 0.9);
  rg.addColorStop(0, "rgba(0,0,0,.5)"); rg.addColorStop(0.14, "rgba(0,0,0,.5)"); rg.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = rg; g.fillRect(-w, 0, w * 2, h * 2);
  g.restore();
  // drawn into the top 60% only; stretch-free because drawImage below uses the same aspect
  const full = document.createElement("canvas");
  full.width = c.width; full.height = Math.ceil(h * dpr);
  full.getContext("2d").drawImage(c, 0, 0);
  return full;
}

function loop(now) {
  raf = 0;
  if (document.hidden) return;
  // a full-height sheet is covering the screen: the sky is hidden behind it, so don't spend the GPU on it
  if (now - last >= 33 && !document.documentElement.classList.contains("sheet-cover") && !document.documentElement.classList.contains("locked")) { last = now; draw(now); }
  if (motion() === "full") raf = requestAnimationFrame(loop);
}

/** Draw now, and keep drawing if motion is Full. Call again after the theme or motion setting changes. */
export function refreshSky() {
  if (!aur) return;
  readColors();
  grid = null;
  draw(performance.now());
  if (!raf && motion() === "full") raf = requestAnimationFrame(loop);
}

export function startSky() {
  aur = document.querySelector(".sky-aurora");
  sta = document.querySelector(".sky-stars");
  if (!aur || !sta) return;
  actx = aur.getContext("2d");
  sctx = sta.getContext("2d");
  size();
  refreshSky();
  addEventListener("resize", () => { size(); refreshSky(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshSky(); });
  new MutationObserver(refreshSky).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-motion"] });
}
