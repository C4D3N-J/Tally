// Hand-drawn SVG charts. They draw themselves in (stroke-dashoffset / scale), all via CSS so Calm/Off can still them.
import { esc, moneyShort } from "./fmt.js";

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
    <div class="bar-col ${d.current ? "is-now" : ""}" style="--i:${i}">
      <div class="bar-pair">
        <i class="bar bar-in" style="--v:${(d.income / max).toFixed(3)}" title="${esc(moneyShort(d.income))}"></i>
        <i class="bar bar-out" style="--v:${(d.spent / max).toFixed(3)}" title="${esc(moneyShort(d.spent))}"></i>
      </div>
      <span class="bar-label">${esc(d.label)}</span>
    </div>`).join("")}</div>`;
}

/** Cumulative spend through the month vs an even pace to the budget. daily: cents per day. */
export function paceLine(daily, budget, { w = 340, h = 150, upTo = daily.length } = {}) {
  const days = daily.length;
  const cum = [];
  daily.reduce((s, v, i) => { s += v; if (i < upTo) cum.push(s); return s; }, 0);
  const max = Math.max(1, budget, ...cum) * 1.08;
  const X = (i) => (i / (days - 1)) * (w - 8) + 4;
  const Y = (v) => h - 6 - (v / max) * (h - 16);
  const pts = cum.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`);
  const line = pts.length ? "M" + pts.join(" L") : "";
  const area = pts.length ? `M${X(0)},${h} L${pts.join(" L")} L${X(cum.length - 1).toFixed(1)},${h} Z` : "";
  const last = cum.length ? { x: X(cum.length - 1), y: Y(cum[cum.length - 1]) } : null;
  return `<svg class="pace" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <defs><linearGradient id="paceFill" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="var(--accent)" stop-opacity=".45"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    ${budget ? `<line class="pace-budget" x1="${X(0)}" y1="${Y(0)}" x2="${X(days - 1)}" y2="${Y(budget)}"/>
      <line class="pace-cap" x1="0" x2="${w}" y1="${Y(budget)}" y2="${Y(budget)}"/>` : ""}
    <path class="pace-area" d="${area}" fill="url(#paceFill)"/>
    <path class="pace-line" d="${line}" pathLength="1"/>
    ${last ? `<circle class="pace-dot" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="4.5"/>` : ""}
  </svg>`;
}

/** Running balance through a month: a solid line for the days that have happened, dashed for what's expected.
 *  vals: end-of-day balance in cents per day. upTo: how many days have happened. A zero line shows if it dips below. */
export function balanceLine(vals, { w = 340, h = 150, upTo = vals.length } = {}) {
  const days = vals.length;
  const lo = Math.min(0, ...vals), hi = Math.max(1, ...vals);
  const pad = (hi - lo) * 0.08 || 1;
  const X = (i) => (i / Math.max(1, days - 1)) * (w - 8) + 4;
  const Y = (v) => h - 6 - ((v - lo + pad) / (hi - lo + pad * 2)) * (h - 16);
  const pt = (v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`;
  const done = vals.slice(0, upTo), ahead = vals.slice(Math.max(0, upTo - 1));
  const line = done.length ? "M" + done.map(pt).join(" L") : "";
  const area = done.length ? `M${X(0)},${h} L${done.map(pt).join(" L")} L${X(done.length - 1).toFixed(1)},${h} Z` : "";
  const proj = upTo < days ? "M" + ahead.map((v, i) => pt(v, i + Math.max(0, upTo - 1))).join(" L") : "";
  const last = done.length ? { x: X(done.length - 1), y: Y(done.at(-1)) } : null;
  return `<svg class="pace bal" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <defs><linearGradient id="balFill" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="var(--au-c3)" stop-opacity=".4"/><stop offset="1" stop-color="var(--au-c3)" stop-opacity="0"/></linearGradient></defs>
    ${lo < 0 ? `<line class="pace-cap" x1="0" x2="${w}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}"/>` : ""}
    <path class="pace-area" d="${area}" fill="url(#balFill)"/>
    ${proj ? `<path class="bal-proj" d="${proj}"/>` : ""}
    <path class="pace-line bal-line" d="${line}" pathLength="1"/>
    ${last ? `<circle class="pace-dot" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="4.5"/>` : ""}
  </svg>`;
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
    root.querySelectorAll(".donut, .bars, .pace, .spark, .meter").forEach((c) => c.classList.add("in"));
  }));
}
