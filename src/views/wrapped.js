// Month Wrapped: last month as a short story of cards you tap through. What came in and went out, your top category,
// the biggest spend, your priciest weekday, no-spend days, what you saved, budgets kept, and how it compares with the
// month before. Offered on Home for the first week of a month (until you've seen it), and on Insights for any past
// month. One card is drawn at a time, and nothing loops, so it's light on the phone.
import { db, monthSummary, getSetting, setSetting } from "../db.js";
import { esc, money, monthName, shiftMonth, thisMonth, shortDate, monthBounds } from "../fmt.js";
import { sheet } from "../ui.js";
import { countUp, pop, buzz, live, confetti } from "../fx.js";
import { noSpend } from "../streaks.js";

const DAYS = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
// each card's colours: [from, to]
const G = [["#6d28d9", "#db2777"], ["#0f766e", "#2563eb"], ["#c2410c", "#be185d"], ["#7c2d12", "#b91c1c"], ["#1d4ed8", "#7c3aed"],
  ["#15803d", "#0e7490"], ["#0e7490", "#4338ca"], ["#a21caf", "#4f46e5"], ["#b45309", "#be123c"], ["#4338ca", "#0891b2"]];

/** The month Home offers: last month, in the first week of this one, if it had enough in it and you haven't seen it. */
export async function wrappedToOffer() {
  if (new Date().getDate() > 7) return null;
  const key = shiftMonth(thisMonth(), -1);
  if ((await getSetting("wrappedSeen", "")) === key) return null;
  const { start, end } = monthBounds(key);
  const n = await db.txns.where("date").between(start, end, true, true).count();
  return n >= 5 ? key : null;
}

async function gather(key, refs) {
  const [sum, prev, all] = await Promise.all([monthSummary(key), monthSummary(shiftMonth(key, -1)), db.txns.toArray()]);
  const out = sum.list.filter((t) => t.amount < 0 && !t.transfer && !t.saved);
  const cats = Object.entries(sum.byCat).map(([id, v]) => ({ c: refs.cat[id], v: -v })).filter((x) => x.c && x.c.kind === "expense" && x.v > 0).sort((a, b) => b.v - a.v);
  // the biggest thing you chose to buy: repeating bills (rent...) are left out unless that's all there is
  const big = (xs) => xs.reduce((b, t) => (!b || t.amount < b.amount ? t : b), null);
  const biggest = big(out.filter((t) => !t.recurringId)) || big(out);
  const dow = [0, 0, 0, 0, 0, 0, 0];
  for (const t of out) { const [y, m, d] = t.date.split("-").map(Number); dow[(new Date(y, m - 1, d).getDay() + 6) % 7] -= t.amount; }
  const top = dow.indexOf(Math.max(...dow));
  const ns = noSpend(all).month(key);
  let best = 0, run = 0;
  for (const d of ns.days) { run = !d.future && !d.before && !d.spent ? run + 1 : 0; best = Math.max(best, run); }
  const budgeted = refs.categories.filter((c) => c.kind === "expense" && c.budget > 0);
  const kept = budgeted.filter((c) => -(sum.byCat[c.id] || 0) <= c.budget).length;
  return { key, n: sum.list.length, income: sum.income, spent: sum.spent, saved: sum.saved, net: sum.income - sum.spent, cats, biggest,
    dow: dow[top] ? { day: DAYS[top], v: dow[top] } : null, free: ns.free, counted: ns.counted, best,
    prevSpent: prev.spent, prevKey: prev.key, budgets: budgeted.length ? { kept, total: budgeted.length } : null };
}

const m = (v) => money(v, { whole: true });
const num = (v) => `<b class="wr-num" data-n="${v}">${m(0)}</b>`;

