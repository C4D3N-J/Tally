import { db, txnsBetween, expectedBetween, skipOccurrence } from "../db.js";
import { esc, money, monthName, monthBounds, thisMonth, shortDate } from "../fmt.js";
import { icon, actions, toast } from "../ui.js";
import { groupedRows, swipeRows } from "./rows.js";
import { openEntry } from "./entry.js";

let filter = "all";
let query = "";

export async function render(view, ctx) {
  const { refs, month } = ctx;
  const isNow = month === thisMonth();
  view.innerHTML = `
  <header class="top"><div class="top-titles"><small class="eyebrow">Every dollar</small><h1 class="title-glow">Activity</h1></div>
    <button class="icon-btn" data-act="import" aria-label="Import CSV">${icon("upload")}</button>
    <button class="icon-btn" data-act="settings" aria-label="Settings">${icon("gear")}</button></header>
  <div class="search rise" style="--i:0">${icon("search")}<input class="no-jelly" type="search" placeholder="Search everything" value="${esc(query)}" aria-label="Search"></div>
  <div class="chips-scroll filters rise" style="--i:1">
    ${[["all", "All"], ["out", "Expense"], ["in", "Income"], ["save", "🐷 Savings"], ...refs.categories.map((c) => ["c" + c.id, c.emoji + " " + c.name])]
      .map(([k, l]) => `<button class="chip ${filter === k ? "on" : ""}" data-act="filter" data-f="${k}">${esc(l)}</button>`).join("")}
  </div>
  <div class="month-switch ${query ? "dim" : ""}">
    <button class="icon-btn sm" data-act="prev" aria-label="Previous month">${icon("left")}</button>
    <span class="month-name">${esc(query ? "All time" : monthName(month))}</span>
    <button class="icon-btn sm" data-act="next" aria-label="Next month" ${month >= ctx.lastMonth ? "disabled" : ""}>${icon("right")}</button>
  </div>
  <div class="totals rise" style="--i:2"></div>
  <div class="rows list"></div>`;

  const listEl = view.querySelector(".list");
  let shown = [];
  const totalsEl = view.querySelector(".totals");

  async function paint() {
    let list;
    if (query) {
      const q = query.toLowerCase();
      list = await db.txns.filter((t) => (t.payee || "").toLowerCase().includes(q) || (t.note || "").toLowerCase().includes(q)
        || (refs.cat[t.categoryId]?.name || (t.saved ? "savings" : "")).toLowerCase().includes(q) || String(Math.abs(t.amount || t.saved || 0) / 100).includes(q)).toArray();
    } else {
      const { start, end } = monthBounds(month);
      // the month's transactions, plus repeating items still expected later this month (salary on the 23rd...)
      const [real, exp] = await Promise.all([txnsBetween(start, end), expectedBetween(start, end)]);
      list = [...real, ...exp];
    }
    shown = list;
    if (filter === "out") list = list.filter((t) => t.amount < 0);
    else if (filter === "in") list = list.filter((t) => t.amount > 0);
    else if (filter === "save") list = list.filter((t) => !!t.saved);
    else if (filter.startsWith("c")) list = list.filter((t) => t.categoryId === +filter.slice(1));
    list.sort((a, b) => b.date.localeCompare(a.date) || (a.projected ? 0 : 1) - (b.projected ? 0 : 1) || b.id - a.id);
    const inc = list.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
    const out = list.filter((t) => t.amount < 0).reduce((s, t) => s - t.amount, 0);
    const sav = list.reduce((s, t) => s + (t.saved || 0), 0);
    totalsEl.innerHTML = `<span>${list.length} item${list.length === 1 ? "" : "s"}</span><span class="pos">+${money(inc, { whole: true })}</span><span>−${money(out, { whole: true })}</span>${sav ? `<span class="save">🐷 ${money(sav, { whole: true })}</span>` : ""}`;
    listEl.innerHTML = list.length ? groupedRows(list.slice(0, 600), refs) : `<div class="empty-big">${icon("search")}<p>${query ? "Nothing matches that." : "Nothing here yet."}</p></div>`;
  }
  await paint();

  let tmr;
  view.querySelector("input[type=search]").addEventListener("input", (e) => {
    clearTimeout(tmr);
    tmr = setTimeout(() => { query = e.target.value.trim(); view.querySelector(".month-switch").classList.toggle("dim", !!query);
      view.querySelector(".month-name").textContent = query ? "All time" : monthName(month); paint(); }, 160);
  });
  actions(view, {
    settings: () => ctx.go("settings"),
    filter: (el) => { filter = el.dataset.f; view.querySelectorAll(".filters .chip").forEach((c) => c.classList.toggle("on", c === el)); paint(); },
    prev: () => ctx.setMonth(-1),
    next: () => ctx.setMonth(1),
    import: () => ctx.go("settings/import"),
    edit: async (el) => openEntry(ctx, { txn: await db.txns.get(+el.dataset.id), from: el }),
    expected: (el) => { const x = shown.find((t) => t.id === el.dataset.id); if (x) openEntry(ctx, { expected: x, from: el }); },
  });
  swipeRows(listEl, (id, w) => (id.startsWith("p") ? skipWithUndo(ctx, shown.find((t) => t.id === id), w) : deleteWithUndo(ctx, +id, w)));
}

/** Skip one expected run of a repeating item (it won't be added that day); undo brings it back. */
export async function skipWithUndo(ctx, x, wrap) {
  if (!x) return;
  await skipOccurrence(x.recurringId, x.orig ?? x.date);
  if (wrap) { wrap.style.height = wrap.offsetHeight + "px"; requestAnimationFrame(() => { wrap.classList.add("collapsing"); wrap.style.height = "0px"; }); }
  setTimeout(() => ctx.refresh(), wrap ? 300 : 0);
  toast(`Skipped ${x.payee || "it"} on ${shortDate(x.date)}`, { action: "Undo", onAction: async () => { await skipOccurrence(x.recurringId, x.orig ?? x.date, false); ctx.refresh({ flash: true }); } });
}

export async function deleteWithUndo(ctx, id, wrap) {
  const t = await db.txns.get(id);
  if (!t) return;
  await db.txns.delete(id);
  // let the row collapse, then refresh the numbers
  wrap.style.height = wrap.offsetHeight + "px";
  requestAnimationFrame(() => { wrap.classList.add("collapsing"); wrap.style.height = "0px"; });
  setTimeout(() => ctx.refresh(), 300);
  toast(`Deleted ${t.payee || "transaction"}`, { action: "Undo", onAction: async () => { await db.txns.add(t); ctx.refresh({ flash: true }); } });
}
