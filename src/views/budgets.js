import { db, monthSummary, monthPlan } from "../db.js";
import { esc, money, monthName, monthBounds, thisMonth, currencySymbol, today, shortDate } from "../fmt.js";
import { editCategory } from "./category.js";
import { pickSheet } from "../pickers.js";
import { padHtml, wirePad } from "../amountpad.js";
import { icon, actions, sheet, toast } from "../ui.js";
import { sparksAt, buzz } from "../fx.js";
import { drawIn } from "../charts.js";
import { loadGoals, goalsSection, editGoal } from "./goals.js";
import { openEntry } from "./entry.js";

// Budgets & recurring payments: the month's plan. Budgets are money you expect to spend in a category at some point
// in the month (Groceries R500). Recurring payments go out on a set date (debit orders, subscriptions). The gauge
// adds both up: what you've planned to spend this month, and how much of it has gone.
export async function render(view, ctx) {
  const { refs, month } = ctx;
  const [sum, plan, reps, goals] = await Promise.all([monthSummary(month), monthPlan(refs.categories), db.recurring.orderBy("next").toArray(), loadGoals()]);
  const expense = refs.categories.filter((c) => c.kind === "expense");
  const budgeted = expense.filter((c) => c.budget > 0);
  const repCats = new Set(reps.filter((r) => r.active && r.amount <= 0 && !r.saved).map((r) => r.categoryId));
  const loose = expense.filter((c) => !c.budget && !repCats.has(c.id));
  const total = plan.total;
  const planned = new Set([...budgeted.map((c) => c.id), ...[...repCats]]);
  const spentIn = [...planned].reduce((s, id) => s - Math.min(0, sum.byCat[id] || 0), 0);
  const isNow = month === thisMonth();
  const { days } = monthBounds(month);
  const pace = isNow ? new Date().getDate() / days : 1;
  const R = 92;
  // this page is the spending plan, so only money going out: repeating income (salary) lives in Settings > Repeating
  // (repeating saves live there too: they aren't spending)
  const repList = reps.filter((r) => !r.saved && (r.amount < 0 || (!r.amount && refs.cat[r.categoryId]?.kind !== "income")));

  view.innerHTML = `
  <header class="top"><div class="top-titles"><small class="eyebrow">Plan the month</small><h1 class="title-glow title-long">Budgets &amp; recurring payments</h1></div>
    <button class="icon-btn" data-act="settings" aria-label="Settings">${icon("gear")}</button></header>
  <div class="month-switch">
    <button class="icon-btn sm" data-act="prev" aria-label="Previous month">${icon("left")}</button>
    <span class="month-name">${esc(monthName(month))}</span>
    <button class="icon-btn sm" data-act="next" aria-label="Next month" ${month >= ctx.lastMonth ? "disabled" : ""}>${icon("right")}</button>
  </div>

  <section class="card gauge-card tilt rim rise" style="--i:0">
    <svg class="gauge" viewBox="0 0 220 124" aria-hidden="true">
      <path class="gauge-track" d="M18 112 A ${R} ${R} 0 0 1 202 112"/>
      ${gaugeArcs(gaugeSegments(sum.list, planned, refs.cat, total ? Math.min(1, spentIn / total) : 0), R)}
      ${total && isNow ? `<line class="gauge-pace" x1="110" y1="${112 - R + 9}" x2="110" y2="${112 - R - 9}" transform="rotate(${-90 + 180 * pace} 110 112)"/>` : ""}
    </svg>
    <div class="gauge-center">
      <small class="eyebrow">${total ? "Planned this month" : "Nothing planned yet"}</small>
      <b class="gauge-num">${money(-total, { whole: true })}</b>
      <small>${total ? (spentIn > total ? `${money(spentIn - total, { whole: true })} over plan` : `${money(spentIn, { whole: true })} gone · ${money(total - spentIn, { whole: true })} to go`) : "Add a budget or a recurring payment"}</small>
    </div>
    ${total ? `<div class="plan-split"><span><i class="dot-b"></i>Budgets <b>${money(plan.budgets, { whole: true })}</b></span><span><i class="dot-r"></i>Recurring <b>${money(plan.recurring, { whole: true })}</b></span></div>` : ""}
  </section>

  <div class="sec-head"><h2>Budgets</h2><small class="sec-note">Any day in the month</small></div>
  <div class="budget-list">
    ${budgeted.map((c, i) => card(c, -(sum.byCat[c.id] || 0), pace, i)).join("")}
    <button class="card add-plan rise" style="--i:${budgeted.length + 1}" data-act="addBudget">${icon("plus")}<span>Add a budget</span></button>
  </div>

  <div class="sec-head"><h2>Recurring payments</h2><small class="sec-note">On a set date</small></div>
  <div class="budget-list">
    ${repList.length ? `<div class="card list-card rise" style="--i:${budgeted.length + 2}">${repList.map((r) => repRow(r, refs, sum, month)).join("")}</div>` : ""}
    <button class="card add-plan rise" style="--i:${budgeted.length + 3}" data-act="addRepeat">${icon("plus")}<span>Add a recurring payment</span></button>
  </div>

  ${goalsSection(goals, budgeted.length + 4)}

  ${loose.length ? `<div class="sec-head"><h2>No plan yet</h2></div>
  <div class="budget-list">${loose.map((c, i) => card(c, -(sum.byCat[c.id] || 0), pace, budgeted.length + 4 + i)).join("")}</div>` : ""}
  `;

  drawIn(view);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    view.querySelector(".gauge")?.classList.add("in");
    view.querySelectorAll(".liquid").forEach((l) => l.classList.add("in"));
  }));

  actions(view, {
    settings: () => ctx.go("settings"),
    prev: () => ctx.setMonth(-1),
    next: () => ctx.setMonth(1),
    budget: (el) => editBudget(ctx, refs.cat[+el.dataset.id], el),
    addBudget: async (el) => {
      const free = expense.filter((c) => !c.budget);
      const v = await pickSheet({ title: "Budget for which category?", from: el,
        options: [...free.map((c) => ({ value: String(c.id), label: `${c.emoji} ${c.name}` })), { value: "new", label: "＋ New category…" }] });
      if (!v) return;
      const id = v === "new" ? await editCategory(ctx, null, el, { kind: "expense" }) : +v;
      if (id) editBudget(ctx, (await db.categories.get(id)), el);
    },
    addRepeat: (el) => editCategory(ctx, null, el, { kind: "expense", repeat: true }),
    goal: async (el) => { if (await editGoal(ctx, goals.find((g) => g.id === +el.dataset.id), el, { openEntry })) ctx.refresh(); },
    addGoal: async (el) => { if (await editGoal(ctx, null, el)) ctx.refresh(); },
    rep: async (el) => {
      const r = reps.find((x) => x.id === +el.dataset.id);
      if (r.fromCategory && refs.cat[r.categoryId]) editCategory(ctx, refs.cat[r.categoryId], el);
      else (await import("./settings.js")).editRecurring(ctx, r, el);
    },
  });
}

