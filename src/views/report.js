// The cumulative cash report: every income and expense, oldest at the top, grouped by month and then by day, with a
// running balance. Each month's header (it sticks while you're in that month) shows what you came in with, what came
// in and went out, and what's left. Each day shows the balance at the end of that day, so you can see how low it gets
// before pay day. Repeating payments that haven't come due yet are shown as "Expected" six months ahead (MONTHS_AHEAD in db.js).
// Opens scrolled to today.
import { db, cashTimelineData, cashInputs, saveTxn } from "../db.js";
import { esc, money, monthName, today, parseIso, shiftMonth, shortDate, currencySymbol } from "../fmt.js";
import { icon, actions, sheet, confirmSheet, toast } from "../ui.js";
import { affordTests, testsEnd } from "../cash.js";
import { buzz, pop } from "../fx.js";
import { padHtml, wirePad } from "../amountpad.js";
import { openEntry } from "./entry.js";
import { txnLook } from "./rows.js";

// Test purchases: "what if I bought this?" They live only while the app is open, never in your data, until you
// tap "Buy it". See affordTests in cash.js for how the verdict is worked out.
let tests = [];
let nextTestId = 1;
let focusDate = null;   // after adding or moving a test, open at its first payment instead of today

export async function render(view, ctx) {
  const { refs } = ctx;
  const t = today();
  let months, verdict = null;
  if (tests.length) {
    // look far enough ahead to see the last payment, and three months past it
    const base = await cashInputs(shiftMonth(testsEnd(tests), 3));
    verdict = affordTests(base, tests, t);
    months = verdict.months;
  } else months = (await cashTimelineData()).months;

  view.innerHTML = `
  <header class="top"><button class="icon-btn" data-act="back" aria-label="Back">${icon("left")}</button>
    <div class="top-titles center"><small class="eyebrow">Cumulative</small><h1 class="title-glow">Cash report</h1></div>
    <button class="icon-btn" data-act="today" aria-label="Jump to today">${icon("cal")}</button>
    <button class="icon-btn" data-act="settings" aria-label="Settings">${icon("gear")}</button></header>
  <p class="fine center cr-intro">The balance after every day: what you came into the month with, plus income, minus expenses. Repeating payments still to come are marked <em class="sched">Expected</em>. Months ahead count every budget as spent in full.</p>
  ${verdict ? verdictCard(verdict, t) : `<button class="btn btn-quiet wi-open rise" data-act="testNew">${icon("plus")} Test a purchase<small>See if you can afford something before you buy it</small></button>`}
  ${months.length ? `<div class="cr-bar" aria-live="polite">
    <div class="cr-brow"><span class="cr-bday"><small class="cr-bdate"></small><b class="cr-bbal"></b></span>
      <span class="cr-mend"><small class="cr-bmonth"></small><b class="cr-bleft"></b></span></div>
    <div class="cr-mflow cr-bflow"></div>
    ${verdict ? `<button class="cr-wi ${verdict.ok ? "is-ok" : "is-no"}" data-act="testTop">${icon(verdict.ok ? "check" : "x")} ${verdict.ok ? "You can afford it" : "Not right now"} · see why</button>`
      : `<button class="cr-wi" data-act="testNew">${icon("plus")} Test a purchase</button>`}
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

  const to = focusDate || t;
  // today's day, or the last day before it; failing that, this month's header
  const targetEl = () => [...view.querySelectorAll(".cr-day")].filter((d) => d.dataset.d <= to).at(-1) || view.querySelector(`.cr-month[data-m="${to.slice(0, 7)}"]`);
  // how far the target is from where it should sit (just under the sticky bar)
  const off = (el) => el.getBoundingClientRect().top - (bar?.offsetHeight || 0) - 6;
  const jump = (smooth) => {
    const target = targetEl();
    if (target) scrollTo({ top: Math.max(0, off(target) + scrollY), behavior: smooth ? "smooth" : "instant" });
  };
  // Open at today. Days off screen are drawn at an estimated height until they come near, and on the phone the page
  // can still be landing for a while, so keep re-aiming each frame until the target has sat still for 8 frames (or
  // 2.5s pass), and stop the moment you touch or scroll the page yourself.
  let settle = 0, stopAt = performance.now() + 2500, userMoved = false;
  const stop = () => { userMoved = true; };
  const opts = { passive: true, once: true };
  addEventListener("touchstart", stop, opts); addEventListener("wheel", stop, opts); addEventListener("pointerdown", stop, opts);
  const aim = () => {
    const target = targetEl();
    if (userMoved || !target || !view.isConnected || performance.now() > stopAt) return done();
    const atBottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;   // can't scroll further down
    if (Math.abs(off(target)) > 2 && !(atBottom && off(target) > 0)) { jump(false); settle = 0; } else settle++;
    if (settle >= 8) return done();
    requestAnimationFrame(aim);
  };
  const done = () => {
    removeEventListener("touchstart", stop); removeEventListener("wheel", stop); removeEventListener("pointerdown", stop);
    paintBar(); focusDate = null;
  };
  // the page swap calls this as soon as the page is in place, before it's first drawn, so it never shows the top first
  view.landed = () => { view.landed = null; jump(false); requestAnimationFrame(aim); };
  // a refresh that doesn't go through the swap (or keeps the scroll) still gets aimed
  requestAnimationFrame(() => view.landed?.());

  const again = async (date) => { focusDate = date || null; await ctx.refresh(); };

  actions(view, {
    settings: () => ctx.go("settings"),
    back: () => history.back(),
    today: () => { focusDate = null; jump(true); },
    testNew: async (el) => { const x = await testSheet(null, el); if (x) { tests.push(x); buzz.ok(); again(x.date); } },
    test: async (el) => {
      const cur = tests.find((x) => x.id === +el.dataset.test);
      if (!cur) return;
      const x = await testSheet(cur, el);
      if (x === "delete") { tests = tests.filter((y) => y !== cur); again(); }
      else if (x) { Object.assign(cur, x); again(cur.date); }
    },
    testMove: (el) => {
      // move them all so the first payment lands on the first day that works
      const first = tests.map((x) => x.date).sort()[0], to = el.dataset.to;
      const days = Math.round((parseIso(to) - parseIso(first)) / 864e5);
      for (const x of tests) { const d = parseIso(x.date); d.setDate(d.getDate() + days); x.date = isoOf(d); }
      buzz.ok(); again(to);
    },
    testClear: () => { tests = []; again(); },
    testTop: () => scrollTo({ top: 0, behavior: "smooth" }),
    testBuy: async (el) => {
      const n = tests.reduce((s, x) => s + Math.max(1, x.months || 1), 0);
      const ok = await confirmSheet({ title: "Buy it for real?", yes: `Add ${n === 1 ? "it" : `${n} payments`}`, from: el,
        body: `This adds ${n === 1 ? "the purchase" : `${n} payments`} to your transactions. Ones dated later show as Scheduled until their day.` });
      if (!ok) return;
      const acct = refs.accounts.find((a) => !a.archived) || refs.accounts[0];
      const { testItems } = await import("../cash.js");
      for (const p of testItems(tests)) await saveTxn({ date: p.date, amount: p.amount, payee: p.payee, note: p.part ? `Instalment ${p.part}` : "", accountId: acct?.id, categoryId: null });
      tests = []; buzz.ok();
      await again();
      toast(n === 1 ? "Added" : `Added ${n} payments`);
    },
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
  if (x.whatIf) return `<button class="cr-item is-whatif" data-act="test" data-test="${x.testId}">
    <span class="row-ic sm wi-ic">${icon("spark")}</span>
    <span class="row-main"><b>${esc(x.payee || "Test purchase")}</b><small><em class="sched wi-tag">What if</em>${x.part ? ` · ${esc(x.part)}` : ""}</small></span>
    <span class="row-amt">${money(x.amount, { sign: true })}</span></button>`;
  const L = txnLook(x, refs);
  const sub = [x.projected ? `<em class="sched">Expected</em>` : "", esc(L.cat), x.recurringId ? "↻" : ""].filter(Boolean).join(" · ");
  const inner = `<span class="row-ic sm" style="--c:${L.color}">${esc(L.emoji)}</span>
    <span class="row-main"><b>${esc(L.title)}</b><small>${sub}</small></span>
    ${L.amt}`;
  return `<button class="cr-item ${x.projected ? "is-proj" : ""}" data-act="${x.projected ? "expected" : "edit"}" data-id="${x.id}">${inner}</button>`;
}

const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function verdictCard(v, t) {
  const total = tests.reduce((s, x) => s + x.amount * Math.max(1, x.months || 1), 0);
  const already = v.baseLow.bal < 0;
  const head = v.ok ? "You can afford it" : "Not right now";
  const lowLine = `${v.ok ? "Lowest balance" : "You'd drop to"} <b class="${v.low.bal < 0 ? "neg" : ""}">${money(v.low.bal, { whole: true })}</b> on ${esc(shortDate(v.low.date))}`;
  const why = !v.ok && already ? `<p class="wi-line">You're already expected to dip to ${money(v.baseLow.bal, { whole: true })} on ${esc(shortDate(v.baseLow.date))} without it.</p>` : "";
  const fix = v.ok ? "" : v.earliest
    ? `<button class="btn btn-primary wi-move" data-act="testMove" data-to="${v.earliest}">${icon("cal")} It fits from ${esc(shortDate(v.earliest))}: move it there</button>`
    : `<p class="wi-line">It doesn't fit in the next few months as things stand. Try a smaller amount or more instalments.</p>`;
  return `<section class="card wi-card ${v.ok ? "is-ok" : "is-no"} rise">
    <div class="wi-head"><span class="wi-badge">${icon(v.ok ? "check" : "x")}</span><div><small class="eyebrow">Test purchase${tests.length > 1 ? "s" : ""} · ${money(total, { whole: true })}</small><h2>${head}</h2></div></div>
    <p class="wi-line">${lowLine}.</p>
    ${why}
    ${v.lastKey ? `<p class="wi-line">End of ${esc(monthName(v.lastKey))}: <b class="${v.endWith < 0 ? "neg" : ""}">${money(v.endWith, { whole: true })}</b> instead of ${money(v.endWithout, { whole: true })}.</p>` : ""}
    ${fix}
    <div class="wi-chips">${tests.map((x) => `<button class="chip" data-act="test" data-test="${x.id}">${esc(x.name)} · ${money(x.amount, { whole: true })}${(x.months || 1) > 1 ? ` × ${x.months}` : ""} · ${esc(shortDate(x.date))}</button>`).join("")}
      <button class="chip" data-act="testNew">${icon("plus")} Another</button></div>
    <div class="entry-actions"><button class="btn btn-quiet" data-act="testClear">Clear</button><button class="btn btn-primary grow" data-act="testBuy">Buy it</button></div>
  </section>`;
}

const SPLITS = [2, 3, 6, 12, 24];

/** Add or edit a test purchase. Resolves with { id, name, amount, date, months }, "delete", or null (closed). */
function testSheet(cur, from) {
  const st = { months: cur?.months || 1 };
  const s = sheet(`
    <label class="field">${icon("tag")}<input class="no-jelly" name="name" placeholder="What is it? e.g. New phone" value="${esc(cur?.name || "")}" maxlength="40" autocomplete="off"></label>
    <div class="seg seg-sm wi-split" data-on="${st.months > 1 ? "income" : "expense"}"><i class="seg-blob"></i><button data-k="expense">All at once</button><button data-k="income">In instalments</button></div>
    <div class="wi-months ${st.months > 1 ? "on" : ""}"><div class="chips-scroll">${SPLITS.map((n) => `<button type="button" class="chip ${n === st.months ? "on" : ""}" data-m="${n}">${n} months</button>`).join("")}</div></div>
    <small class="eyebrow pad-label" data-pad-label>${st.months > 1 ? "Each month" : "Price"}</small>
    ${padHtml()}
    <label class="field">${icon("cal")}<span class="grow">${st.months > 1 ? "First payment" : "When"}</span><input class="no-jelly" type="date" name="date" value="${cur?.date || today()}"></label>
    <p class="fine">Only a test: nothing is saved to your transactions unless you tap Buy it.</p>
    <div class="entry-actions">${cur ? `<button class="btn btn-danger-quiet" data-del aria-label="Remove">${icon("trash")}</button>` : ""}<button class="btn btn-primary btn-big grow" data-save>${cur ? "Update" : "See if I can afford it"}</button></div>`,
    { from, title: cur ? "Test purchase" : "Test a purchase", tall: true });
  const el = s.el, months = el.querySelector(".wi-months"), padLabel = el.querySelector("[data-pad-label]");
  const pad = wirePad(el, cur?.amount || 0, { minCents: 1 });
  const label = el.querySelector("[name=date]")?.closest(".field")?.querySelector(".grow");
  el.querySelector(".wi-split").addEventListener("click", (e) => {
    const b = e.target.closest("[data-k]");
    if (!b) return;
    e.currentTarget.dataset.on = b.dataset.k;
    const split = b.dataset.k === "income";
    if (split && st.months < 2) { st.months = 3; months.querySelectorAll("[data-m]").forEach((x) => x.classList.toggle("on", +x.dataset.m === 3)); }
    if (!split) st.months = 1;
    months.classList.toggle("on", split);
    padLabel.textContent = split ? "Each month" : "Price";
    if (label) label.textContent = split ? "First payment" : "When";
  });
  months.addEventListener("click", (e) => {
    const c = e.target.closest("[data-m]");
    if (!c) return;
    st.months = +c.dataset.m;
    months.querySelectorAll("[data-m]").forEach((x) => x.classList.toggle("on", x === c)); pop(c);
  });
  el.querySelector("[data-del]")?.addEventListener("click", () => s.close("delete"));
  el.querySelector("[data-save]").addEventListener("click", () => {
    if (!pad.valid()) { pad.shake(); return; }
    const amount = pad.cents();
    const name = el.querySelector("[name=name]").value.trim() || "Test purchase";
    const date = el.querySelector("[name=date]").value || today();
    s.close({ id: cur?.id ?? nextTestId++, name, amount, date, months: st.months });
  });
  return s.done.then((r) => r || null);
}
