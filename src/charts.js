// Hand-drawn SVG charts. They draw themselves in (stroke-dashoffset / scale), all via CSS so Calm/Off can still them.
import { esc, money, moneyShort } from "./fmt.js";

/** A ring: value / max, in a colour. Used for budgets. Goes amber near the limit and red over it. */
export function ring(frac, color, { size = 64, stroke = 7, label = "" } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, frac));
  const over = frac > 1;
  return `<svg class="bring ${over ? "ring-over" : ""}" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="--ring:${color};--c:${c.toFixed(1)};--off:${(c * (1 - f)).toFixed(1)}">
    <circle class="ring-track" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"/>
    <circle class="ring-val" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    ${label ? `<text x="50%" y="50%" class="ring-label" dominant-baseline="central" text-anchor="middle">${esc(label)}</text>` : ""}
  </svg>`;
}

/** Doughnut of slices [{ value, color, label }]. Each slice draws in after the one before. */
export function donut(slices, { size = 220, stroke = 26, gap = 2.5 } = {}) {
  const total = slices.reduce((s, x) => s + x.value, 0) || 1;
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  let acc = 0;
  const arcs = slices.map((s, i) => {
    const len = Math.max(0, (s.value / total) * c - gap);
    const off = -acc;
    acc += (s.value / total) * c;
    return `<circle class="donut-seg" data-i="${i}" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${s.color}" stroke-width="${stroke}"
      stroke-dasharray="${len.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" style="--len:${len.toFixed(2)};--i:${i}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
  }).join("");
  return `<svg class="donut" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${stroke}"/>${arcs}</svg>`;
}

/** Paired bars per month: income vs spent. data: [{ label, income, spent }] */
export function bars(data, { h = 170 } = {}) {
  const max = Math.max(1, ...data.flatMap((d) => [d.income, d.spent]));
  return `<div class="bars" style="--h:${h}px">${data.map((d, i) => `
    <div class="bar-col ${d.current ? "is-now" : ""} ${d.projected ? "proj" : ""}" style="--i:${i}">
      <div class="bar-pair">
        <i class="bar bar-in" style="--v:${(d.income / max).toFixed(3)}" title="${esc(moneyShort(d.income))}"></i>
        <i class="bar bar-out" style="--v:${(d.spent / max).toFixed(3)}" title="${esc(moneyShort(d.spent))}"></i>
      </div>
      <span class="bar-label">${esc(d.label)}</span>
      <span class="bar-vals"><b class="${d.income ? "pos" : "nil"}">${d.income ? esc(moneyShort(d.income)) : "–"}</b><b class="${d.spent ? "out" : "nil"}">${d.spent ? esc(moneyShort(d.spent)) : "–"}</b></span>
    </div>`).join("")}</div>`;
}

/** Cumulative spend through the month vs an even pace to the budget. daily: cents per day. Drawn like the balance
 *  chart: labelled gridlines, value tags (spent so far, where an even pace would be, the budget), day ticks, and a
 *  strip you can drag along to read any day (balanceScrub). */
export function paceLine(daily, budget, { w = 340, h = 170, upTo = daily.length, monthKey = "" } = {}) {
  const days = daily.length;
  const cum = [];
  daily.reduce((s, v, i) => { s += v; if (i < upTo) cum.push(s); return s; }, 0);
  const step = niceStep(Math.max(1, budget, ...cum) / 3);
  const hi = Math.ceil((Math.max(1, budget, ...cum) * 1.02) / step) * step;
  const ticks = [];
  for (let v = 0; v <= hi + 1; v += step) ticks.push(v);
  const top = 14, bot = 6;
  const X = (i) => (i / Math.max(1, days - 1)) * (w - 8) + 4;
  const Y = (v) => h - bot - (v / (hi || 1)) * (h - top - bot);
  const px = (i) => (X(i) / w) * 100, py = (v) => (Y(v) / h) * 100;
  const pts = cum.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`);
  const line = pts.length ? "M" + pts.join(" L") : "";
  const area = pts.length ? `M${X(0)},${h} L${pts.join(" L")} L${X(cum.length - 1).toFixed(1)},${h} Z` : "";
  const li = cum.length - 1;
  const last = cum.length ? { x: X(li), y: Y(cum[li]) } : null;
  const even = (i) => (budget * i) / Math.max(1, days - 1);

  // tags, most important first; one that would overlap one already placed is dropped
  const tags = [];
  if (cum.length) tags.push({ x: px(li), y: py(cum[li]), text: money0(cum[li]), cls: budget && cum[li] > even(li) ? "neg" : "now" });
  if (budget && cum.length && li < days - 1) tags.push({ x: px(li), y: py(even(li)), text: "Pace " + money0(even(li)), cls: "tag-pace", below: true });
  if (budget) tags.push({ x: 100, y: py(budget), text: "Budget " + money0(budget), cls: "cap" });
  const placed = [];
  for (const t of tags) {
    const wPct = (t.text.length * 6.8 + 12) / 2.75;
    const above = (!t.below || t.y > 78) && t.y > 18;   // "below" only while there is room above the day labels
    const ty = above ? t.y - 9 : t.y + 9;
    const anchor = t.x < wPct / 2 + 1 ? "l" : t.x > 100 - wPct / 2 - 1 ? "r" : "c";
    const x0 = anchor === "l" ? t.x - 1 : anchor === "r" ? t.x - wPct + 1 : t.x - wPct / 2;
    const box = { x0, x1: x0 + wPct, y0: ty - 5.5, y1: ty + 5.5 };
    if (placed.some((p) => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0)) continue;
    placed.push({ ...box, t, ty, anchor });
  }
  const dticks = [];
  for (let d = 1; d <= days; d += 7) dticks.push(d);
  if (days - dticks.at(-1) >= 3) dticks.push(days);

  const data = esc(JSON.stringify({ vals: cum, days, start: 0, upTo: cum.length, monthKey, mode: "pace", budget, ys: cum.map((v) => +(Y(v) / h).toFixed(4)) }));
  return `<div class="bal-chart pace-chart" data-bal="${data}">
    <div class="bal-plot">
      <svg class="pace" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
        <defs><linearGradient id="paceFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="var(--accent)" stop-opacity=".45"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
        ${ticks.map((v) => `<line class="bal-grid${v === 0 ? " zero" : ""}" x1="0" x2="${w}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`).join("")}
        ${budget ? `<line class="pace-budget" x1="${X(0)}" y1="${Y(0)}" x2="${X(days - 1)}" y2="${Y(budget)}"/>
          <line class="pace-cap" x1="0" x2="${w}" y1="${Y(budget)}" y2="${Y(budget)}"/>` : ""}
        <path class="pace-area" d="${area}" fill="url(#paceFill)"/>
        <path class="pace-line" d="${line}" pathLength="1"/>
        ${last ? `<circle class="pace-dot" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="4.5"/>` : ""}
      </svg>
      <div class="bal-tags">${placed.map((p) => `<span class="bal-tag ${p.anchor} ${p.t.cls}" style="left:${p.t.x.toFixed(2)}%;top:${p.ty.toFixed(2)}%">${esc(p.t.text)}</span>`).join("")}</div>
      <div class="bal-scrub" aria-hidden="true"><i class="bal-guide"></i><i class="bal-knob"></i><span class="bal-tip"><b></b><small></small></span></div>
    </div>
    <div class="bal-y">${ticks.map((v) => `<span style="top:${py(v).toFixed(2)}%">${moneyShort(v)}</span>`).join("")}</div>
    <div class="bal-x">${dticks.map((d) => `<span style="left:${px(d - 1).toFixed(2)}%">${d}</span>`).join("")}</div>
    ${cum.length ? `<p class="bal-hint">Drag along the chart to see any day</p>` : ""}
  </div>`;
}

/** Running balance through a month: a solid line for the days that have happened, dashed for what's expected.
 *  vals: end-of-day balance in cents per day. upTo: how many days have happened. start: balance going in.
 *  monthKey ("2026-12") names the days. Draws labelled gridlines, value tags on the key points (today, the low,
 *  the month end and the biggest moves), weekly day ticks, and a strip you can drag along to read any day
 *  (wired up by balanceScrub). A zero line shows if it dips below. */
export function balanceLine(vals, { w = 340, h = 170, upTo = vals.length, start = vals[0] ?? 0, monthKey = "" } = {}) {
  const days = vals.length;
  if (!days) return "";
  // a tight, round range so a dip of a few hundred still shows; zero only joins in when it goes below
  const dmin = Math.min(...vals), dmax = Math.max(...vals);
  const step = niceStep(Math.max(dmax - dmin, Math.abs(dmax) * 0.1, 100) / 3);
  let lo = Math.floor(dmin / step) * step, hi = Math.ceil(dmax / step) * step;
  if (lo === dmin && lo !== 0) lo -= step;
  if (hi === dmax) hi += step;
  if (dmin >= 0 && lo < 0) lo = 0;
  const ticks = [];
  for (let v = lo; v <= hi + 1; v += step) ticks.push(v);
  const top = 14, bot = 8;   // room for a tag over the highest point
  const X = (i) => (i / Math.max(1, days - 1)) * (w - 8) + 4;
  const Y = (v) => h - bot - ((v - lo) / (hi - lo || 1)) * (h - top - bot);
  const px = (i) => (X(i) / w) * 100, py = (v) => (Y(v) / h) * 100;
  const pt = (v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`;
  const done = vals.slice(0, upTo), ahead = vals.slice(Math.max(0, upTo - 1));
  const line = done.length ? "M" + done.map(pt).join(" L") : "";
  const area = done.length ? `M${X(0)},${h} L${done.map(pt).join(" L")} L${X(done.length - 1).toFixed(1)},${h} Z` : "";
  const proj = upTo < days ? "M" + ahead.map((v, i) => pt(v, i + Math.max(0, upTo - 1))).join(" L") : "";
  const last = done.length ? { x: X(done.length - 1), y: Y(done.at(-1)) } : null;

  // value tags, most important first; one that would overlap a more important one is dropped
  const tags = [];
  const add = (i, text, cls = "") => tags.push({ i, v: vals[i], text, cls });
  if (upTo > 0 && upTo < days) add(upTo - 1, money0(vals[upTo - 1]), "now");
  const from = Math.max(0, upTo - 1);
  let li = from;
  for (let i = from; i < days; i++) if (vals[i] < vals[li]) li = i;
  if (li !== from) add(li, "Low " + money0(vals[li]), vals[li] < 0 ? "neg" : "low");
  add(days - 1, money0(vals[days - 1]), vals[days - 1] < 0 ? "neg" : "");
  const moves = vals.map((v, i) => ({ i, d: v - (i ? vals[i - 1] : start) }))
    .filter((m) => Math.abs(m.d) >= (hi - lo) * 0.12).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 3);
  for (const m of moves) add(m.i, (m.d > 0 ? "+" : "−") + moneyShort(Math.abs(m.d)), m.d > 0 ? "move up" : "move down");
  if (!upTo || upTo >= days) add(0, money0(vals[0]), "");
  const placed = [];
  for (const t of tags) {
    const x = px(t.i);
    // moves sit beside the jump, halfway up it; the others sit above their point (below it if there's no room)
    const isMove = t.cls.startsWith("move");
    const y = isMove ? (py(t.v) + py(t.i ? vals[t.i - 1] : start)) / 2 : py(t.v);
    const above = !isMove && y > 18;
    const ty = isMove ? y : above ? y - 9 : y + 9;
    const wPct = (t.text.length * 6.8 + 12) / 2.75;   // rough tag width in % of the ~275px plot on a phone
    const anchor = x < wPct / 2 + 1 ? "l" : x > 100 - wPct / 2 - 1 ? "r" : "c";
    const x0 = anchor === "l" ? x - 1 : anchor === "r" ? x - wPct + 1 : x - wPct / 2;
    const box = { x0: isMove ? x + 1.5 : x0, x1: (isMove ? x + 1.5 : x0) + wPct, y0: ty - 5.5, y1: ty + 5.5 };
    if (isMove && box.x1 > 100) { box.x1 = x - 1.5; box.x0 = box.x1 - wPct; }
    if (placed.some((p) => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0)) continue;
    placed.push({ ...box, t, x, ty, anchor: isMove ? (box.x0 > x ? "l" : "r") : anchor, isMove });
  }

  // weekly day ticks: 1, 8, 15, 22, 29 (and the last day when it isn't too close)
  const dticks = [];
  for (let d = 1; d <= days; d += 7) dticks.push(d);
  if (days - dticks.at(-1) >= 3) dticks.push(days);

  const data = esc(JSON.stringify({ vals, start, upTo, monthKey, ys: vals.map((v) => +(Y(v) / h).toFixed(4)) }));
  return `<div class="bal-chart" data-bal="${data}">
    <div class="bal-plot">
      <svg class="pace bal" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
        <defs><linearGradient id="balFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="var(--au-c3)" stop-opacity=".4"/><stop offset="1" stop-color="var(--au-c3)" stop-opacity="0"/></linearGradient></defs>
        ${ticks.map((v) => `<line class="bal-grid${v === 0 ? " zero" : ""}" x1="0" x2="${w}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`).join("")}
        ${lo < 0 ? `<line class="pace-cap" x1="0" x2="${w}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}"/>` : ""}
        <path class="pace-area" d="${area}" fill="url(#balFill)"/>
        ${proj ? `<path class="bal-proj" d="${proj}"/>` : ""}
        <path class="pace-line bal-line" d="${line}" pathLength="1"/>
        ${last ? `<circle class="pace-dot" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="4.5"/>` : ""}
      </svg>
      <div class="bal-tags">${placed.map((p) => `<span class="bal-tag ${p.anchor} ${p.t.cls}" style="left:${p.x.toFixed(2)}%;top:${p.ty.toFixed(2)}%">${esc(p.t.text)}</span>`).join("")}
        ${placed.filter((p) => !p.isMove && p.t.cls !== "now").map((p) => `<i class="bal-pip ${p.t.cls}" style="left:${p.x.toFixed(2)}%;top:${py(p.t.v).toFixed(2)}%"></i>`).join("")}</div>
      <div class="bal-scrub" aria-hidden="true"><i class="bal-guide"></i><i class="bal-knob"></i><span class="bal-tip"><b></b><small></small></span></div>
    </div>
    <div class="bal-y">${ticks.map((v) => `<span style="top:${py(v).toFixed(2)}%">${moneyShort(v).replace(/^/, v < 0 ? "−" : "")}</span>`).join("")}</div>
    <div class="bal-x">${dticks.map((d) => `<span style="left:${px(d - 1).toFixed(2)}%">${d}</span>`).join("")}</div>
    <p class="bal-hint">Drag along the chart to see any day</p>
  </div>`;
}

function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
const money0 = (c) => money(c, { whole: true });

/** Drag (or tap) along a balance chart to read the balance and that day's change. One small layer, moved with transform. */
export function balanceScrub(root) {
  root.querySelectorAll(".bal-chart").forEach(scrubOne);
}
// mode "pace": vals is spend so far (cumulative) and may stop before the month does (`days` long in all)
function scrubOne(el) {
  const { vals, start, upTo, monthKey, ys, mode, budget } = JSON.parse(el.dataset.bal);
  const days = JSON.parse(el.dataset.bal).days || vals.length;
  if (!vals.length) return;
  const plot = el.querySelector(".bal-plot"), scrub = el.querySelector(".bal-scrub");
  const guide = scrub.querySelector(".bal-guide"), knob = scrub.querySelector(".bal-knob"), tip = scrub.querySelector(".bal-tip");
  const vb = plot.querySelector("svg").viewBox.baseVal;
  const [y0, m0] = monthKey.split("-").map(Number);
  let day = -1, active = false;
  const show = (e) => {
    const r = plot.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - r.left - (4 / vb.width) * r.width) / (r.width * (1 - 8 / vb.width))));
    const i = Math.min(vals.length - 1, Math.round(f * (days - 1)));
    if (i === day) return;
    day = i;
    const x = ((i / Math.max(1, days - 1)) * (vb.width - 8) + 4) / vb.width * r.width;
    const y = ys[i] * r.height;
    guide.style.transform = `translateX(${x.toFixed(1)}px)`;
    knob.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    const d = vals[i] - (i ? vals[i - 1] : start);
    const date = y0 ? new Date(y0, m0 - 1, i + 1).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : `Day ${i + 1}`;
    tip.querySelector("b").textContent = money0(vals[i]);
    if (mode === "pace") {
      const pace = budget ? Math.round((budget * i) / Math.max(1, days - 1)) : 0;
      tip.querySelector("b").textContent = `${money0(vals[i])} spent`;
      tip.querySelector("b").className = budget && vals[i] > pace ? "neg" : "";
      tip.querySelector("small").textContent = `${date}${d ? ` · +${money0(d)} that day` : ""}${budget ? ` · pace ${money0(pace)}` : ""}`;
    } else {
      tip.querySelector("b").className = vals[i] < 0 ? "neg" : "";
      tip.querySelector("small").textContent = `${date}${i >= upTo ? " · expected" : ""}${d ? ` · ${d > 0 ? "+" : "−"}${money0(Math.abs(d))}` : ""}`;
    }
    const tw = tip.offsetWidth;
    tip.style.transform = `translateX(${Math.max(0, Math.min(r.width - tw, x - tw / 2)).toFixed(1)}px)`;
  };
  // the reading stays up after you lift your finger; scrolling the page or tapping elsewhere puts it away
  const hide = () => { active = false; day = -1; el.classList.remove("scrubbing"); };
  plot.addEventListener("pointerdown", (e) => { active = true; el.classList.add("scrubbing"); show(e); });
  plot.addEventListener("pointermove", (e) => { if (active) show(e); });
  plot.addEventListener("pointerup", () => { active = false; });
  plot.addEventListener("pointercancel", hide);
  const away = (e) => { if (!el.isConnected) return document.removeEventListener("pointerdown", away); if (!plot.contains(e.target)) hide(); };
  document.addEventListener("pointerdown", away);
}

/** Tiny sparkline for a list row. */
export function spark(values, color = "var(--accent)", { w = 80, h = 26 } = {}) {
  if (values.length < 2) return "";
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><path d="M${pts.join(" L")}" stroke="${color}" pathLength="1"/></svg>`;
}

/** Kick the draw-in animations in a freshly rendered subtree (they start from empty, then animate on the next frame). */
export function drawIn(root) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    root.querySelectorAll(".ring-val").forEach((c) => (c.style.strokeDashoffset = c.closest(".bring").style.getPropertyValue("--off")));
    root.querySelectorAll(".donut, .bars, .pace, .spark, .meter, .bal-chart").forEach((c) => c.classList.add("in"));
  }));
}
