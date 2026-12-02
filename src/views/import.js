// Import a bank CSV in three beats: pick the file, check the columns Tally guessed, review and import.
// Duplicates (same date, amount and payee as something already here) are skipped; categories are guessed from
// what you've chosen before, then from common merchant names.
import { db, learnRule } from "../db.js";
import { esc, money, shortDate } from "../fmt.js";
import { parseCSV, detectColumns, toTransactions, categorise } from "../csv.js";
import { icon, actions, toast } from "../ui.js";
import { buzz, confetti, countUp, shake } from "../fx.js";
import { setSelect } from "../pickers.js";

let state = null;

// Re-render into a fresh element so listeners from the previous pass don't pile up.
function rerender(view, ctx) {
  const fresh = view.cloneNode(false);
  view.replaceWith(fresh);
  return render(fresh, ctx);
}

export async function render(view, ctx) {
  const { refs } = ctx;
  const head = `<header class="top"><button class="icon-btn" data-act="back" aria-label="Back">${icon("left")}</button>
    <div class="top-titles center"><h1 class="title-glow">Import</h1></div><span class="icon-btn ghost"></span></header>`;

  if (!state) {
    view.innerHTML = head + `
    <label class="card drop tilt rim rise" style="--i:0">
      <div class="hero-glow"></div>
      <div class="drop-ic">${icon("upload")}</div>
      <h2>Choose a CSV from your bank</h2>
      <p>Most banks let you download transactions as CSV from their website or app. Tally reads the columns, skips anything you already have, and sorts it into categories.</p>
      <span class="btn btn-primary btn-big">Pick a file</span>
      <input type="file" accept=".csv,text/csv,text/comma-separated-values,text/plain,application/vnd.ms-excel,*/*" hidden>
    </label>
    <ol class="steps rise" style="--i:1"><li><b>1</b>Pick the file</li><li><b>2</b>Check the columns</li><li><b>3</b>Review and import</li></ol>`;
    actions(view, { back: () => history.back() });
    view.querySelector("input[type=file]").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const rows = parseCSV(await f.text());
      if (rows.length < 2) { toast("That file looks empty", { tone: "bad" }); return; }
      state = { name: f.name, rows, map: detectColumns(rows), invert: false, accountId: refs.accounts.find((a) => !a.archived)?.id };
      buzz.ok();
      rerender(view, ctx);
    });
    return;
  }

  const { rows, map } = state;
  const header = map.hasHeader ? rows[0] : rows[0].map((_, i) => `Column ${i + 1}`);
  const opt = (sel) => `<option value="-1">—</option>` + header.map((h, i) => `<option value="${i}" ${i === sel ? "selected" : ""}>${esc(h || `Column ${i + 1}`)}</option>`).join("");
  const { txns, skipped, order } = toTransactions(rows, map, { invert: state.invert });

  // duplicates + categories
  const hashes = new Set((await db.txns.where("importHash").anyOf(txns.map((t) => t.hash)).toArray()).map((t) => t.importHash));
  const rules = await db.rules.toArray();
  const fresh = txns.filter((t) => !hashes.has(t.hash));
  const seen = new Set();
  for (const t of fresh) {
    t.dupInFile = seen.has(t.hash); seen.add(t.hash);
    t.categoryId = t.categoryId ?? categorise(t.payee, t.amount, rules, refs.categories);
  }
  const ready = fresh.filter((t) => !t.dupInFile);
  state.ready = ready;
  const sorted = ready.filter((t) => t.categoryId).length;
  const outTotal = ready.filter((t) => t.amount < 0).reduce((s, t) => s - t.amount, 0);
  const inTotal = ready.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const span = ready.length ? `${shortDate(ready.reduce((a, t) => (t.date < a ? t.date : a), ready[0].date))} – ${shortDate(ready.reduce((a, t) => (t.date > a ? t.date : a), ready[0].date))}` : "";

  view.innerHTML = head + `
  <section class="card rise" style="--i:0">
    <div class="sec-head in-card"><h2>${icon("file")} ${esc(state.name)}</h2><button class="link" data-act="reset">Change</button></div>
    <div class="map-grid">
      <label>Date<select class="select" data-map="date">${opt(map.date)}</select></label>
      <label>Description<select class="select" data-map="desc">${opt(map.desc)}</select></label>
      ${map.amount >= 0 || (map.debit < 0 && map.credit < 0) ? `<label>Amount<select class="select" data-map="amount">${opt(map.amount)}</select></label>` : `
      <label>Money out<select class="select" data-map="debit">${opt(map.debit)}</select></label>
      <label>Money in<select class="select" data-map="credit">${opt(map.credit)}</select></label>`}
      <label>Into account<select class="select" data-acct>${refs.accounts.filter((a) => !a.archived).map((a) => `<option value="${a.id}" ${a.id === state.accountId ? "selected" : ""}>${esc(a.emoji)} ${esc(a.name)}</option>`).join("")}</select></label>
    </div>
    <label class="set-row tight"><span class="stack"><b>Expenses show as positive</b><small class="text-ink-3">Flip the signs if your money-out came in as income</small></span>
      <span class="switch"><input type="checkbox" data-invert ${state.invert ? "checked" : ""}><i></i></span></label>
    <p class="fine">Dates read as ${order === "mdy" ? "month/day/year" : "day/month/year"}${map.hasHeader ? "" : " · no header row found"}.</p>
  </section>

  <section class="import-sum rise" style="--i:1">
    <div class="card stat"><small>New</small><b data-n="${ready.length}">0</b><span class="delta">${esc(span)}</span></div>
    <div class="card stat"><small>Already here</small><b>${txns.length - ready.length}</b><span class="delta">${skipped.length ? skipped.length + " unreadable" : "&nbsp;"}</span></div>
    <div class="card stat"><small>Sorted</small><b>${ready.length ? Math.round((sorted / ready.length) * 100) : 0}%</b><span class="delta">${ready.length - sorted} to check</span></div>
  </section>
  <p class="fine center"><span class="pos">+${money(inTotal, { whole: true })}</span> in · −${money(outTotal, { whole: true })} out</p>

  <div class="card list-card import-list">
    ${ready.slice(0, 250).map((t, i) => {
      const c = refs.cat[t.categoryId];
      return `<div class="imp-row rise" style="--i:${Math.min(i, 14)}">
        <span class="row-main"><b>${esc(t.payee)}</b><small>${esc(shortDate(t.date))}</small></span>
        <select class="cat-select ${c ? "" : "unsorted"}" data-i="${i}" style="--c:${c?.color || "#64748b"}">
          <option value="">Choose…</option>${refs.categories.filter((x) => x.kind === (t.amount > 0 ? "income" : "expense")).map((x) => `<option value="${x.id}" ${x.id === t.categoryId ? "selected" : ""}>${esc(x.emoji)} ${esc(x.name)}</option>`).join("")}
        </select>
        <span class="row-amt ${t.amount > 0 ? "pos" : ""}">${money(t.amount, { sign: true })}</span></div>`;
    }).join("") || `<p class="empty-line">Nothing new to import.</p>`}
    ${ready.length > 250 ? `<p class="fine center">…and ${ready.length - 250} more</p>` : ""}
  </div>
  <div class="sticky-cta"><button class="btn btn-primary btn-big w-full" data-act="go" ${ready.length ? "" : "disabled"}>${icon("check")} Import ${ready.length} transaction${ready.length === 1 ? "" : "s"}</button></div>`;

  view.querySelectorAll("[data-n]").forEach((b) => countUp(b, +b.dataset.n, (v) => String(v), { duration: 800 }));

  view.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.map) { state.map = { ...state.map, [t.dataset.map]: +t.value }; rerender(view, ctx); }
    else if (t.matches("[data-invert]")) { state.invert = t.checked; rerender(view, ctx); }
    else if (t.matches("[data-acct]")) state.accountId = +t.value;
    else if (t.matches(".cat-select")) {
      const row = state.ready[+t.dataset.i];
      row.categoryId = t.value ? +t.value : null;
      row.userPicked = true;
      const c = refs.cat[row.categoryId];
      t.style.setProperty("--c", c?.color || "#64748b");
      t.classList.toggle("unsorted", !c);
      // same payee further down? sort those too
      state.ready.forEach((o, j) => {
        if (o !== row && !o.userPicked && o.payee === row.payee) {
          o.categoryId = row.categoryId;
          const s = view.querySelector(`.cat-select[data-i="${j}"]`);
          if (s) { setSelect(s, t.value); s.style.setProperty("--c", c?.color || "#64748b"); s.classList.toggle("unsorted", !c); }
        }
      });
    }
  });

  actions(view, {
    back: () => { state = null; history.back(); },
    reset: () => { state = null; rerender(view, ctx); },
    go: async (el) => {
      if (!state.ready.length) { shake(el); return; }
      el.disabled = true;
      el.innerHTML = `<span class="spinner"></span> Importing…`;
      const now = Date.now();
      const rows = state.ready.map((t) => ({ date: t.date, amount: t.amount, categoryId: t.categoryId || null, accountId: state.accountId,
        payee: t.payee, note: "", importHash: t.hash, recurringId: null, createdAt: now, updatedAt: now }));
      await db.txns.bulkAdd(rows);
      for (const t of state.ready.filter((x) => x.userPicked && x.categoryId)) await learnRule(t.payee, t.categoryId);
      const n = rows.length;
      state = null;
      buzz.ok();
      confetti({ count: 160 });
      toast(`Imported ${n} transaction${n === 1 ? "" : "s"}`);
      await ctx.refresh();
      ctx.go("activity");
    },
  });
}
