import { monthSummary, cashTimelineData, balances } from "../db.js";
import { esc, money, moneyShort, monthName, shiftMonth, thisMonth, today, shortDate } from "../fmt.js";
import { donut, bars, paceLine, balanceLine, balanceScrub, drawIn } from "../charts.js";
import { dailyBalances, summarizeMonth } from "../cash.js";
import { icon, actions } from "../ui.js";
import { countUp, buzz } from "../fx.js";

export async function render(view, ctx, sub) {
  if (sub === "report") return (await import("./report.js")).render(view, ctx);
  const { refs, month } = ctx;
  const cur = thisMonth();
  // past: what happened. now: actual so far, expected for the rest. future: all projected from what's scheduled and repeating.
  const mode = month < cur ? "past" : month === cur ? "now" : "future";
  const isNow = mode === "now", future = mode === "future";
  const months = [];
  for (let i = 5; i >= 0; i--) months.push(shiftMonth(month, -i));
  const [cash, bal] = await Promise.all([cashTimelineData(month), balances()]);
  const tl = Object.fromEntries(cash.months.map((m) => [m.key, m]));
  // later months come from the timeline (scheduled + repeating). This month does too when it's the "month before" a
  // projected one, so the comparison is month vs whole month rather than vs the few days so far.
  // and this month on its own counts only what's happened so far (a bill scheduled for the 28th hasn't been spent yet)
  const summary = async (k) => {
    if ((k > cur || (future && k === cur)) && tl[k]) return summarizeMonth(tl[k]);
    const s = await monthSummary(k);
    if (k !== cur) return s;
    const t = today();
    return summarizeMonth({ key: k, days: [{ items: s.list.filter((x) => x.date <= t) }] });
  };
  const hist = await Promise.all(months.map(summary));
  const sum = hist[5], prev = hist[4];
  const cm = tl[month];
  const balVals = cm ? dailyBalances(cm) : [];
  const td = new Date().getDate();
  const balUpTo = mode === "past" ? balVals.length : isNow ? td : 0;
  // mShort: just "Jan" (no year) so the small labels stay on one line; the switcher above shows the year
  const mName = monthName(month), mShort = new Date(+month.slice(0, 4), +month.slice(5) - 1, 1).toLocaleDateString(undefined, { month: "short" });
  // the two top numbers, for the month you're looking at
  const lowIn = (from) => {
    let i = from;
    for (let j = from; j < balVals.length; j++) if (balVals[j] < balVals[i]) i = j;
    return { bal: balVals[i] ?? 0, date: `${month}-${String(i + 1).padStart(2, "0")}` };
  };
  const kpi = !cm ? null : mode === "past"
    ? [{ label: `Ended ${mShort} with`, v: cm.end, note: `after ${shortDate(`${month}-${String(balVals.length).padStart(2, "0")}`)}` },
       (() => { const l = lowIn(0); return { label: `Lowest in ${mShort}`, v: l.bal, note: `on ${shortDate(l.date)}` }; })()]
    : isNow
    ? [{ label: "Cash now", v: balVals[td - 1], note: `today, ${shortDate(today())}` },
       (() => { const l = lowIn(td - 1); return { label: `Lowest left in ${mShort}`, v: l.bal, note: l.date === today() ? "nothing lower expected" : `expected ${shortDate(l.date)}`, low: true }; })()]
    : [{ label: `Entering ${mShort} with`, v: cm.start, note: "projected" },
       (() => { const l = lowIn(0); return { label: `Lowest in ${mShort}`, v: l.bal, note: `projected, ${shortDate(l.date)}`, low: true }; })()];

  const slices = Object.entries(sum.byCat)
    .map(([id, v]) => ({ c: refs.cat[id], v: -v }))
    .filter((x) => x.c && x.c.kind === "expense" && x.v > 0)
    .sort((a, b) => b.v - a.v);
  const top = slices.slice(0, 7);
  const rest = slices.slice(7).reduce((s, x) => s + x.v, 0);
  const donutData = top.map((x) => ({ value: x.v, color: x.c.color, label: x.c.name }));
  if (rest) donutData.push({ value: rest, color: "#475569", label: "Everything else" });

  const budget = refs.categories.filter((c) => c.kind === "expense").reduce((s, c) => s + (c.budget || 0), 0);
  const upTo = isNow ? td : sum.days;
  // "Saved": what you put into savings (save transactions), not income minus spending
  const saveRate = sum.income && sum.saved > 0 ? Math.round((sum.saved / sum.income) * 100) : null;
  const saveNote = isNow ? `${money(bal.saved, { whole: true })} in savings now` : saveRate !== null ? `${saveRate}% of income` : "&nbsp;";
  // This month so far vs. last month up to the same day, so early in the month isn't an unfair "98% less"
  const prevSoFar = isNow ? prev.daily.slice(0, upTo).reduce((a, b) => a + b, 0) : prev.spent;
  const delta = prevSoFar ? Math.round(((sum.spent - prevSoFar) / prevSoFar) * 100) : null;

  // payees and weekdays
  const payees = {};
  const dow = [0, 0, 0, 0, 0, 0, 0];
  let biggest = null;
  for (const t of sum.list) {
    if (t.amount >= 0) continue;
    const [y, m, d] = t.date.split("-").map(Number);
    if (t.budget) { dow[(new Date(y, m - 1, d).getDay() + 6) % 7] -= t.amount; continue; }   // a budget spent in full: not a place
    const k = t.payee || refs.cat[t.categoryId]?.name || "Other";
    payees[k] = (payees[k] || 0) - t.amount;
    dow[(new Date(y, m - 1, d).getDay() + 6) % 7] -= t.amount;
    if (!biggest || t.amount < biggest.amount) biggest = t;
  }
  const topPayees = Object.entries(payees).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const dowMax = Math.max(1, ...dow);

  view.innerHTML = `
  <header class="top"><div class="top-titles"><small class="eyebrow">Where it went, where it's going</small><h1 class="title-glow title-long">Cumulative insights</h1></div>
    <button class="icon-btn" data-act="settings" aria-label="Settings">${icon("gear")}</button></header>
  <div class="month-switch">
    <button class="icon-btn sm" data-act="prev" aria-label="Previous month">${icon("left")}</button>
    <span class="month-name">${esc(monthName(month))}</span>
    <button class="icon-btn sm" data-act="next" aria-label="Next month" ${month >= ctx.lastMonth ? "disabled" : ""}>${icon("right")}</button>
  </div>

  ${future ? `<div class="proj-banner rise">${icon("trend")}<div><b>Projected values</b><small>From what's scheduled, your repeating items, and every budget spent in full. It will change as you add income and expenses before ${esc(mName)}.</small></div></div>` : ""}

  ${kpi ? `<div class="stat-grid">${kpi.map((k, i) => `
    <div class="card stat tilt rise" style="--i:0"><small>${esc(k.label)}</small><b data-n="${k.v}" class="${k.v < 0 ? "neg" : ""}">${money(0, { whole: true })}</b>
      <span class="delta">${esc(k.note)}</span></div>`).join("")}
  </div>` : ""}

  ${cm ? `<section class="card rise" style="--i:1">
    <div class="sec-head in-card"><h2>Balance</h2><small>${future ? `${esc(mShort)} · all projected` : isNow ? "solid: so far · dashed: expected" : `${esc(mShort)} · end of each day`}</small></div>
    ${balanceLine(balVals, { upTo: balUpTo, start: cm.start, monthKey: cm.key })}
    <div class="bal-flow"><span>In with <b>${money(cm.start, { whole: true })}</b></span><span class="pos">+${money(cm.income, { whole: true })}</span><span>−${money(cm.spent, { whole: true })}</span><span>${future || isNow ? "Left (est.)" : "Left"} <b class="${cm.end < 0 ? "neg" : ""}">${money(cm.end, { whole: true })}</b></span></div>
  </section>` : ""}

  <button class="btn btn-primary btn-big report-cta rise" style="--i:1" data-act="report">${icon("trend")}<span>See cumulative report</span></button>

  <div class="stat-grid">
    <div class="card stat tilt rise" style="--i:0"><small>${future ? `Projected spend` : isNow ? `Spent so far` : `Spent in ${esc(mShort)}`}</small><b data-n="${sum.spent}">${money(0, { whole: true })}</b>
      ${delta !== null ? `<span class="delta ${delta > 0 ? "neg" : "pos"}">${icon(delta > 0 ? "up" : "down")}${Math.abs(delta)}% vs ${esc(monthName(prev.key, "short"))}${isNow ? ` 1–${upTo}` : ""}</span>` : `<span class="delta">&nbsp;</span>`}</div>
    <div class="card stat tilt rise" style="--i:1"><small>${future ? "Projected saves" : isNow ? "Saved so far" : `Saved in ${esc(mShort)}`}</small><b data-n="${sum.saved}" class="${sum.saved < 0 ? "neg" : "save"}">${money(0, { whole: true })}</b>
      <span class="delta">${saveNote}</span></div>
  </div>

  <section class="card donut-card rise" style="--i:2">
    <div class="donut-wrap">${donutData.length ? donut(donutData) : donut([{ value: 1, color: "var(--track)" }])}
      <div class="donut-center"><small>${future ? "Projected" : "Spent"} · ${esc(mShort)}</small><b>${money(sum.spent, { whole: true })}</b><small class="donut-pick"></small></div></div>
    <ul class="legend">${donutData.map((d, i) => `<li data-act="slice" data-i="${i}" style="--c:${d.color}; --i:${i}">
      <i></i><span>${esc(d.label)}</span><b>${money(d.value, { whole: true })}</b><small>${Math.round((d.value / Math.max(1, sum.spent)) * 100)}%</small></li>`).join("") || `<li class="text-ink-3">${future ? `Nothing expected in ${esc(mName)} yet.` : `No expenses in ${esc(mName)}.`}</li>`}</ul>
  </section>

  <section class="card rise" style="--i:3">
    <div class="sec-head in-card"><h2>Pace</h2><small>${esc(mShort)}${future ? " · projected" : ""} · ${budget ? "vs. even budget spread" : "spend through the month"}</small></div>
    ${paceLine(sum.daily, budget, { upTo, monthKey: month })}
  </section>

  <section class="card rise" style="--i:4">
    <div class="sec-head in-card"><h2>Six months</h2><span class="legend-mini">${hist.some((h) => h.key > cur) ? `<i class="proj"></i>Projected ` : ""}<i class="in"></i>In <i class="out"></i>Out</span></div>
    ${bars(hist.map((h) => ({ label: monthName(h.key, "short").slice(0, 3), income: h.income, spent: h.spent, current: h.key === month, projected: h.key > cur })))}
  </section>

  <section class="card rise" style="--i:5">
    <div class="sec-head in-card"><h2>By weekday</h2><small>${esc(mShort)}${future ? " · projected" : ""}</small></div>
    <div class="dow">${["M", "T", "W", "T", "F", "S", "S"].map((l, i) => `<div style="--v:${(dow[i] / dowMax).toFixed(3)}; --i:${i}"><b class="${dow[i] ? "" : "nil"}">${dow[i] ? esc(moneyShort(dow[i])) : "–"}</b><i></i><small>${l}</small></div>`).join("")}</div>
  </section>

  ${topPayees.length ? `<section class="card rise" style="--i:6">
    <div class="sec-head in-card"><h2>Top places</h2><small>${esc(mShort)}${future ? " · projected" : ""}</small></div>
    ${topPayees.map(([p, v], i) => `<div class="payee-row" style="--i:${i}; --v:${(v / topPayees[0][1]).toFixed(3)}"><span>${esc(p)}</span><b>${money(v, { whole: true })}</b><i></i></div>`).join("")}
    ${biggest ? `<p class="fine">${future ? "Biggest expected spend" : "Biggest single spend"}: <b>${esc(biggest.payee || "Untitled")}</b>, ${money(biggest.amount)}</p>` : ""}
  </section>` : ""}
  `;

  view.querySelectorAll("[data-n]").forEach((b) => countUp(b, +b.dataset.n, (v) => money(v, { whole: true })));
  drawIn(view);
  balanceScrub(view);
  requestAnimationFrame(() => requestAnimationFrame(() => view.querySelectorAll(".dow, .payee-row").forEach((x) => x.classList.add("in"))));

  let picked = null;
  actions(view, {
    settings: () => ctx.go("settings"),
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
