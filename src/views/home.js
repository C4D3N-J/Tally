import { db, monthSummary, balances, upcoming, monthPlan, cashTimelineData } from "../db.js";
import { esc, money, monthName, thisMonth, monthBounds, today, daysUntil, shortDate, greeting } from "../fmt.js";
import { ring, drawIn } from "../charts.js";
import { icon, actions } from "../ui.js";
import { countUp, confetti } from "../fx.js";
import { txnRow, swipeRows, txnLook } from "./rows.js";
import { openEntry } from "./entry.js";
import { deleteWithUndo } from "./activity.js";
import { wrappedToOffer } from "./wrapped.js";
import { bankSupported } from "../bank.js";

export async function render(view, ctx) {
  const { refs, month } = ctx;
  const [sum, bal, next, count, plan, cash, wrapKey, inbox] = await Promise.all([monthSummary(month), balances(), upcoming(5), db.txns.count(), monthPlan(refs.categories), cashTimelineData(), wrappedToOffer(),
    bankSupported ? import("./bankinbox.js").then((m) => m.bankInbox(refs)) : null]);
  const budgeted = refs.categories.filter((c) => c.kind === "expense" && c.budget > 0);
  // the plan: budgets (any day in the month) + recurring payments (set dates), and what's gone from those so far
  const budgetTotal = plan.total;
  const plannedIds = new Set([...budgeted.map((c) => c.id), ...plan.reps.map((r) => r.categoryId)]);
  const spentPlanned = [...plannedIds].reduce((s, id) => s - Math.min(0, sum.byCat[id] || 0), 0);
  const isNow = month === thisMonth();
  const { days } = monthBounds(month);
  const dayNo = isNow ? new Date().getDate() : month < thisMonth() ? days : 0;
  const left = budgetTotal - spentPlanned;
  const daysLeft = isNow ? days - dayNo + 1 : 0;
  const pace = budgetTotal ? dayNo / days : 0;
  const usedFrac = budgetTotal ? spentPlanned / budgetTotal : 0;
  const mood = !budgetTotal ? "calm" : usedFrac > 1 ? "over" : usedFrac > pace + 0.08 ? "warm" : "good";
  // only what's actually gone out or come in (up to today); scheduled ones show under Coming up instead
  const recent = sum.list.filter((t) => t.date <= today()).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).slice(0, 6);

  // The big number: what you'll have left at the end of the month. For this month that's your balance right now, plus
  // income still to come (repeating income like salary, and anything scheduled), minus what's still to go out on a
  // date (repeating payments and scheduled ones). Budgets don't come off until you actually spend in them: a R500
  // Groceries budget with R100 spent takes off R100, not R500. A past month shows what it ended with; a later month
  // starts from what this one is expected to leave.
  const t = today();
  const cm = cash.months.find((m) => m.key === month);
  const { toCome, toGo, inSoFar, outSoFar } = monthAhead(cm, t);
  const from = isNow ? bal.total : (cm?.start ?? bal.total);
  const endValue = month < thisMonth() ? (cm?.end ?? bal.total) : from + toCome - toGo;
  const monthIn = cm ? cm.income : sum.income, monthOut = cm ? cm.spent : sum.spent;
  const heroLabel = `${month < thisMonth() ? "Ended" : "Left at the end of"} ${monthName(month)}`;
  const heroValue = endValue;
  const sumLine = month < thisMonth()
    ? `Came in with ${money(from, { whole: true })} · +${money(monthIn, { whole: true })} in · −${money(monthOut, { whole: true })} out`
    : `${money(from, { whole: true })} ${isNow ? "now" : "to start"} · +${money(toCome, { whole: true })} to come · −${money(toGo, { whole: true })} to go`;

  view.innerHTML = `
  <header class="top">
    <div class="top-titles"><small class="eyebrow">${esc(greeting())}</small><h1 class="title-glow">Tally</h1></div>
    <button class="icon-btn" data-act="settings" aria-label="Settings">${icon("gear")}</button>
  </header>

  <div class="month-switch" role="group" aria-label="Month">
    <button class="icon-btn sm" data-act="prev" aria-label="Previous month">${icon("left")}</button>
    <span class="month-name">${esc(monthName(month))}</span>
    <button class="icon-btn sm" data-act="next" aria-label="Next month" ${month >= ctx.lastMonth ? "disabled" : ""}>${icon("right")}</button>
  </div>

  ${inbox?.html || ""}

  ${count === 0 && !next.length && !bal.accounts.some((a) => a.opening) ? emptyState() : `
  <section class="card hero tilt rim mood-${mood} rise" style="--i:0">
    <div class="hero-glow" aria-hidden="true"></div>
    <small class="eyebrow">${esc(heroLabel)}</small>
    <div class="hero-num ${heroValue < 0 ? "neg" : ""}" data-count="${heroValue}" data-signed="0">${money(0)}</div>
    <div class="hero-sum">${esc(sumLine)}</div>
    ${budgetTotal ? `
      <div class="meter" style="--v:${Math.min(1, usedFrac).toFixed(3)}; --pace:${pace.toFixed(3)}">
        <i class="meter-fill"></i>${isNow ? `<i class="meter-pace" title="Where you'd be at an even pace"></i>` : ""}
      </div>
      <div class="hero-sub"><span>${money(spentPlanned, { whole: true })} gone of ${money(budgetTotal, { whole: true })} planned</span>
        <span class="${left < 0 ? "neg" : ""}">${left < 0 ? `${money(-left, { whole: true })} over plan` : `${money(left, { whole: true })} left in plan`}</span></div>` : `
      <div class="hero-sub"><span>Add budgets or recurring payments to plan the month</span></div>`}
    <div class="hero-stats">
      <div><small>${icon("down", "pos")} In</small><b class="pos">${money(monthIn, { whole: true })}</b>${monthIn > inSoFar ? `<small class="hero-so">${money(inSoFar, { whole: true })} so far</small>` : ""}</div>
      <div><small>${icon("up")} Out</small><b>${money(monthOut, { whole: true })}</b>${monthOut > outSoFar ? `<small class="hero-so">${money(outSoFar, { whole: true })} so far</small>` : ""}</div>
      <button class="hero-bal" data-act="balance" aria-label="Set your balance"><small>${icon("wallet")} Balance ${icon("edit", "dim")}</small><b class="${bal.total < 0 ? "neg" : ""}">${money(bal.total, { whole: true })}</b><small class="hero-so ${bal.saved ? "save" : ""}">${bal.saved ? `${money(bal.saved, { whole: true })} in savings` : "right now"}</small></button>
    </div>
  </section>

  <button class="card home-test rise" style="--i:1" data-act="testBuy"><span class="home-test-ic" aria-hidden="true">🛍️</span>
    <span class="stack"><b>Test a purchase</b><small>See if you can afford something before you buy it</small></span>${icon("right")}</button>

  ${budgeted.length ? `
  ${wrapKey && month === thisMonth() ? `<button class="card wr-promo rise" style="--i:1" data-act="wrapped" data-k="${wrapKey}"><span class="wr-promo-ic" aria-hidden="true">🎁</span>
    <span class="stack"><b>Your ${esc(monthName(wrapKey).split(" ")[0])}, wrapped</b><small>How last month went, in a few taps</small></span>${icon("right")}</button>` : ""}

  <section class="rise" style="--i:1">
    <div class="sec-head"><h2>Budgets</h2><button class="link" data-act="budgets">All ${icon("right")}</button></div>
    <div class="ring-scroll chips-scroll">
      ${budgeted.map((c) => ({ c, spent: -(sum.byCat[c.id] || 0) })).sort((a, b) => b.spent / b.c.budget - a.spent / a.c.budget).map(({ c, spent }, i) => {
        const f = spent / c.budget;
        return `<button class="ring-card tilt" data-act="budgets" style="--i:${i}; --c:${c.color}">
          ${ring(f, f > 1 ? "var(--bad)" : f > 0.85 ? "var(--warn)" : c.color, { size: 66, stroke: 7, label: c.emoji })}
          <b>${esc(c.name)}</b><small class="${f > 1 ? "neg" : ""}">${f > 1 ? money(spent - c.budget, { whole: true }) + " over" : money(c.budget - spent, { whole: true }) + " left"}</small></button>`;
      }).join("")}
    </div>
  </section>` : ""}

  ${next.length ? `
  <section class="rise" style="--i:2">
    <div class="sec-head"><h2>Coming up</h2><button class="link" data-act="recurring">Manage ${icon("right")}</button></div>
    <div class="card list-card">
      ${next.map((r) => { const c = refs.cat[r.categoryId]; const d = daysUntil(r.next); const L = r.saved ? txnLook(r, refs) : null; return `
        <div class="up-row"><span class="row-ic" style="--c:${L ? L.color : c?.color || "#64748b"}">${esc(L ? L.emoji : c?.emoji || "↻")}</span>
        <span class="row-main"><b>${esc(r.payee || L?.title || "")}</b><small>${d <= 0 ? "Today" : d === 1 ? "Tomorrow" : `In ${d} days · ${esc(shortDate(r.next))}`}${L ? " · " + esc(L.cat) : ""}</small></span>
        ${L ? L.amt : `<span class="row-amt ${r.amount > 0 ? "pos" : ""}">${r.amount ? money(r.amount, { sign: true }) : `<small class="text-ink-3">amount from next one</small>`}</span>`}</div>`; }).join("")}
    </div>
  </section>` : ""}

  <section class="rise" style="--i:3">
    <div class="sec-head"><h2>Recent</h2><button class="link" data-act="activity">See all ${icon("right")}</button></div>
    <div class="card list-card rows">${recent.length ? recent.map((t, i) => txnRow(t, refs, i, { date: true })).join("") : `<p class="empty-line">Nothing yet in ${esc(monthName(month))}.</p>`}</div>
  </section>`}
  `;

  // numbers roll, rings draw
  const hn = view.querySelector(".hero-num");
  if (hn) countUp(hn, +hn.dataset.count, (v) => money(v, { sign: hn.dataset.signed === "1" }), { from: ctx.lastHero ?? 0 });
  if (hn) ctx.lastHero = +hn.dataset.count;
  drawIn(view);

  // A month that finished under budget gets a little celebration, once
  if (budgetTotal && !isNow && month < thisMonth() && left >= 0 && sum.spent > 0) {
    const key = "cheered-" + month;
    if (!sessionStorage.getItem(key)) { sessionStorage.setItem(key, "1"); setTimeout(() => confetti({ count: 120 }), 500); }
  }

  actions(view, {
    settings: () => ctx.go("settings"),
    prev: () => ctx.setMonth(-1),
    next: () => ctx.setMonth(1),
    budgets: () => ctx.go("budgets"),
    activity: () => ctx.go("activity"),
    recurring: () => ctx.go("budgets"),
    edit: async (el) => openEntry(ctx, { txn: await db.txns.get(+el.dataset.id), from: el }),
    add: (el) => openEntry(ctx, { from: el }),
    wrapped: async (el) => {
      const { openWrapped } = await import("./wrapped.js");
      await openWrapped(ctx, el.dataset.k, el);
      el.remove();   // seen
    },
    testBuy: () => ctx.link("app.tally.budget://test"),
    import: () => ctx.go("settings/import"),
    balance: async (el) => (await import("./balance.js")).editStartingBalance(ctx, el),
    demo: async (el) => {
      el.disabled = true;
      const { loadDemo } = await import("../db.js");
      await loadDemo();
      await ctx.refresh({ refs: true, flash: true });
      confetti();
    },
  });
  if (inbox?.list.length) (await import("./bankinbox.js")).wireInbox(view, ctx, inbox.list);
  const rows = view.querySelector(".rows");
  if (rows) swipeRows(rows, (id, w) => deleteWithUndo(ctx, +id, w));
}

