import { db, monthSummary, perMonth, postDueRecurring } from "../db.js";
import { esc, money, monthName, monthBounds, thisMonth, currencySymbol, today, addPeriod } from "../fmt.js";
import { linkedRepeat } from "./category.js";
import { icon, actions, sheet, toast } from "../ui.js";
import { countUp, sparksAt, buzz, confetti, shake } from "../fx.js";
import { drawIn } from "../charts.js";

export async function render(view, ctx) {
  const { refs, month } = ctx;
  const sum = await monthSummary(month);
  const expense = refs.categories.filter((c) => c.kind === "expense");
  const budgeted = expense.filter((c) => c.budget > 0);
  const loose = expense.filter((c) => !c.budget);
  const total = budgeted.reduce((s, c) => s + c.budget, 0);
  const spentIn = budgeted.reduce((s, c) => s - (sum.byCat[c.id] || 0), 0);
  const isNow = month === thisMonth();
  const { days } = monthBounds(month);
  const pace = isNow ? new Date().getDate() / days : 1;
  const frac = total ? spentIn / total : 0;
  const R = 92, C = Math.PI * R;

  view.innerHTML = `
  <header class="top"><div class="top-titles"><small class="eyebrow">Plan the month</small><h1 class="title-glow">Budgets</h1></div></header>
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
      <small class="eyebrow">${total ? (spentIn > total ? "Over by" : "Left") : "No budgets yet"}</small>
      <b class="gauge-num" data-v0="0">${money(0, { whole: true })}</b>
      <small>${total ? `${money(spentIn, { whole: true })} of ${money(total, { whole: true })}` : "Tap a category to set one"}</small>
    </div>
  </section>

  <div class="budget-list">
    ${budgeted.map((c, i) => card(c, -(sum.byCat[c.id] || 0), pace, i)).join("")}
  </div>
  ${loose.length ? `<div class="sec-head"><h2>No budget</h2></div>
  <div class="budget-list">${loose.map((c, i) => card(c, -(sum.byCat[c.id] || 0), pace, budgeted.length + i)).join("")}</div>` : ""}
  `;

  const num = view.querySelector(".gauge-num");
  countUp(num, Math.abs(total - spentIn), (v) => money(v, { whole: true }));
  drawIn(view);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const g = view.querySelector(".gauge-val"); if (g) g.style.strokeDashoffset = g.style.getPropertyValue("--off");
    view.querySelectorAll(".liquid").forEach((l) => l.classList.add("in"));
  }));

  actions(view, {
    prev: () => ctx.setMonth(-1),
    next: () => ctx.setMonth(1),
    budget: async (el) => editBudget(ctx, refs.cat[+el.dataset.id], el, await linkedRepeat(+el.dataset.id)),
  });
}

function card(c, spent, pace, i) {
  const f = c.budget ? spent / c.budget : 0;
  const state = !c.budget ? "none" : f > 1 ? "over" : f > pace + 0.1 ? "warm" : "good";
  return `<button class="card budget-card state-${state} rise" style="--i:${Math.min(i + 1, 14)}; --c:${c.color}" data-act="budget" data-id="${c.id}">
    <div class="budget-top">
      <span class="row-ic" style="--c:${c.color}">${esc(c.emoji)}</span>
      <span class="row-main"><b>${esc(c.name)}${c.budgetAuto ? ` <em class="sched rep-tag">${icon("repeat")} Monthly payment</em>` : ""}</b><small>${c.budget ? `${money(spent, { whole: true })} of ${money(c.budget, { whole: true })}` : spent ? `${money(spent, { whole: true })} spent` : "Tap to set a budget"}</small></span>
      <span class="budget-left">${c.budget ? (f > 1 ? `<b class="neg">${money(spent - c.budget, { whole: true })}</b><small>over</small>` : `<b>${money(c.budget - spent, { whole: true })}</b><small>left</small>`) : icon("plus")}</span>
    </div>
    ${c.budget ? `<div class="liquid" style="--v:${Math.min(1, f).toFixed(3)}; --pace:${Math.min(1, pace).toFixed(3)}"><i class="liquid-fill"><i class="wave"></i></i><i class="liquid-pace"></i></div>` : ""}
  </button>`;
}

