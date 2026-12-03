// The opening: "Every dollar counts".
//   1. sparks spiral in from the edges, pulled to the middle like money being gathered;
//   2. four tally marks strike down, one tick each;
//   3. the fifth slashes across: flash, shockwave, a burst of sparks, a thud;
//   4. the marks collapse into the Tally mark, the T draws, the name drops in;
//   5. a ring of light races out from the logo and the intro dissolves onto the app.
// "full" plays on first launch and after an update; "quick" is the same story in about a second; "still" (motion off)
// just fades. Tap anywhere to skip. Transform/opacity for the DOM parts; the sparks are one canvas.
import { buzz } from "./fx.js";

const MARKS = `
<svg class="intro-marks" viewBox="0 0 160 120" aria-hidden="true">
  <defs>
    <linearGradient id="imk" gradientUnits="userSpaceOnUse" x1="20" y1="10" x2="140" y2="110">
      <stop offset="0" style="stop-color:var(--accent)"/><stop offset=".55" style="stop-color:var(--au-c2)"/><stop offset="1" style="stop-color:var(--au-c3)"/>
    </linearGradient>
  </defs>
  <path class="im-bar" d="M40 18 V100" pathLength="1"/>
  <path class="im-bar" d="M64 18 V100" pathLength="1"/>
  <path class="im-bar" d="M88 18 V100" pathLength="1"/>
  <path class="im-bar" d="M112 18 V100" pathLength="1"/>
  <path class="im-slash" d="M22 92 L138 26" pathLength="1"/>
</svg>`;

// The logo matches the app icon: a dark glass tile with aurora ribbons, and the neon line T (with its tally slash)
// drawn in light. No SVG filters: the softness comes from stacked strokes, so it stays cheap while it spins in.
const T_PATHS = `
  <path d="M15.7 23.5V16H47.3L42.4 23.5H36.2V46.5H27.6V23.5Z"/>
  <path d="M48.3 16V23.5H43.4Z"/>
  <path d="M19.8 20.4H35.8M31.9 20.4V45.3"/>
  <path d="M25.3 39.8L38.6 30.1"/>`;
const LOGO = `
<svg class="intro-logo" viewBox="0 0 64 64" aria-hidden="true">
  <defs>
    <linearGradient id="ilbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14204a"/><stop offset="1" stop-color="#160f33"/></linearGradient>
    <linearGradient id="ilr1" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#8b5cf6" stop-opacity="0"/><stop offset=".3" stop-color="#8b5cf6"/><stop offset=".6" stop-color="#34d399"/><stop offset="1" stop-color="#22d3ee" stop-opacity="0"/></linearGradient>
    <linearGradient id="ilr2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34d399" stop-opacity="0"/><stop offset=".45" stop-color="#5eead4"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/></linearGradient>
    <radialGradient id="ilglow"><stop offset="0" stop-color="#5eead4" stop-opacity=".35"/><stop offset="1" stop-color="#5eead4" stop-opacity="0"/></radialGradient>
    <clipPath id="iltile"><rect x="4" y="4" width="56" height="56" rx="16"/></clipPath>
  </defs>
  <circle cx="32" cy="32" r="34" fill="url(#ilglow)"/>
  <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#ilbg)"/>
  <g clip-path="url(#iltile)" fill="none" stroke-linecap="round">
    <g class="il-ribbons">
      <path d="M-6 44C14 40 24 30 36 30S56 20 72 10" stroke="url(#ilr1)" stroke-width="14" opacity=".18"/>
      <path d="M-6 44C14 40 24 30 36 30S56 20 72 10" stroke="url(#ilr1)" stroke-width="6" opacity=".45"/>
      <path d="M10 70C20 52 34 46 44 36S58 18 70 4" stroke="url(#ilr2)" stroke-width="10" opacity=".2"/>
      <path d="M10 70C20 52 34 46 44 36S58 18 70 4" stroke="url(#ilr2)" stroke-width="3.5" opacity=".5"/>
    </g>
    <circle cx="14" cy="13" r=".5" fill="#fff" opacity=".6"/><circle cx="50" cy="50" r=".5" fill="#fff" opacity=".5"/><circle cx="53" cy="27" r=".4" fill="#fff" opacity=".5"/>
  </g>
  <rect x="4.5" y="4.5" width="55" height="55" rx="15.5" fill="none" stroke="#fff" stroke-opacity=".28"/>
  <rect x="4.5" y="4.5" width="55" height="27" rx="15.5" fill="#fff" opacity=".05"/>
  <g class="il-t il-t-glow">${T_PATHS}</g>
  <g class="il-t il-t-line">${T_PATHS}</g>
</svg>`;