// ---- the gauge: filled in the order the money went, each stretch in its category's colour ------------------------
// Spending in planned categories, oldest first, with back-to-back spends in the same category joined into one stretch.
// Each stretch is as long as its share of what's gone; the whole fill is what's gone over what's planned (full when
// over plan). Neighbouring colours blend into each other, and a stretch long enough carries its category's emoji, so
// two categories that share a colour can still be told apart.
function gaugeSegments(list, planned, cats, fill) {
  const runs = [];
  const spends = list.filter((t) => t.amount < 0 && !t.transfer && planned.has(t.categoryId) && cats[t.categoryId])
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  for (const t of spends) {
    const last = runs.at(-1);
    if (last && last.id === t.categoryId) last.v -= t.amount;
    else runs.push({ id: t.categoryId, v: -t.amount, color: cats[t.categoryId].color, emoji: cats[t.categoryId].emoji });
  }
  const gross = runs.reduce((s, r) => s + r.v, 0);
  if (!gross || fill <= 0) return [];
  let f = 0;
  return runs.map((r) => { const f0 = f; f += (r.v / gross) * fill; return { ...r, f0, f1: f }; }).filter((s) => s.f1 - s.f0 > 1e-4);
}

/** Mix two colours half and half (hex in, hex out; anything else is left to CSS). */
function mix(a, b) {
  const hex = (c) => { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c || ""); if (!m) return null; let h = m[1]; if (h.length === 3) h = [...h].map((x) => x + x).join(""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
  const x = hex(a), y = hex(b);
  if (!x || !y) return `color-mix(in oklab, ${a}, ${b})`;
  return "#" + x.map((v, i) => Math.round((v + y[i]) / 2).toString(16).padStart(2, "0")).join("");
}

function gaugeArcs(segs, R) {
  if (!segs.length) return "";
  const P = (f) => { const a = Math.PI * (1 - f); return [110 + R * Math.cos(a), 112 - R * Math.sin(a)].map((v) => +v.toFixed(2)); };
  // draw in like one stroke that slows at the end: each stretch gets its slice of the time (ease-out cubic)
  const end = segs.at(-1).f1, T = 1.5, at = (f) => 1 - Math.cbrt(1 - f / end);
  let defs = "", arcs = "", tags = "";
  segs.forEach((s, i) => {
    const [x0, y0] = P(s.f0), [x1, y1] = P(s.f1), [mx, my] = P((s.f0 + s.f1) / 2);
    const len = Math.PI * R * (s.f1 - s.f0);
    const from = i ? mix(segs[i - 1].color, s.color) : s.color, to = i < segs.length - 1 ? mix(s.color, segs[i + 1].color) : s.color;
    const d = (0.1 + T * at(s.f0)).toFixed(3), t = Math.max(0.05, T * (at(s.f1) - at(s.f0))).toFixed(3);
    defs += `<linearGradient id="gseg${i}" gradientUnits="userSpaceOnUse" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}">
      <stop offset="0" style="stop-color:${esc(from)}"/><stop offset=".5" style="stop-color:${esc(s.color)}"/><stop offset="1" style="stop-color:${esc(to)}"/></linearGradient>`;
    arcs += `<path class="gauge-seg" d="M${x0} ${y0} A ${R} ${R} 0 0 1 ${x1} ${y1}" stroke="url(#gseg${i})" style="--len:${len.toFixed(2)};--d:${d}s;--t:${t}s"/>`;
    if (len >= 20) tags += `<g class="gauge-tag" style="--d:${(+d + +t).toFixed(3)}s"><circle cx="${mx}" cy="${my}" r="7.4"/><text x="${mx}" y="${(my + 0.6).toFixed(2)}">${esc(s.emoji)}</text></g>`;
  });
  return `<defs>${defs}</defs>${arcs}${tags}`;
}

function repRow(r, refs, sum, month) {
  const c = refs.cat[r.categoryId];
  const paid = sum.list.some((t) => (t.recurringId === r.id || (r.fromCategory && t.categoryId === r.categoryId)) && t.date <= today());
  const income = r.amount > 0;
  const on = r.moved?.[r.next] || r.next;   // the next one may be moved to another day, just this once
  const when = !r.active ? "Paused" : on.slice(0, 7) === month ? `${income ? "Expected" : "Due"} ${shortDate(on)}` : `Next ${shortDate(on)}`;
  const own = r.active && r.next.slice(0, 7) === month ? r.once?.[r.next] : null;   // a different amount for this one only
  const amt = own ?? r.amount;
  return `<button class="up-row ${r.active ? "" : "off"}" data-act="rep" data-id="${r.id}">
    <span class="row-ic" style="--c:${c?.color || "#64748b"}">${esc(c?.emoji || "↻")}</span>
    <span class="row-main"><b>${esc(c && r.fromCategory ? c.name : r.payee)}</b><small>Every ${esc(r.every)} · ${esc(when)}${own != null ? ` · usually ${esc(money(Math.abs(r.amount), { whole: true }))}` : ""}${paid ? ` · <span class="pos">${income ? "received" : "paid"} this month</span>` : ""}</small></span>
    <span class="row-amt ${amt > 0 ? "pos" : ""}">${amt ? money(amt, { sign: true }) : `<small class="text-ink-3">amount from the first one</small>`}</span></button>`;
}

function card(c, spent, pace, i) {
  const f = c.budget ? spent / c.budget : 0;
  const state = !c.budget ? "none" : f > 1 ? "over" : f > pace + 0.1 ? "warm" : "good";
  return `<button class="card budget-card state-${state} rise" style="--i:${Math.min(i + 1, 14)}; --c:${c.color}" data-act="budget" data-id="${c.id}">
    <div class="budget-top">
      <span class="row-ic" style="--c:${c.color}">${esc(c.emoji)}</span>
      <span class="row-main"><b>${esc(c.name)}</b><small>${c.budget ? `${money(spent, { whole: true })} of ${money(c.budget, { whole: true })}` : spent ? `${money(spent, { whole: true })} spent` : "Tap to set a budget"}</small></span>
      <span class="budget-left">${c.budget ? (f > 1 ? `<b class="neg">${money(spent - c.budget, { whole: true })}</b><small>over</small>` : `<b>${money(c.budget - spent, { whole: true })}</b><small>left</small>`) : icon("plus")}</span>
    </div>
    ${c.budget ? `<div class="liquid" style="--v:${Math.min(1, f).toFixed(3)}; --pace:${Math.min(1, pace).toFixed(3)}"><i class="liquid-fill"><i class="wave"></i></i><i class="liquid-pace"></i></div>` : ""}
  </button>`;
}

function editBudget(ctx, c, from) {
  const s = sheet(`
    <div class="budget-edit-head"><span class="row-ic lg" style="--c:${c.color}">${esc(c.emoji)}</span><div><small class="eyebrow">Monthly budget</small><h3>${esc(c.name)}</h3></div></div>
    <p class="fine" style="margin:0 0 6px">What you expect to spend on this over the month, on any day. For a payment on a set date, add a recurring payment instead.</p>
    ${padHtml()}
    <div class="chips-scroll quick">${[50, 100, 200, 300, 500, 800, 1000].map((v) => `<button type="button" class="chip" data-q="${v}">${esc(currencySymbol())}${v}</button>`).join("")}</div>
    <div class="entry-actions">${c.budget ? `<button class="btn btn-quiet" data-clear>No budget</button>` : ""}<button class="btn btn-primary btn-big grow" data-save>Save</button></div>`,
    { from, title: "" });
  const pad = wirePad(s.el, c.budget || 0, { minCents: 0 });
  s.el.addEventListener("click", async (e) => {
    const q = e.target.closest("[data-q]")?.dataset.q;
    if (q) { buzz.tap(); pad.set(+q * 100); }
    if (e.target.closest("[data-save]") || e.target.closest("[data-clear]")) {
      const clear = !!e.target.closest("[data-clear]");
      if (!clear && pad.cents() !== null && !pad.valid()) { pad.shake(); return; }
      const budget = clear ? 0 : Math.max(0, pad.cents() || 0);
      const first = !c.budget && budget > 0;
      await db.categories.update(c.id, { budget, budgetAuto: 0 });
      buzz.ok();
      sparksAt(e.target.closest("button"), c.color, 14);
      await s.close();
      await ctx.refresh({ refs: true });
      if (first) toast(`${c.name}: ${money(budget, { whole: true })} a month`);
    }
  });
}