/**
 * One month of the cash timeline, split at today: income and spending so far, what's still to come in and go out
 * (repeating items expected, scheduled ones), and what's left unspent in each budget. A repeating payment expected in a
 * budgeted category uses up that budget rather than counting twice.
 */
function monthAhead(cm, t) {
  let toCome = 0, toGo = 0, inSoFar = 0, outSoFar = 0;
  for (const d of cm?.days || []) for (const x of d.items) {
    if (x.transfer) continue;
    if (d.date <= t) { if (x.amount > 0) inSoFar += x.amount; else outSoFar -= x.amount; continue; }
    if (x.amount > 0) toCome += x.amount; else toGo -= x.amount;
  }
  return { toCome, toGo, inSoFar, outSoFar };
}

function emptyState() {
  return `<section class="card hero tilt rim empty-hero rise" style="--i:0">
    <div class="hero-glow" aria-hidden="true"></div>
    <div class="orb" aria-hidden="true"><i></i><i></i><i></i></div>
    <h2 class="text-2xl font-semibold mb-1">Welcome to Tally</h2>
    <p class="text-ink-2 mb-5">Your money, on your phone only. Nothing leaves this device.</p>
    <div class="grid gap-3">
      <button class="btn btn-primary btn-big" data-act="add">${icon("plus")} Add your first transaction</button>
      <button class="btn btn-quiet" data-act="balance">${icon("wallet")} Set your starting balance</button>
      <button class="btn btn-quiet" data-act="import">${icon("upload")} Import a bank CSV</button>
      <button class="btn btn-quiet" data-act="demo">${icon("spark")} Explore with demo data</button>
    </div>
  </section>`;
}
