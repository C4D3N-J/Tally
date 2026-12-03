import { db, monthSummary, monthPlan } from "../db.js";
import { esc, money, monthName, monthBounds, thisMonth, currencySymbol, today, shortDate } from "../fmt.js";
import { editCategory } from "./category.js";
import { pickSheet } from "../pickers.js";
import { icon, actions, sheet, toast } from "../ui.js";
import { sparksAt, buzz } from "../fx.js";
import { drawIn } from "../charts.js";

// Budgets & recurring payments: the month's plan. Budgets are money you expect to spend in a category at some point
// in the month (Groceries R500). Recurring payments go out on a set date (debit orders, subscriptions). The gauge
// adds both up: what you've planned to spend this month, and how much of it has gone.
export async function render(view, ctx) {
  const { refs, month } = ctx;
  const [sum, plan, reps] = await Promise.all([monthSummary(month), monthPlan(refs.categories), db.recurring.orderBy("next").toArray()]);
  const expense = refs.categories.filter((c) => c.kind === "expense");
  const budgeted = expense.filter((c) => c.budget > 0);
  const repCats = new Set(reps.filter((r) => r.active).map((r) => r.categoryId));
  const loose = expense.filter((c) => !c.budget && !repCats.has(c.id));
  const total = plan.total;
  const planned = new Set([...budgeted.map((c) => c.id), ...[...repCats]]);
  const spentIn = [...planned].reduce((s, id) => s - Math.min(0, sum.byCat[id] || 0), 0);
  const isNow = month === thisMonth();
  const { days } = monthBounds(month);
  const pace = isNow ? new Date().getDate() / days : 1;
  const frac = total ? spentIn / total : 0;
  const R = 92, C = Math.PI * R;
  const repList = [...reps.filter((r) => r.amount <= 0), ...reps.filter((r) => r.amount > 0)];

  view.innerHTML = `
  <header class="top"><div class="top-titles"><small class="eyebrow">Plan the month</small><h1 class="title-glow title-long">Budgets &amp; recurring payments</h1></div></header>
  <div class="month-switch">
    <button class="icon-btn sm" data-act="prev" aria-label="Previous month">${icon("left")}</button>
    <span class="month-name">${esc(monthName(month))}</span>
    <button class="icon-btn sm" data-act="next" aria-label="Next month" ${month >= ctx.lastMonth ? "disabled" : ""}>${icon("right")}</button>
  </div>

  <section class="card gauge-card tilt rim rise" style="--i:0">
    <svg class="gauge" viewBox="0 0 220 124" aria-hidden="true">
      <defs><linearGradient id="gaugeGrad" x1="0" x2="1"><stop offset="0" stop-color="var(--accent)"/><stop offset=".6" stop-color="var(--au-c2)"/><stop offset="1" stop-color="${frac > 1 ? "var(--bad)" : "var(--au-c3)"}"/></linearGradient></defs>
      <path class="gauge-track" d="M18 112 A ${R} ${R} 0 0 1 202 112"/>
      <path class="gauge-val" d="M18 112 A ${R} ${R} 0 0 1 202 112" stroke="url(#gaugeGrad)" style="--c:${C.toFixed(1)};--off:${(C * (1 - Math.min(1, frac))).toFixed(1)}"/>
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

  ${loose.length ? `<div class="sec-head"><h2>No plan yet</h2></div>
  <div class="budget-list">${loose.map((c, i) => card(c, -(sum.byCat[c.id] || 0), pace, budgeted.length + 4 + i)).join("")}</div>` : ""}
  `;

  drawIn(view);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const g = view.querySelector(".gauge-val"); if (g) g.style.strokeDashoffset = g.style.getPropertyValue("--off");
    view.querySelectorAll(".liquid").forEach((l) => l.classList.add("in"));
  }));

  actions(view, {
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
    rep: async (el) => {
      const r = reps.find((x) => x.id === +el.dataset.id);
      if (r.fromCategory && refs.cat[r.categoryId]) editCategory(ctx, refs.cat[r.categoryId], el);
      else (await import("./settings.js")).editRecurring(ctx, r, el);
    },
  });
}

function repRow(r, refs, sum, month) {
  const c = refs.cat[r.categoryId];
  const paid = sum.list.some((t) => (t.recurringId === r.id || (r.fromCategory && t.categoryId === r.categoryId)) && t.date <= today());
  const when = !r.active ? "Paused" : r.next.slice(0, 7) === month ? `Due ${shortDate(r.next)}` : `Next ${shortDate(r.next)}`;
  return `<button class="up-row ${r.active ? "" : "off"}" data-act="rep" data-id="${r.id}">
    <span class="row-ic" style="--c:${c?.color || "#64748b"}">${esc(c?.emoji || "↻")}</span>
    <span class="row-main"><b>${esc(c && r.fromCategory ? c.name : r.payee)}</b><small>Every ${esc(r.every)} · ${esc(when)}${paid ? ` · <span class="pos">paid this month</span>` : ""}</small></span>
    <span class="row-amt ${r.amount > 0 ? "pos" : ""}">${r.amount ? money(r.amount, { sign: true }) : `<small class="text-ink-3">amount from the first one</small>`}</span></button>`;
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
  let digits = String(Math.round((c.budget || 0) / 100));
  if (digits === "0") digits = "";
  const s = sheet(`
    <div class="budget-edit-head"><span class="row-ic lg" style="--c:${c.color}">${esc(c.emoji)}</span><div><small class="eyebrow">Monthly budget</small><h3>${esc(c.name)}</h3></div></div>
    <p class="fine" style="margin:0 0 6px">What you expect to spend on this over the month, on any day. For a payment on a set date, add a recurring payment instead.</p>
    <div class="amount"><span class="amount-cur">${esc(currencySymbol())}</span><span class="amount-num"></span></div>
    <div class="chips-scroll quick">${[50, 100, 200, 300, 500, 800, 1000].map((v) => `<button class="chip" data-q="${v}">${esc(currencySymbol())}${v}</button>`).join("")}</div>
    <div class="keypad">${["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "del"].map((k) => `<button class="key no-buzz" data-key="${k}">${k === "del" ? icon("backspace") : k}</button>`).join("")}</div>
    <div class="entry-actions">${c.budget ? `<button class="btn btn-quiet" data-clear>No budget</button>` : ""}<button class="btn btn-primary btn-big grow" data-save>Save</button></div>`,
    { from, title: "" });
  const num = s.el.querySelector(".amount-num");
  const paint = () => { num.textContent = (+digits || 0).toLocaleString(); s.el.querySelector(".amount").classList.toggle("is-zero", !+digits); };
  paint();
  s.el.addEventListener("click", async (e) => {
    const k = e.target.closest("[data-key]")?.dataset.key, q = e.target.closest("[data-q]")?.dataset.q;
    if (k) { buzz.tap(); digits = k === "del" ? digits.slice(0, -1) : (digits + k).replace(/^0+/, "").slice(0, 7); paint(); }
    if (q) { digits = q; paint(); }
    if (e.target.closest("[data-save]") || e.target.closest("[data-clear]")) {
      const budget = e.target.closest("[data-clear]") ? 0 : (+digits || 0) * 100;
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
