import { monthSummary, cashTimelineData } from "../db.js";
import { esc, money, monthName, shiftMonth, thisMonth, today, shortDate } from "../fmt.js";
import { donut, bars, paceLine, balanceLine, drawIn } from "../charts.js";
import { dailyBalances, lowestFrom } from "../cash.js";
import { icon, actions } from "../ui.js";
import { countUp, buzz } from "../fx.js";

export async function render(view, ctx, sub) {
  if (sub === "report") return (await import("./report.js")).render(view, ctx);
  const { refs, month } = ctx;
  const isNow = month === thisMonth();
  const [sum, cash] = await Promise.all([monthSummary(month), cashTimelineData()]);
  // the running balance: where it is today, the lowest it's expected to get (through the end of next month), and this month's line
  const { low, now } = lowestFrom(cash.months, today());
  const cm = cash.months.find((m) => m.key === month);
  const balVals = cm ? dailyBalances(cm) : [];
  const balUpTo = month < thisMonth() ? balVals.length : isNow ? new Date().getDate() : 0;
  const months = [];
  for (let i = 5; i >= 0; i--) months.push(shiftMonth(month, -i));
  const hist = await Promise.all(months.map((k) => monthSummary(k)));
  const prev = hist[4];

  const slices = Object.entries(sum.byCat)
    .map(([id, v]) => ({ c: refs.cat[id], v: -v }))
    .filter((x) => x.c && x.c.kind === "expense" && x.v > 0)
    .sort((a, b) => b.v - a.v);
  const top = slices.slice(0, 7);
  const rest = slices.slice(7).reduce((s, x) => s + x.v, 0);
  const donutData = top.map((x) => ({ value: x.v, color: x.c.color, label: x.c.name }));
  if (rest) donutData.push({ value: rest, color: "#475569", label: "Everything else" });

  const budget = refs.categories.filter((c) => c.kind === "expense").reduce((s, c) => s + (c.budget || 0), 0);
  const upTo = isNow ? new Date().getDate() : sum.days;
  const saveRate = sum.income ? Math.round((sum.net / sum.income) * 100) : null;
  // This month so far vs. last month up to the same day, so early in the month isn't an unfair "98% less"
  const prevSoFar = isNow ? prev.daily.slice(0, upTo).reduce((a, b) => a + b, 0) : prev.spent;
  const delta = prevSoFar ? Math.round(((sum.spent - prevSoFar) / prevSoFar) * 100) : null;

  // payees and weekdays
  const payees = {};
  const dow = [0, 0, 0, 0, 0, 0, 0];
  let biggest = null;
  for (const t of sum.list) {
    if (t.amount >= 0) continue;
    const k = t.payee || refs.cat[t.categoryId]?.name || "Other";
    payees[k] = (payees[k] || 0) - t.amount;
    const [y, m, d] = t.date.split("-").map(Number);
    dow[(new Date(y, m - 1, d).getDay() + 6) % 7] -= t.amount;
    if (!biggest || t.amount < biggest.amount) biggest = t;
  }
  const topPayees = Object.entries(payees).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const dowMax = Math.max(1, ...dow);

  view.innerHTML = `
  <header class="top"><div class="top-titles"><small class="eyebrow">Where it went, where it's going</small><h1 class="title-glow title-long">Cumulative insights</h1></div></header>
  <div class="month-switch">
    <button class="icon-btn sm" data-act="prev" aria-label="Previous month">${icon("left")}</button>
    <span class="month-name">${esc(monthName(month))}</span>
    <button class="icon-btn sm" data-act="next" aria-label="Next month" ${month >= ctx.lastMonth ? "disabled" : ""}>${icon("right")}</button>
  </div>

  <div class="stat-grid">
    <div class="card stat tilt rise" style="--i:0"><small>Cash now</small><b data-n="${now}" class="${now < 0 ? "neg" : ""}">${money(0, { whole: true })}</b>
      <span class="delta">all accounts, today</span></div>
    <div class="card stat tilt rise" style="--i:0"><small>Lowest ahead</small><b data-n="${low.bal}" class="${low.bal < 0 ? "neg" : low.bal < now ? "" : "pos"}">${money(0, { whole: true })}</b>
      <span class="delta">${low.date === today() ? "today: nothing lower expected" : `on ${esc(shortDate(low.date))}`}</span></div>
  </div>

  ${cm ? `<section class="card rise" style="--i:1">
    <div class="sec-head in-card"><h2>Balance</h2><small>${cm.key >= thisMonth() && balUpTo < balVals.length ? "dashed: expected" : "end of each day"}</small></div>
    ${balanceLine(balVals, { upTo: balUpTo })}
    <div class="axis"><span>1</span><span>${Math.round(balVals.length / 2)}</span><span>${balVals.length}</span></div>
    <div class="bal-flow"><span>In with <b>${money(cm.start, { whole: true })}</b></span><span class="pos">+${money(cm.income, { whole: true })}</span><span>−${money(cm.spent, { whole: true })}</span><span>Left <b class="${cm.end < 0 ? "neg" : ""}">${money(cm.end, { whole: true })}</b></span></div>
  </section>` : ""}

  <button class="btn btn-primary btn-big report-cta rise" style="--i:1" data-act="report">${icon("trend")}<span>See cumulative report</span></button>

  <div class="stat-grid">
    <div class="card stat tilt rise" style="--i:0"><small>Spent</small><b data-n="${sum.spent}">${money(0, { whole: true })}</b>
      ${delta !== null ? `<span class="delta ${delta > 0 ? "neg" : "pos"}">${icon(delta > 0 ? "up" : "down")}${Math.abs(delta)}% vs ${esc(monthName(prev.key, "short"))}${isNow ? ` 1–${upTo}` : ""}</span>` : `<span class="delta">&nbsp;</span>`}</div>
    <div class="card stat tilt rise" style="--i:1"><small>Saved</small><b data-n="${sum.net}" class="${sum.net < 0 ? "neg" : "pos"}">${money(0, { whole: true })}</b>
      <span class="delta">${saveRate !== null ? `${saveRate}% of income` : "&nbsp;"}</span></div>
  </div>

  <section class="card donut-card rise" style="--i:2">
    <div class="donut-wrap">${donutData.length ? donut(donutData) : donut([{ value: 1, color: "var(--track)" }])}
      <div class="donut-center"><small>Spent</small><b>${money(sum.spent, { whole: true })}</b><small class="donut-pick"></small></div></div>
    <ul class="legend">${donutData.map((d, i) => `<li data-act="slice" data-i="${i}" style="--c:${d.color}; --i:${i}">
      <i></i><span>${esc(d.label)}</span><b>${money(d.value, { whole: true })}</b><small>${Math.round((d.value / Math.max(1, sum.spent)) * 100)}%</small></li>`).join("") || `<li class="text-ink-3">No expenses this month.</li>`}</ul>
  </section>

  <section class="card rise" style="--i:3">
    <div class="sec-head in-card"><h2>Pace</h2><small>${budget ? "vs. an even spread of your budget" : "expenses through the month"}</small></div>
    ${paceLine(sum.daily, budget, { upTo })}
    <div class="axis"><span>1</span><span>${Math.round(sum.days / 2)}</span><span>${sum.days}</span></div>
  </section>

  <section class="card rise" style="--i:4">
    <div class="sec-head in-card"><h2>Six months</h2><span class="legend-mini"><i class="in"></i>In <i class="out"></i>Out</span></div>
    ${bars(hist.map((h) => ({ label: monthName(h.key, "short").slice(0, 3), income: h.income, spent: h.spent, current: h.key === month })))}
  </section>

  <section class="card rise" style="--i:5">
    <div class="sec-head in-card"><h2>By weekday</h2></div>
    <div class="dow">${["M", "T", "W", "T", "F", "S", "S"].map((l, i) => `<div style="--v:${(dow[i] / dowMax).toFixed(3)}; --i:${i}"><i></i><small>${l}</small></div>`).join("")}</div>
  </section>

  ${topPayees.length ? `<section class="card rise" style="--i:6">
    <div class="sec-head in-card"><h2>Top places</h2></div>
    ${topPayees.map(([p, v], i) => `<div class="payee-row" style="--i:${i}; --v:${(v / topPayees[0][1]).toFixed(3)}"><span>${esc(p)}</span><b>${money(v, { whole: true })}</b><i></i></div>`).join("")}
    ${biggest ? `<p class="fine">Biggest single spend: <b>${esc(biggest.payee || "Untitled")}</b>, ${money(biggest.amount)}</p>` : ""}
  </section>` : ""}
  `;

  view.querySelectorAll("[data-n]").forEach((b) => countUp(b, +b.dataset.n, (v) => money(v, { whole: true })));
  drawIn(view);
  requestAnimationFrame(() => requestAnimationFrame(() => view.querySelectorAll(".dow, .payee-row").forEach((x) => x.classList.add("in"))));

  let picked = null;
  actions(view, {
    prev: () => ctx.setMonth(-1),
    next: () => ctx.setMonth(1),
    report: () => ctx.go("insights/report"),
    slice: (el) => {
      const i = +el.dataset.i;
      picked = picked === i ? null : i;
      buzz.soft();
      view.querySelectorAll(".donut-seg").forEach((s) => s.classList.toggle("dim", picked !== null && +s.dataset.i !== picked));
      view.querySelectorAll(".donut-seg").forEach((s) => s.classList.toggle("lift", +s.dataset.i === picked));
      view.querySelectorAll(".legend li").forEach((l) => l.classList.toggle("on", +l.dataset.i === picked));
      const c = view.querySelector(".donut-center b"), sm = view.querySelector(".donut-pick");
      if (picked === null) { c.textContent = money(sum.spent, { whole: true }); sm.textContent = ""; }
      else { countUp(c, donutData[i].value, (v) => money(v, { whole: true }), { from: 0, duration: 500 }); sm.textContent = donutData[i].label; }
    },
  });
}