function cards(w, refs) {
  const name = monthName(w.key, "long").split(" ")[0];
  const list = [];
  list.push(`<span class="wr-emoji" data-pop>🎁</span><small>Your</small><h2>${esc(name)}, wrapped</h2>
    <p>You logged <b>${w.n}</b> transaction${w.n === 1 ? "" : "s"}. Here's how the month went.</p><small class="wr-hint">Tap to keep going</small>`);
  list.push(`<span class="wr-emoji" data-pop>${w.net >= 0 ? "💪" : "🫣"}</span><small>Came in</small>${num(w.income)}<small>Went out</small>${num(w.spent)}
    <p>${w.net >= 0 ? `You kept <b>${m(w.net)}</b> of it.` : `You spent <b>${m(-w.net)}</b> more than came in.`}</p>`);
  if (w.cats.length) {
    const c = w.cats[0], pct = Math.round((c.v / Math.max(1, w.spent)) * 100);
    list.push(`<span class="wr-emoji" data-pop>${esc(c.c.emoji)}</span><small>Your top category</small><h2>${esc(c.c.name)}</h2>${num(c.v)}
      <p><b>${pct}%</b> of your spending.${w.cats[1] ? ` Then ${esc(w.cats[1].c.emoji)} ${esc(w.cats[1].c.name)}, ${m(w.cats[1].v)}.` : ""}</p>`);
  }
  if (w.biggest) {
    const c = refs.cat[w.biggest.categoryId];
    list.push(`<span class="wr-emoji" data-pop>${esc(c?.emoji || "💸")}</span><small>Biggest single spend</small><h2>${esc(w.biggest.payee || c?.name || "Something")}</h2>${num(-w.biggest.amount)}
      <p>On ${esc(shortDate(w.biggest.date))}.</p>`);
  }
  if (w.dow) list.push(`<span class="wr-emoji" data-pop>📅</span><small>Priciest day of the week</small><h2>${w.dow.day}</h2>${num(w.dow.v)}<p>spent on ${w.dow.day} in ${esc(name)}.</p>`);
  list.push(`<span class="wr-emoji" data-pop>${w.free ? "🌱" : "🛍️"}</span><small>No-spend days</small><b class="wr-num">${w.free}</b>
    <p>${w.free ? `days with nothing bought${w.best > 1 ? `, and a best run of <b>${w.best}</b> in a row` : ""}.` : "Every day had something. A no-spend day this month?"}</p>`);
  if (w.saved > 0) list.push(`<span class="wr-emoji" data-pop>🐷</span><small>Put into savings</small>${num(w.saved)}
    <p>${w.income ? `<b>${Math.round((w.saved / w.income) * 100)}%</b> of what came in.` : "Nice."}</p>`);
  if (w.budgets) list.push(`<span class="wr-emoji" data-pop>${w.budgets.kept === w.budgets.total ? "🏆" : "🎯"}</span><small>Budgets kept</small><b class="wr-num">${w.budgets.kept} of ${w.budgets.total}</b>
    <p>${w.budgets.kept === w.budgets.total ? "Every single one. Legend." : "The rest went over. There's always next month."}</p>`);
  if (w.prevSpent) {
    const d = Math.round(((w.spent - w.prevSpent) / w.prevSpent) * 100);
    list.push(`<span class="wr-emoji" data-pop>${d <= 0 ? "📉" : "📈"}</span><small>Compared with ${esc(monthName(w.prevKey, "long").split(" ")[0])}</small>
      <b class="wr-num">${d === 0 ? "Same" : `${Math.abs(d)}% ${d < 0 ? "less" : "more"}`}</b><p>spent: ${m(w.spent)} against ${m(w.prevSpent)}.</p>`);
  }
  list.push(`<span class="wr-emoji" data-pop>✨</span><small>That's a wrap</small><h2>On to ${esc(monthName(shiftMonth(w.key, 1), "long").split(" ")[0])}</h2>
    <p>${w.net >= 0 ? "You finished ahead. Keep it going." : "A fresh month, a fresh start."}</p><button class="btn btn-big wr-done" data-close>Done</button>`);
  return list;
}

/** Open the story for a month ("YYYY-MM"). */
export async function openWrapped(ctx, key, from) {
  const w = await gather(key, ctx.refs);
  const list = cards(w, ctx.refs);
  if (key === shiftMonth(thisMonth(), -1)) setSetting("wrappedSeen", key);
  const s = sheet(`<div class="wr">
      <div class="wr-bars">${list.map(() => "<i><b></b></i>").join("")}</div>
      <div class="wr-stage" data-wr-stage></div>
    </div>`, { from, tall: true, title: `${monthName(key)} wrapped` });
  const stage = s.el.querySelector("[data-wr-stage]"), bars = [...s.el.querySelectorAll(".wr-bars b")];
  let i = -1;
  const show = (k) => {
    if (k < 0 || k >= list.length || k === i) return;
    const back = k < i;
    i = k;
    bars.forEach((b, j) => b.classList.toggle("on", j <= i));
    const [g1, g2] = G[i % G.length];
    stage.innerHTML = `<div class="wr-card" style="--g1:${g1}; --g2:${g2}">${list[i]}</div>`;
    const card = stage.firstElementChild;
    card.querySelectorAll("[data-n]").forEach((b) => countUp(b, +b.dataset.n, m, { from: 0, duration: 900 }));
    if (live()) {
      card.animate([{ opacity: 0, transform: `translateX(${back ? -28 : 28}px) scale(.94)` }, { opacity: 1, transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,1.2,.4,1)" });
      setTimeout(() => pop(card.querySelector("[data-pop]")), 120);
    }
    if (i === list.length - 1 && w.net >= 0) setTimeout(() => confetti({ count: 90 }), 250);
  };
  // tap the right of the card for the next one, the left to go back; or swipe
  let x0 = null, y0 = 0;
  stage.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; });
  stage.addEventListener("pointerup", (e) => {
    if (x0 === null || e.target.closest("button")) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { buzz.soft(); show(dx < 0 ? i + 1 : i - 1); return; }
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
      const r = stage.getBoundingClientRect();
      buzz.tap();
      show(e.clientX - r.left < r.width * 0.3 ? i - 1 : i + 1);
    }
  });
  show(0);
  return s.done;
}