// rep = the category's own repeating payment, if it has one. The "Monthly payment" switch makes the budget a debit
// order too: Tally then adds it by itself on the date you pick, and the budget follows its amount.
function editBudget(ctx, c, from, rep) {
  let digits = String(Math.round((c.budget || 0) / 100));
  if (digits === "0") digits = "";
  const rs = { on: !!(rep && rep.active), every: rep?.every || "month" };
  const s = sheet(`
    <div class="budget-edit-head"><span class="row-ic lg" style="--c:${c.color}">${esc(c.emoji)}</span><div><small class="eyebrow">Monthly budget</small><h3>${esc(c.name)}</h3></div></div>
    <div class="amount"><span class="amount-cur">${esc(currencySymbol())}</span><span class="amount-num"></span></div>
    <div class="chips-scroll quick">${[50, 100, 200, 300, 500, 800, 1000].map((v) => `<button class="chip" data-q="${v}">${esc(currencySymbol())}${v}</button>`).join("")}</div>
    <div class="repeat-box ${rs.on ? "on" : ""}">
      <label class="set-row"><span>${icon("repeat")}<span class="stack"><b>Monthly payment</b><small>A debit order or subscription: Tally adds it for you</small></span></span>
        <span class="switch"><input type="checkbox" data-repeat ${rs.on ? "checked" : ""}><i></i></span></label>
      <div class="repeat-fields">
        <label class="field">${icon("cal")}<span class="grow">Next one</span><input class="no-jelly" type="date" name="rnext" value="${rep?.next || addPeriod(today(), "month")}"></label>
        ${rs.every !== "month" ? `<p class="fine">It repeats every ${esc(rs.every)}, so this budget is what that comes to in a month.</p>` : ""}
      </div>
    </div>
    <div class="keypad">${["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "del"].map((k) => `<button class="key no-buzz" data-key="${k}">${k === "del" ? icon("backspace") : k}</button>`).join("")}</div>
    <div class="entry-actions">${c.budget && !rs.on ? `<button class="btn btn-quiet" data-clear>No budget</button>` : ""}<button class="btn btn-primary btn-big grow" data-save>Save</button></div>`,
    { from, title: "" });
  const num = s.el.querySelector(".amount-num"), box = s.el.querySelector(".repeat-box");
  const paint = () => { num.textContent = (+digits || 0).toLocaleString(); s.el.querySelector(".amount").classList.toggle("is-zero", !+digits); };
  paint();
  s.el.querySelector("[data-repeat]").addEventListener("change", (e) => { rs.on = e.target.checked; box.classList.toggle("on", rs.on); buzz.tap(); });
  s.el.addEventListener("click", async (e) => {
    const k = e.target.closest("[data-key]")?.dataset.key, q = e.target.closest("[data-q]")?.dataset.q;
    if (k) { buzz.tap(); digits = k === "del" ? digits.slice(0, -1) : (digits + k).replace(/^0+/, "").slice(0, 7); paint(); }
    if (q) { digits = q; paint(); }
    if (e.target.closest("[data-save]") || e.target.closest("[data-clear]")) {
      const budget = e.target.closest("[data-clear]") ? 0 : (+digits || 0) * 100;
      if (rs.on && !budget) { shake(s.el.querySelector(".amount")); return; }
      const first = !c.budget && budget > 0;
      let posted = 0;
      if (rs.on) {
        // the payment's amount is the budget, worked back to its own period (a weekly one is a quarter-ish of it)
        const amount = -Math.round(budget / (perMonth(100, rs.every) / 100));
        const next = s.el.querySelector("[name=rnext]").value || addPeriod(today(), "month");
        if (rep) await db.recurring.update(rep.id, { amount, next, active: 1 });
        else {
          const acct = (await db.accounts.toArray()).find((a) => !a.archived);
          await db.recurring.add({ payee: c.name, amount, categoryId: c.id, every: "month", next, accountId: acct?.id, active: 1, fromCategory: 1 });
        }
        await db.categories.update(c.id, { budget, budgetAuto: 1 });
        posted = await postDueRecurring();
      } else {
        if (rep?.active) await db.recurring.delete(rep.id);   // switched off: stop adding it (past ones stay)
        await db.categories.update(c.id, { budget, budgetAuto: 0 });
      }
      buzz.ok();
      sparksAt(e.target.closest("button"), c.color, 14);
      await s.close();
      await ctx.refresh({ refs: true });
      if (posted) toast(`Added ${posted} that ${posted === 1 ? "was" : "were"} already due`);
      else if (first) toast(`${c.name}: ${money(budget, { whole: true })} a month`);
      const all = (await db.categories.toArray()).filter((x) => x.kind === "expense");
      if (first && all.every((x) => x.budget > 0 || x.name === "Other" || x.name === "Gifts" || x.name === "Home")) confetti({ count: 100 });
    }
  });
}