export function playIntro({ mode = "full", beforeReveal = async () => {} } = {}) {
  let host = document.getElementById("splash");
  if (!host) {
    host = document.createElement("div");
    host.id = "splash";
    document.body.appendChild(host);
  }
  host.className = "intro intro-" + mode;
  host.removeAttribute("aria-hidden");
  host.setAttribute("role", "img");
  host.setAttribute("aria-label", "Tally");
  host.innerHTML = `<canvas class="intro-sparks"></canvas>
    <div class="intro-flash"></div>
    <div class="intro-stage">
      <div class="intro-wave"></div><div class="intro-wave w2"></div>
      ${MARKS}${LOGO}
      <div class="intro-word">${[..."Tally"].map((c, i) => `<span style="--i:${i}">${c}</span>`).join("")}</div>
      <div class="intro-tag">Every dollar, accounted for</div>
    </div>
    <div class="intro-ring"></div>`;

  const cs = getComputedStyle(document.documentElement);
  const colors = ["--accent", "--au-c2", "--au-c3", "--accent-2"].map((v) => cs.getPropertyValue(v).trim()).concat("#ffffff");
  const bg = cs.getPropertyValue("--bg").trim() || "#04070f";

  const full = mode === "full", quick = mode === "quick";
  // timeline (ms)
  const T = full
    ? { converge: 900, bars: 560, gap: 105, slash: 1080, logo: 1300, word: 1560, tag: 1860, reveal: 2500 }
    : { converge: 420, bars: 240, gap: 50, slash: 470, logo: 560, word: 640, tag: 99999, reveal: 1050 };

  const timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  let finished = false, revealing = false, raf = 0;
  let resolveDone;
  const done = new Promise((r) => (resolveDone = r));

  // ---- motion off: a calm fade ---------------------------------------------------------------------------------
  if (mode === "still") {
    host.querySelector(".intro-marks").style.display = "none";
    const logo = host.querySelector(".intro-logo");
    logo.style.opacity = 1;
    host.querySelectorAll(".il-t path").forEach((p) => (p.style.strokeDashoffset = 0));
    beforeReveal().then(() => {
      host.style.transition = "opacity .25s";
      host.style.opacity = 0;
      setTimeout(() => { host.remove(); resolveDone(); }, 260);
    });
    return done;
  }

  // ---- 1. sparks ---------------------------------------------------------------------------------------------------
  const cv = host.querySelector(".intro-sparks");
  const ctx = cv.getContext("2d");
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = innerWidth, H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cx = W / 2, cy = H * 0.44;
  const maxR = Math.hypot(W, H) * 0.62;
  const N = full ? 170 : 90;
  const parts = Array.from({ length: N }, (_, i) => ({
    a: Math.random() * Math.PI * 2,
    r0: maxR * (0.45 + Math.random() * 0.55),
    spin: (Math.random() < 0.85 ? 1 : -1) * (1.4 + Math.random() * 1.6),
    delay: Math.random() * 0.35,
    size: 0.8 + Math.random() * 2.2,
    c: colors[i % colors.length],
  }));
  let burst = [];
  const t0 = performance.now();
  const easeIn = (x) => x * x * x;

  function frame(now) {
    const t = now - t0;
    // trails: paint the background over the last frame at low alpha
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "lighter";

    const p = Math.min(1, t / T.converge);
    if (p < 1) {
      for (const q of parts) {
        const k = Math.max(0, Math.min(1, (p - q.delay) / (1 - q.delay)));
        if (k <= 0) continue;
        const e = easeIn(k);
        const r = q.r0 * (1 - e);
        const ang = q.a + q.spin * e * 2.2;
        const x = cx + Math.cos(ang) * r, y = cy + Math.sin(ang) * r;
        ctx.fillStyle = q.c;
        ctx.globalAlpha = Math.min(1, k * 3) * (0.35 + 0.65 * e);
        ctx.beginPath();
        ctx.arc(x, y, q.size * (1 + e * 0.6), 0, 7);
        ctx.fill();
      }
    }
    // the core, growing as the sparks arrive, then breathing
    const core = t < T.slash ? 6 + 44 * easeIn(Math.min(1, t / T.converge)) : Math.max(0, 50 - (t - T.slash) * 0.12);
    if (core > 0) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, core * 2.2);
      g.addColorStop(0, "rgba(255,255,255,.9)");
      g.addColorStop(0.25, colors[0]);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, core * 2.2, 0, 7); ctx.fill();
    }
    // the burst after the slash
    for (const b of burst) {
      b.x += b.vx; b.y += b.vy; b.vx *= 0.955; b.vy *= 0.955; b.vy += 0.04; b.life -= 0.018;
      if (b.life <= 0) continue;
      ctx.globalAlpha = b.life;
      ctx.fillStyle = b.c;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.s * b.life + 0.4, 0, 7); ctx.fill();
    }
    burst = burst.filter((b) => b.life > 0);
    ctx.globalAlpha = 1;
    if (!finished) raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  const anim = (sel, kf, opt) => { const el = host.querySelector(sel); return el ? el.animate(kf, { fill: "both", ...opt }) : null; }; // perf-ok: the intro is removed when it ends
  const spring = "cubic-bezier(.3,1.5,.5,1)";

  // ---- 2. four marks -----------------------------------------------------------------------------------------------
  host.querySelectorAll(".im-bar").forEach((bar, i) => {
    const d = T.bars + i * T.gap;
    bar.animate([{ strokeDashoffset: 1, opacity: 0 }, { strokeDashoffset: 0, opacity: 1 }],
      { delay: d, duration: full ? 170 : 90, easing: "cubic-bezier(.5,0,.2,1)", fill: "both" }); // perf-ok: the intro is removed when it ends
    bar.animate([{ transform: "translateY(-14px)" }, { transform: "translateY(3px)", offset: .7 }, { transform: "none" }],
      { delay: d, duration: full ? 260 : 140, easing: "ease-out", fill: "both" }); // perf-ok: the intro is removed when it ends
    at(d + 60, () => buzz.soft());
  });

  // ---- 3. the slash ------------------------------------------------------------------------------------------------
  anim(".im-slash", [{ strokeDashoffset: 1, opacity: 1 }, { strokeDashoffset: 0, opacity: 1 }],
    { delay: T.slash - (full ? 120 : 60), duration: full ? 130 : 70, easing: "cubic-bezier(.7,0,.3,1)" });
  at(T.slash, () => {
    buzz.thud();
    anim(".intro-flash", [{ opacity: 0 }, { opacity: full ? .55 : .35, offset: .15 }, { opacity: 0 }], { duration: 420, easing: "ease-out", fill: "none" });
    anim(".intro-wave", [{ transform: "translate(-50%,-50%) scale(.2)", opacity: .9 }, { transform: "translate(-50%,-50%) scale(5)", opacity: 0 }],
      { duration: full ? 900 : 600, easing: "cubic-bezier(.1,.7,.3,1)", fill: "none" });
    anim(".intro-wave.w2", [{ transform: "translate(-50%,-50%) scale(.2)", opacity: .6 }, { transform: "translate(-50%,-50%) scale(3.4)", opacity: 0 }],
      { delay: 90, duration: full ? 900 : 600, easing: "cubic-bezier(.1,.7,.3,1)", fill: "none" });
    if (full) anim(".intro-stage", [{ transform: "translate(0,0)" }, { transform: "translate(-4px,3px)" }, { transform: "translate(3px,-2px)" }, { transform: "translate(-1px,1px)" }, { transform: "none" }],
      { duration: 260, easing: "ease-out", fill: "none" });
    for (let i = 0; i < (full ? 90 : 40); i++) {
      const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * (full ? 9 : 6);
      burst.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, s: 1 + Math.random() * 2.4, c: colors[i % colors.length] });
    }
  });

  // ---- 4. marks collapse into the logo, the name drops in ----------------------------------------------------------
  anim(".intro-marks", [{ transform: "scale(1)", opacity: 1, filter: "none" }, { transform: "scale(.35) rotate(-14deg)", opacity: 0 }],
    { delay: T.logo - 60, duration: full ? 300 : 180, easing: "cubic-bezier(.6,0,.4,1)" });
  anim(".intro-logo", [
    { transform: "scale(.2) rotate(-28deg)", opacity: 0 },
    { transform: "scale(1.16) rotate(4deg)", opacity: 1, offset: .55 },
    { transform: "scale(.95) rotate(-1deg)", offset: .78 },
    { transform: "scale(1) rotate(0)", opacity: 1 },
  ], { delay: T.logo, duration: full ? 640 : 420, easing: "cubic-bezier(.2,.9,.3,1)" });
  host.querySelectorAll(".il-t path").forEach((pth, i) => {
    pth.setAttribute("pathLength", "1");
    pth.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
      { delay: T.logo + (full ? 160 : 70) + (i % 4) * (full ? 90 : 40), duration: full ? 420 : 240, easing: "cubic-bezier(.6,0,.2,1)", fill: "both" }); // perf-ok: the intro is removed when it ends
  });
  anim(".il-ribbons", [{ transform: "translate(-14px, 10px)", opacity: 0 }, { transform: "none", opacity: 1 }],
    { delay: T.logo + 60, duration: full ? 900 : 400, easing: "cubic-bezier(.2,.8,.2,1)" });
  host.querySelectorAll(".intro-word span").forEach((s, i) => {
    s.animate([
      { transform: "translateY(-26px) scale(.6)", opacity: 0 },
      { transform: "translateY(4px) scale(1.12,.86)", opacity: 1, offset: .6 },
      { transform: "translateY(-2px) scale(.96,1.05)", offset: .8 },
      { transform: "none", opacity: 1 },
    ], { delay: T.word + i * (full ? 55 : 30), duration: full ? 560 : 360, easing: spring, fill: "both" }); // perf-ok: the intro is removed when it ends
  });
  if (full) anim(".intro-tag", [{ opacity: 0, transform: "translateY(8px)", letterSpacing: ".5em" }, { opacity: 1, transform: "none", letterSpacing: ".16em" }],
    { delay: T.tag, duration: 600, easing: "cubic-bezier(.2,.8,.2,1)" });

  // ---- 5. the reveal ---------------------------------------------------------------------------------------------------
  async function reveal() {
    if (revealing) return;
    revealing = true;
    timers.forEach(clearTimeout);
    await beforeReveal();
    const R = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) + 40;
    host.style.setProperty("--ix", cx + "px");
    host.style.setProperty("--iy", cy + "px");
    host.classList.add("revealing");
    const dur = full ? 700 : 520;
    const ease = "cubic-bezier(.7,0,.2,1)";
    // the reveal: a ring of light races out from the logo while the intro dissolves (opacity and transform only;
    // the old full-screen cut-out mask had to be recomputed every frame and flickered on the phone)
    anim(".intro-ring", [{ transform: "translate(-50%,-50%) scale(0)", opacity: 1 }, { transform: `translate(-50%,-50%) scale(${(R * 2) / 100})`, opacity: 0 }],
      { duration: dur, easing: ease });
    anim(".intro-stage", [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1.6)", opacity: 0 }], { duration: dur * 0.6, easing: "cubic-bezier(.5,0,.8,.4)" });
    host.animate([{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: dur, easing: "ease-in", fill: "forwards" }); // perf-ok: the intro is removed when it ends
    setTimeout(() => {
      finished = true;
      cancelAnimationFrame(raf);
      host.remove();
      resolveDone();
    }, dur + 30);
  }
  at(T.reveal, reveal);
  host.addEventListener("pointerdown", () => reveal(), { once: true });
  return done;
}

/** Which intro to show: the full one the first time a version runs, the quick one after that. */
/** Which intro to play at launch: the Intro setting (Full by default, every time), unless motion is turned down. */
export function introMode(pref = "full", motion = "full") {
  if (motion === "off" || pref === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches) return "still";
  if (pref === "quick" || motion === "calm") return "quick";
  return "full";
}
