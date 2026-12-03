// The cumulative cash report: every income and expense, oldest at the top, grouped by month and then by day, with a
// running balance. Each month's header (it sticks while you're in that month) shows what you came in with, what came
// in and went out, and what's left. Each day shows the balance at the end of that day, so you can see how low it gets
// before pay day. Repeating payments that haven't come due yet are shown as "Expected" through the end of next month.
// Opens scrolled to today.
import { db, cashTimelineData } from "../db.js";
import { esc, money, monthName, today, parseIso } from "../fmt.js";
import { icon, actions } from "../ui.js";
import { openEntry } from "./entry.js";
import { txnLook } from "./rows.js";

export async function render(view, ctx) {
  const { refs } = ctx;
  const { months } = await cashTimelineData();
  const t = today();

  view.innerHTML = `
  <header class="top"><button class="icon-btn" data-act="back" aria-label="Back">${icon("left")}</button>
    <div class="top-titles center"><small class="eyebrow">Cumulative</small><h1 class="title-glow">Cash report</h1></div>
    <button class="icon-btn" data-act="today" aria-label="Jump to today">${icon("cal")}</button>
    <button class="icon-btn" data-act="settings" aria-label="Settings">${icon("gear")}</button></header>
  <p class="fine center cr-intro">The balance after every day: what you came into the month with, plus income, minus expenses. Repeating payments still to come are marked <em class="sched">Expected</em>. Months ahead count every budget as spent in full.</p>
  ${months.length ? `<div class="cr-bar" aria-live="polite">
    <div class="cr-brow"><span class="cr-bday"><small class="cr-bdate"></small><b class="cr-bbal"></b></span>
      <span class="cr-mend"><small class="cr-bmonth"></small><b class="cr-bleft"></b></span></div>
    <div class="cr-mflow cr-bflow"></div>
  </div>` : ""}
  <div class="cr">${months.length ? months.map((m) => month(m, refs, t)).join("") : `<div class="empty-big">${icon("trend")}<p>Nothing to report yet.</p></div>`}</div>`;

  // ---- the bar: one sticky summary that follows the scroll. It shows the day at the top of the screen with the balance
  // after it, and that day's month: what you came in with, in, out, and what's left at the end. (One sticky bar, not a
  // sticky head per month and day: each sticky element gets its own GPU layer on the phone.)
  const bar = view.querySelector(".cr-bar");
  const byKey = Object.fromEntries(months.map((m) => [m.key, m]));
  const dayEls = [...view.querySelectorAll(".cr-day")];
  let shown = null;
  const paintBar = () => {
    if (!bar) return;
    const edge = bar.getBoundingClientRect().bottom + 24;
    // the last day whose top has reached the bar (days are in date order, so a binary search)
    let lo = 0, hi = dayEls.length - 1, at = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (dayEls[mid].getBoundingClientRect().top <= edge) { at = mid; lo = mid + 1; } else hi = mid - 1; }
    // at the very bottom the last days can't scroll up to the bar: count them as reached
    const bottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    if (bottom) at = dayEls.length - 1;
    const el = at >= 0 ? dayEls[at] : null;
    // the month whose header has reached the bar (before its first day, the bar shows what you came into it with)
    const monthEls = [...view.querySelectorAll(".cr-month")];
    const mKey = bottom && el ? el.dataset.d.slice(0, 7) : (monthEls.filter((x) => x.getBoundingClientRect().top <= edge).at(-1) || monthEls[0]).dataset.m;
    const date = el && el.dataset.d.slice(0, 7) === mKey ? el.dataset.d : null;
    const key = mKey + (date || "");
    if (key === shown) return;
    shown = key;
    const m = byKey[mKey];
    const d = date && m.days.find((x) => x.date === date);
    const bal = d ? d.end : m.start;
    bar.querySelector(".cr-bdate").textContent = d ? `After ${dayName(date)}` : `Into ${monthName(mKey)}`;
    const bb = bar.querySelector(".cr-bbal"); bb.textContent = money(bal); bb.classList.toggle("neg", bal < 0);
    bar.querySelector(".cr-bmonth").textContent = `${monthName(mKey)} · ${mKey >= t.slice(0, 7) ? "left at end" : "left"}`;
    const bl = bar.querySelector(".cr-bleft"); bl.textContent = money(m.end, { whole: true }); bl.classList.toggle("neg", m.end < 0);
    bar.querySelector(".cr-bflow").innerHTML = `<span>In with <b>${money(m.start, { whole: true })}</b></span><span class="pos">+${money(m.income, { whole: true })}</span><span>−${money(m.spent, { whole: true })}</span>`;
  };
  let queued = false;
  const onScroll = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; if (view.isConnected) paintBar(); else removeEventListener("scroll", onScroll); }); };
  addEventListener("scroll", onScroll, { passive: true });
  paintBar();

  const jump = (smooth) => {
    // today's day, or the last day before it; failing that, this month's header
    const days = [...view.querySelectorAll(".cr-day")];
    const target = days.filter((d) => d.dataset.d <= t).at(-1) || view.querySelector(`.cr-month[data-m="${t.slice(0, 7)}"]`);
    if (!target) return;
    const y = target.getBoundingClientRect().top + scrollY - (bar?.offsetHeight || 0) - 6;
    scrollTo({ top: Math.max(0, y), behavior: smooth ? "smooth" : "auto" });
  };
  // after the page swap has put it on screen (it scrolls to the top as it lands)
  // days off screen are drawn at an estimated height until they come near, so re-aim once they've settled
  requestAnimationFrame(() => requestAnimationFrame(() => { jump(false); requestAnimationFrame(() => { jump(false); requestAnimationFrame(() => { jump(false); paintBar(); }); }); }));

  actions(view, {
    settings: () => ctx.go("settings"),
    back: () => history.back(),
    today: () => jump(true),
    expected: (el) => { const x = months.flatMap((m) => m.days.flatMap((d) => d.items)).find((i) => i.id === el.dataset.id); if (x) openEntry(ctx, { expected: x, from: el }); },
    edit: async (el) => { const txn = await db.txns.get(+el.dataset.id); if (txn) openEntry(ctx, { txn, from: el }); },
  });
}

function month(m, refs, t) {
  const ahead = m.key > t.slice(0, 7);
  // budgets spent in full (months ahead) are one line in the header, not a row on every day
  const budgets = m.days.reduce((s, d) => s - d.items.filter((x) => x.budget).reduce((a, x) => a + x.amount, 0), 0);
  const shown = m.days.map((d) => ({ ...d, items: d.items.filter((x) => !x.budget) })).filter((d) => d.items.length);
  return `<section class="cr-month" data-m="${m.key}">
    <header class="cr-mhead">
      <div class="cr-mrow"><b class="cr-mname">${esc(monthName(m.key))}</b>
        <span class="cr-mend"><small>${ahead || m.key === t.slice(0, 7) ? "Left at month end" : "Left"}</small><b class="${m.end < 0 ? "neg" : ""}">${money(m.end, { whole: true })}</b></span></div>
      <div class="cr-mflow"><span>In with <b>${money(m.start, { whole: true })}</b></span><span class="pos">+${money(m.income, { whole: true })}</span><span>−${money(m.spent, { whole: true })}</span></div>
      ${budgets ? `<p class="cr-budgets">Includes <b>${money(budgets, { whole: true })}</b> of budgets, counted as spent evenly through the month</p>` : ""}
    </header>
    ${shown.length ? shown.map((d) => day(d, m, refs, t)).join("") : `<p class="fine center">Nothing this month.</p>`}
  </section>`;
}

function day(d, m, refs, t) {
  const isLow = m.low && m.low.date === d.date && m.days.length > 1;
  const label = dayName(d.date);
  const tag = d.date === t ? `<em class="sched">Today</em>` : isLow ? `<em class="sched low">Lowest</em>` : "";
  return `<section class="cr-day ${d.date > t ? "is-ahead" : ""}" data-d="${d.date}">
    <h3 class="cr-dhead"><span>${esc(label)} ${tag}</span><span class="cr-bal ${d.end < 0 ? "neg" : ""}">${money(d.end)}</span></h3>
    <div class="cr-items">${d.items.map((x) => item(x, refs)).join("")}</div>
  </section>`;
}

const dayName = (s) => parseIso(s).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

function item(x, refs) {
  const L = txnLook(x, refs);
  const sub = [x.projected ? `<em class="sched">Expected</em>` : "", esc(L.cat), x.recurringId ? "↻" : ""].filter(Boolean).join(" · ");
  const inner = `<span class="row-ic sm" style="--c:${L.color}">${esc(L.emoji)}</span>
    <span class="row-main"><b>${esc(L.title)}</b><small>${sub}</small></span>
    ${L.amt}`;
  return `<button class="cr-item ${x.projected ? "is-proj" : ""}" data-act="${x.projected ? "expected" : "edit"}" data-id="${x.id}">${inner}</button>`;
}
