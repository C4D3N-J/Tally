// The add / edit sheet: a big amount on its own calculator keypad, a liquid Expense/Income switch, category chips that light
// up, and a save that sparks. Learns "payee -> category" so the next one is pre-picked.
import { db, saveTxn, learnRule, skipOccurrence, setOnceAmount, setOnceDate, moveSchedule, SAVE_LOOK } from "../db.js";
import { esc, money, today, dayLabel, currencySymbol, shortDate, addPeriod } from "../fmt.js";
import { categorise } from "../csv.js";
import { sheet, icon, toast, confirmSheet } from "../ui.js";
import { buzz, pop, sparksAt, shake, confetti, wobble } from "../fx.js";
import { editCategory, noteRepeatPaid, linkedRepeat } from "./category.js";
import { loadGoals, cheerIfReached } from "./goals.js";
import { press, pressAt, prettyCaret, evaluate, hasOp, pretty, fromCents } from "../calc.js";
import { slideCursor } from "../amountpad.js";

// `expected`: a repeating item expected on a future day (from Activity). It opens filled in; saving makes it a real
// transaction (on whatever date you leave it) and skips that expected one, so it's never counted twice. The trash
// button skips it.
// Changing the amount of a repeating payment (an expected one, or one already added) asks "Just this month" or "Every
// month". Just this month leaves the schedule's amount alone; for an expected one it stays expected, with its own
// amount for that date (recurring.once), until it's added on the day.
// draft: a new one filled in from somewhere else (a bank alert): { kind, amount (cents), payee, date, categoryId }
export async function openEntry(ctx, { txn = null, from = null, kind = "expense", expected = null, goalId = null, draft = null } = {}) {
  const pre = txn || expected;
  const { refs } = ctx;
  const rules = await db.rules.toArray();
  const recent = await db.txns.orderBy("date").reverse().limit(300).toArray();
  const payees = [...new Set(recent.map((t) => t.payee).filter(Boolean))].slice(0, 60);
  const st = {
    kind: pre ? (pre.saved ? "save" : pre.amount > 0 ? "income" : "expense") : kind,
    expr: pre ? fromCents(Math.abs(pre.saved || pre.amount)) : "",   // what's on the calculator, e.g. "12.5+8"
    // Save: money set aside out of your cash (it stays in the balance). "out" takes it back out of savings.
    saveDir: pre?.saved < 0 ? "out" : "in",
    saveRepeat: false,   // new saves only: also put this much away every month from here
    categoryId: pre?.categoryId ?? null,
    accountId: pre?.accountId ?? (refs.accounts.find((a) => !a.archived) || refs.accounts[0])?.id,
    date: pre?.date || today(),
    payee: pre?.payee || "",
    note: txn?.note || "",
    picked: !!pre,
  };
  if (draft && !pre) Object.assign(st, { kind: draft.kind, expr: fromCents(draft.amount), payee: draft.payee || "", date: draft.date || today(),
    categoryId: draft.categoryId ?? null, picked: !!draft.categoryId });
  // savings goals: a save can count towards one (an expected repeating save starts with the one its schedule has)
  const goals = await db.goals.orderBy("order").toArray();

  // Categories that repeat (their own Repeats switch): picking one names the transaction after it, so there's nothing to type
  let repeating = new Set();
  const loadRepeating = async () => { repeating = new Set((await db.recurring.toArray()).filter((r) => r.fromCategory).map((r) => r.categoryId)); };
  await loadRepeating();
  let autoPayee = null;   // the name we filled in (cleared again if you switch to a category that doesn't repeat)
  // the repeating payment this one belongs to, if any, so a new amount can be for this run only
  // (anything repeating: bills, income, saves, ones made in Settings or from a category's Repeats switch)
  const series = expected ? await db.recurring.get(expected.recurringId)
    : txn ? (txn.recurringId && await db.recurring.get(txn.recurringId)) || (!txn.saved && txn.categoryId ? await linkedRepeat(txn.categoryId) : null) || null : null;
  const isSaveSeries = !!series?.saved;
  const orig = expected ? expected.orig ?? expected.date : null;   // the day this run is scheduled for (one-offs are kept under it)
  const per = series?.every === "month" ? "month" : series ? "one" : "";
  st.goalId = goalId ?? txn?.goalId ?? (isSaveSeries ? series.goalId : null) ?? null;
  if (goalId) st.kind = "save";
  st.scope = "one";   // "one": this run only; "all": the schedule's amount from now on

  const cents = () => evaluate(st.expr) ?? 0;
  // ctx.refs, not refs: it's reloaded when a category is added from the "Other" tile
  // a balance adjustment's own category is only shown when you open one (it isn't for ordinary transactions)
  const catsFor = (k) => ctx.refs.categories.filter((c) => c.kind === k || (c.adjust && c.id === txn?.categoryId));
  // The category called "Other" isn't shown as a chip: the Other tile stands for it, and opens the new-category window
  const isOther = (c) => c.name.trim().toLowerCase() === "other";

  const body = `
    <div class="entry-head">
      <div class="seg seg-kind seg-3" role="tablist" aria-label="${txn ? "Edit" : "New"} transaction">
        <i class="seg-blob"></i>
        <button role="tab" data-kind="expense">Expense</button>
        <button role="tab" data-kind="income">Income</button>
        <button role="tab" data-kind="save">Save</button>
      </div>
      <button class="icon-btn" data-close aria-label="Close">${icon("x")}</button>
    </div>
    <div class="amount-wrap">
      <div class="amount" aria-live="polite"><span class="amount-cur">${esc(currencySymbol())}</span><span class="amount-num"></span></div>
      <button class="icon-btn amount-note ${st.note ? "on" : ""}" data-note-toggle aria-label="Add a note">${icon("edit")}</button>
      <button class="icon-btn amount-del no-buzz" data-del-key aria-label="Delete (hold to clear)">${icon("backspace")}</button>
      <div class="amount-calc" aria-live="polite"></div>
    </div>
    <div class="field-row">
      <div class="payee-wrap grow">
        <label class="field">${icon("tag")}<input class="no-jelly" name="payee" placeholder="What was it?" autocomplete="off" value="${esc(st.payee)}" maxlength="80"></label>
        <div class="sugg" role="listbox" aria-label="Suggestions"></div>
      </div>
      <label class="field date-field">${icon("cal")}<span class="date-label"></span><input type="date" name="date" value="${st.date}" max="2100-12-31"></label>
    </div>
    ${series ? `<div class="scope-box" hidden>
      <small class="scope-usual"></small>
      <div class="seg seg-sm seg-scope" data-on="one"><i class="seg-blob"></i><button type="button" data-s="one">Just this ${per}</button><button type="button" data-s="all">Every ${esc(series.every)}</button></div>
    </div>` : ""}
    <div class="cats" role="radiogroup" aria-label="Category"></div>
    <div class="save-opts" hidden>
      <p class="save-why">${esc(SAVE_LOOK.emoji)} Marks part of your balance as savings. Your balance doesn't change.</p>
      <div class="save-chips">
        <button type="button" class="chip" data-dir="in">Put away</button>
        <button type="button" class="chip" data-dir="out">Take out</button>
        ${txn || expected ? "" : `<button type="button" class="chip" data-repeat>${icon("repeat")} Every month</button>`}
      </div>
      ${goals.length ? `<small class="eyebrow goal-eyebrow">Towards</small><div class="save-chips goal-chips">
        <button type="button" class="chip" data-goal="">No goal</button>
        ${goals.map((g) => `<button type="button" class="chip" data-goal="${g.id}">${esc(g.emoji)} ${esc(g.name)}</button>`).join("")}
      </div>` : ""}
    </div>
    ${refs.accounts.filter((a) => !a.archived).length > 1 ? `<div class="accts chips-scroll">${refs.accounts.filter((a) => !a.archived).map((a) => `<button class="chip" data-acct="${a.id}">${esc(a.emoji)} ${esc(a.name)}</button>`).join("")}</div>` : ""}
    <label class="field note-field" ${st.note ? "" : "hidden"}>${icon("edit")}<input class="no-jelly" name="note" placeholder="Note (optional)" value="${esc(st.note)}" maxlength="140"></label>
    <div class="keypad">
      ${["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", ".", "0", "=", "+"].map((k) => `<button class="key no-buzz ${"÷×−+".includes(k) ? "key-op" : k === "=" ? "key-eq" : ""}" data-key="${k}" aria-label="${{ "÷": "divide", "×": "times", "−": "minus", "+": "plus", "=": "equals" }[k] || k}">${k}</button>`).join("")}
    </div>
    <div class="entry-actions">
      ${txn || expected ? `<button class="btn btn-danger-quiet" data-del aria-label="${expected ? "Skip this one" : "Delete"}">${icon("trash")}</button>` : ""}
      <button class="btn btn-primary btn-big grow" data-save>${txn ? "Save changes" : expected ? "Save" : "Add"}</button>
    </div>`;

  // no title bar: the Expense/Income switch and the close button share the top row, so the whole sheet fits a phone
  const s = sheet(body, { from, tall: true });
  const el = s.el;
  const num = el.querySelector(".amount-num");
  const segEl = el.querySelector(".seg-kind");

  const calcEl = el.querySelector(".amount-calc");
  // the cursor in the amount (null = at the end): slide sideways on the amount or the keypad to move it
  let cur = null, sliding = false;
  const at = () => (cur == null || cur > st.expr.length ? st.expr.length : cur);
  const apply = (r) => { st.expr = r.expr; cur = r.pos >= r.expr.length ? null : r.pos; };
  function paintAmount(bump) {
    const amt = el.querySelector(".amount");
    const sum = hasOp(st.expr);
    num.innerHTML = prettyCaret(st.expr, at(), sliding);
    amt.classList.toggle("is-zero", !st.expr);
    amt.classList.toggle("is-expr", sum);
    fitAmount(amt);
    const c = evaluate(st.expr);
    calcEl.textContent = !sum ? "" : c === null ? "Can't divide by zero" : c <= 0 ? `= ${money(c)} (needs to be above zero)` : `= ${money(c)}`;
    el.querySelector(".key-eq").classList.toggle("ready", sum);
    if (bump) pop(num);
    paintScope();
  }
  // "Just this month / Every month" shows once the amount differs from the repeating payment's usual amount
  function paintScope() {
    const box = el.querySelector(".scope-box");
    if (!box) return;
    const c = evaluate(st.expr);
    const usual = Math.abs(series.saved || series.amount || 0);
    const newAmt = !!usual && !!c && c > 0 && c !== usual;
    const newDay = !!expected && st.date !== orig && st.date > today();   // a day that's passed: it's a real one now
    box.hidden = !(newAmt || newDay) || (st.kind === "save") !== isSaveSeries;
    // "Usually R 2 707", "Due 1 Feb" or "Usually R 2 707 on 1 Feb"
    if (!box.hidden) box.querySelector(".scope-usual").textContent = `${newAmt ? `Usually ${money(usual)}${newDay ? ` on ${shortDate(orig)}` : ""}` : `Due ${shortDate(orig)}`}. Change it for`;
  }
  // shrink the number until it fits beside the currency and the two buttons (measured, so it works for any length,
  // font or currency). Runs once per key press, not per frame.
  function fitAmount(amt) {
    num.style.fontSize = "";
    const cs = getComputedStyle(amt);
    const room = amt.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - amt.querySelector(".amount-cur").offsetWidth - parseFloat(cs.columnGap || 0) - 2;
    const w = num.scrollWidth;
    if (room > 0 && w > room) num.style.fontSize = Math.max(14, Math.floor(parseFloat(getComputedStyle(num).fontSize) * room / w)) + "px";
  }
  function paintSave() {
    el.querySelectorAll("[data-dir]").forEach((b) => b.classList.toggle("on", b.dataset.dir === st.saveDir));
    el.querySelector("[data-repeat]")?.classList.toggle("on", st.saveRepeat);
    const rb = el.querySelector("[data-repeat]");
    if (rb) rb.disabled = st.saveDir === "out";
    el.querySelectorAll("[data-goal]").forEach((b) => b.classList.toggle("on", String(st.goalId ?? "") === b.dataset.goal));
  }
  function paintKind() {
    segEl.dataset.on = st.kind;
    segEl.querySelectorAll("[data-kind]").forEach((b) => b.setAttribute("aria-selected", b.dataset.kind === st.kind));
    el.querySelector(".amount").dataset.kind = st.kind;
    const save = st.kind === "save";
    el.querySelector(".cats").hidden = save;
    el.querySelector(".save-opts").hidden = !save;
    el.querySelector("[name=payee]").placeholder = save ? "What's it for? (optional)" : "What was it?";
    paintSave();
    if (save) { st.categoryId = null; return; }
    const cats = catsFor(st.kind);
    if (!cats.some((c) => c.id === st.categoryId)) st.categoryId = null;
    const other = cats.find(isOther), shown = cats.filter((c) => c !== other);
    const otherOn = !!other && other.id === st.categoryId;
    el.querySelector(".cats").innerHTML = shown.map((c, i) => `
      <button class="cat-pick ${c.id === st.categoryId ? "on" : ""}" role="radio" aria-checked="${c.id === st.categoryId}" data-cat="${c.id}" style="--c:${c.color};--i:${i}">
        <span>${esc(c.emoji)}</span><small>${esc(c.name)}</small></button>`).join("") + `
      <button class="cat-pick cat-other ${otherOn ? "on" : ""}" role="radio" aria-checked="${otherOn}" data-other style="--c:${other?.color || "#64748b"};--i:${shown.length}">
        <span>${otherOn ? esc(other.emoji) : icon("plus")}</span><small>Other</small></button>`;
  }
  function paintAcct() { el.querySelectorAll("[data-acct]").forEach((b) => b.classList.toggle("on", +b.dataset.acct === st.accountId)); }
  function paintDate() { el.querySelector(".date-label").textContent = dayLabel(st.date); paintScope(); }

  paintAmount(); paintKind(); paintAcct(); paintDate();

  el.querySelector(".seg-scope")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-s]");
    if (!b || b.dataset.s === st.scope) return;
    st.scope = b.dataset.s; e.currentTarget.dataset.on = st.scope; buzz.soft(); wobble(e.currentTarget.querySelector(".seg-blob"), 0.8, 600);
  });
  segEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-kind]");
    if (!b || b.dataset.kind === st.kind) return;
    st.kind = b.dataset.kind; buzz.soft(); paintKind();
  });
  el.querySelector(".keypad").addEventListener("click", (e) => {
    const k = e.target.closest("[data-key]")?.dataset.key;
    if (!k) return;
    buzz.tap();
    const before = st.expr, r = pressAt(st.expr, at(), k);
    if (!r) { if ((k === "=" && hasOp(before)) || at() < before.length) shake(el.querySelector(".amount")); return; }
    apply(r);
    paintAmount(k === "=" ? false : true);
    if (k === "=") { pop(el.querySelector(".amount")); sparksAt(el.querySelector(".amount-num"), "var(--au-c3)", 10); }
  });
  // backspace beside the amount: tap to delete one, hold to clear
  // the note is tucked behind the pencil beside the amount until you want it
  el.querySelector("[data-note-toggle]").addEventListener("click", (e) => {
    const nf = el.querySelector(".note-field"), inp = nf.querySelector("input");
    if (nf.hidden) { nf.hidden = false; e.currentTarget.classList.add("on"); inp.focus(); }
    else if (!inp.value) { nf.hidden = true; e.currentTarget.classList.remove("on"); }
    else inp.focus();
  });
  const delBtn = el.querySelector("[data-del-key]");
  let hold = null;
  delBtn.addEventListener("pointerdown", () => { hold = setTimeout(() => { hold = "fired"; if (st.expr) { st.expr = ""; cur = null; buzz.thud(); paintAmount(); shake(el.querySelector(".amount")); } }, 450); });
  const stopHold = () => { if (hold !== "fired") clearTimeout(hold); };
  delBtn.addEventListener("pointerup", stopHold);
  delBtn.addEventListener("pointerleave", stopHold);
  delBtn.addEventListener("click", () => {
    if (hold === "fired") { hold = null; return; }
    hold = null;
    const r = pressAt(st.expr, at(), "del");
    if (!r) { if (st.expr) shake(el.querySelector(".amount")); return; }
    buzz.tap(); apply(r); paintAmount();
  });
  slideCursor([el.querySelector(".amount"), el.querySelector(".keypad")], {
    move: (n) => { const p = Math.max(0, Math.min(st.expr.length, at() + n)); if (p !== at()) { cur = p; buzz.tap(); paintAmount(); } },
    onSlide: (on) => { sliding = on; el.querySelector(".amount").classList.toggle("sliding", on); if (!on && at() >= st.expr.length) cur = null; paintAmount(); },
  });
  // Hold a category to edit it (rename, icon, colour, repeats, delete). A drag or scroll cancels the hold.
  const catsEl = el.querySelector(".cats");
  let holdT = null, held = false, hx = 0, hy = 0;
  const cancelHold = () => { clearTimeout(holdT); holdT = null; };
  catsEl.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("[data-cat], [data-other]");
    if (!b) return;
    held = false; hx = e.clientX; hy = e.clientY;
    cancelHold();
    holdT = setTimeout(async () => {
      holdT = null;
      const c = b.dataset.cat ? ctx.refs.categories.find((x) => x.id === +b.dataset.cat) : catsFor(st.kind).find(isOther);
      if (!c) return;   // the Other tile with no "Other" category behind it: nothing to edit
      held = true; buzz.thud(); pop(b);
      await editCategory(ctx, c, b);
      paintKind();      // renamed, recoloured or deleted: redraw the chips
    }, 480);
  });
  catsEl.addEventListener("pointermove", (e) => { if (holdT && Math.hypot(e.clientX - hx, e.clientY - hy) > 9) cancelHold(); });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) catsEl.addEventListener(ev, cancelHold);
  catsEl.addEventListener("scroll", cancelHold, { passive: true });
  catsEl.addEventListener("contextmenu", (e) => e.preventDefault());
  catsEl.addEventListener("click", async (e) => {
    if (held) { held = false; e.preventDefault(); return; }   // the lift-off after a hold isn't a pick
    const ob = e.target.closest("[data-other]");
    if (ob) {
      const other = catsFor(st.kind).find(isOther);
      const id = await editCategory(ctx, null, ob, { kind: st.kind, fallback: other || null });
      if (id == null) return;
      st.categoryId = id; st.picked = true; paintKind();
      await loadRepeating(); namePayee();
      const nb = el.querySelector(`[data-cat="${id}"]`) || el.querySelector("[data-other]");
      nb.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
      sparksAt(nb, nb.style.getPropertyValue("--c"), 12); pop(nb);
      return;
    }
    const b = e.target.closest("[data-cat]");
    if (!b) return;
    st.categoryId = +b.dataset.cat; st.picked = true;
    namePayee();
    wobble(b.querySelector("span"), 1.6, 560);
    el.querySelectorAll(".cat-pick").forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-checked", on); });
    sparksAt(b, b.style.getPropertyValue("--c"), 8);
  });
  el.querySelector(".save-opts").addEventListener("click", (e) => {
    const d = e.target.closest("[data-dir]"), r = e.target.closest("[data-repeat]"), gb = e.target.closest("[data-goal]");
    if (gb) { st.goalId = gb.dataset.goal ? +gb.dataset.goal : null; buzz.soft(); pop(gb); }
    if (d) { st.saveDir = d.dataset.dir; if (st.saveDir === "out") st.saveRepeat = false; buzz.soft(); pop(d); }
    if (r && !r.disabled) { st.saveRepeat = !st.saveRepeat; buzz.soft(); pop(r); }
    paintSave();
  });
  el.querySelector(".accts")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-acct]");
    if (b) { st.accountId = +b.dataset.acct; paintAcct(); }
  });
  const payeeIn = el.querySelector("[name=payee]");
  // Suggestions from what you've typed before: a themed list floating over the sheet (it never moves anything else)
  const suggEl = el.querySelector(".sugg");
  const paintSugg = () => {
    const q = payeeIn.value.trim().toLowerCase();
    const hits = payees.filter((p) => p.toLowerCase() !== q && (!q || p.toLowerCase().includes(q))).slice(0, 5);
    suggEl.innerHTML = hits.map((p) => `<button type="button" class="sugg-row" data-sugg="${esc(p)}">${icon("repeat")}<span>${esc(p)}</span></button>`).join("");
    suggEl.classList.toggle("open", hits.length > 0 && document.activeElement === payeeIn);
  };
  payeeIn.addEventListener("focus", paintSugg);
  payeeIn.addEventListener("blur", () => setTimeout(() => suggEl.classList.remove("open"), 120));
  suggEl.addEventListener("pointerdown", (e) => e.preventDefault());   // keep the keyboard up while picking
  suggEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-sugg]");
    if (!b) return;
    payeeIn.value = b.dataset.sugg; pop(b); buzz.soft();
    payeeIn.dispatchEvent(new Event("input", { bubbles: true }));
    suggEl.classList.remove("open"); payeeIn.blur();
  });
  // a repeating category fills "What was it?" with its name, unless you've typed something of your own
  function namePayee() {
    const c = ctx.refs.categories.find((x) => x.id === st.categoryId);
    const mine = st.payee.trim() && st.payee !== autoPayee;
    if (mine) return;
    const name = c && repeating.has(c.id) ? c.name : "";
    if (!name && !autoPayee) return;
    st.payee = payeeIn.value = name;
    autoPayee = name || null;
  }
  payeeIn.addEventListener("input", () => {
    paintSugg();
    st.payee = payeeIn.value;
    autoPayee = null;
    if (st.picked || st.kind === "save") return;
    // Guess the category from what you've called this before
    const guess = categorise(st.payee, st.kind === "income" ? 1 : -1, rules, ctx.refs.categories);
    if (guess && guess !== st.categoryId) {
      st.categoryId = guess; paintKind();
      const b = el.querySelector(`[data-cat="${guess}"]`) || el.querySelector("[data-other]");
      if (b) pop(b);
    }
  });
  el.querySelector("[name=note]").addEventListener("input", (e) => (st.note = e.target.value));
  const dateIn = el.querySelector("[name=date]");
  dateIn.addEventListener("change", () => { if (dateIn.value) { st.date = dateIn.value; paintDate(); } });

  // Keyboard up: nothing is hidden or moved under your finger; once the keyboard has opened (the sheet gets shorter),
  // scroll the field you're typing in into view inside the sheet.
  el.addEventListener("focusin", (e) => {
    if (!e.target.matches("input:not([type=date])")) return;
    setTimeout(() => e.target.scrollIntoView({ block: "center", behavior: "smooth" }), 350);
  });

  el.querySelector("[data-save]").addEventListener("click", async (e) => {
    if (evaluate(st.expr) === null || cents() <= 0) {
      shake(el.querySelector(".amount"));
      if (st.expr && hasOp(st.expr)) toast(cents() <= 0 && evaluate(st.expr) !== null ? "The total needs to be above zero" : "That sum doesn't work out");
      return;
    }
    if (st.kind === "save") return addSave(e.currentTarget);
    const amount = st.kind === "income" ? cents() : -cents();
    // an expected one kept as expected needs no category (a salary set up in Settings may not have one)
    if (await keepExpected(amount, e.currentTarget)) return;
    if (!st.categoryId) { shake(el.querySelector(".cats")); toast("Pick a category"); return; }
    // A new one in a repeating category, dated before the next payment is due: is it that payment (added now to set
    // its amount) or a separate one paid today? Guessing wrong either counts money that hasn't gone yet or skips a
    // payment, so ask.
    let advance = true;
    const rep = !txn && !expected && st.categoryId ? await linkedRepeat(st.categoryId) : null;
    if (rep?.active && st.date < rep.next) {
      const pick = await whichPayment(rep, st.date, amount, e.currentTarget);
      if (!pick) return;
      if (pick === "due") { st.date = rep.next; paintDate(); } else advance = false;
    }
    const onlyThis = scopeOne();
    if (expected) { advance = false; await skipOccurrence(expected.recurringId, orig); await setOnceAmount(expected.recurringId, orig, null); await setOnceDate(expected.recurringId, orig, null); }   // it's real now: don't expect it as well
    await saveTxn({ id: txn?.id, date: st.date, amount, categoryId: st.categoryId, accountId: st.accountId, payee: st.payee, note: st.note, recurringId: txn?.recurringId ?? expected?.recurringId, importHash: txn?.importHash });
    if (st.payee && !ctx.refs.cat[st.categoryId]?.adjust) await learnRule(st.payee, st.categoryId);
    if (!onlyThis) await noteRepeatPaid({ categoryId: st.categoryId, amount, accountId: st.accountId, date: st.date, isNew: !txn, advance });
    if (scopeAll() && !series.fromCategory) await db.recurring.update(series.id, { amount });   // one made in Settings: noteRepeatPaid doesn't touch it
    buzz.ok();
    const btn = e.currentTarget;
    sparksAt(btn, "var(--au-c3)", 16);
    if (st.kind === "income" && !txn) confetti({ count: 90, y: innerHeight * 0.6 });
    await s.close(true);
    ctx.refresh({ refs: true, flash: true });   // refs too: a repeating amount can change its budget
  });
  // "Just this month" picked (and showing: the amount differs from the usual one), or "Every month"
  const scopeShown = () => !!series && !el.querySelector(".scope-box").hidden;
  const scopeOne = () => scopeShown() && st.scope === "one";
  const scopeAll = () => scopeShown() && st.scope === "all";
  // An expected one still on its day (same category and account; a save stays a save): it stays expected, with this
  // amount for that day only, or the schedule's new amount for every one. Nothing is added to your transactions until
  // the day comes. value: the amount, or for a save what's put away. Returns true when it handled the save.
  async function keepExpected(value, btn) {
    // a day that's already passed: it happened, so it becomes a real transaction instead
    if (!expected || !series || st.date <= today() || st.accountId !== expected.accountId) return false;
    if (isSaveSeries ? st.kind !== "save" : st.kind === "save" || st.categoryId !== expected.categoryId) return false;
    const one = scopeOne();
    if (one) { await setOnceAmount(series.id, orig, value); await setOnceDate(series.id, orig, st.date); }
    else {
      // every one from now on: the new amount, and on a new day the schedule moves to that day
      const key = st.date !== orig ? await moveSchedule(series.id, orig, st.date) : orig;
      await db.recurring.update(series.id, isSaveSeries ? { saved: value } : { amount: value });
      await setOnceAmount(series.id, key, null);
    }
    buzz.ok();
    sparksAt(btn, isSaveSeries ? SAVE_LOOK.color : "var(--au-c3)", 16);
    await s.close(true);
    ctx.refresh({ refs: true, flash: true });
    if (one) toast(`${expected.payee || "It"}: ${money(Math.abs(value))} on ${shortDate(st.date)}, just this ${per === "month" ? "month" : "once"}`);
    else if (st.date !== orig) toast(`${expected.payee || "It"} is now due every ${series.every} from ${shortDate(st.date)}`);
    return true;
  }
  // A save: amount 0, `saved` set, so the balance stays the same. "Every month" also adds a repeating save from next month.
  async function addSave(btn) {
    const saved = st.saveDir === "out" ? -cents() : cents();
    const payee = st.payee.trim();
    const goalId = st.goalId || null, goal = goals.find((g) => g.id === goalId);
    const before = goalId ? (await loadGoals()).find((g) => g.id === goalId)?.done : false;
    // a repeating save's goal is its schedule's: picking another one changes it for every run
    if (isSaveSeries && (series.goalId || null) !== goalId) await db.recurring.update(series.id, { goalId });
    if (await keepExpected(saved, btn)) return;
    let recurringId = txn?.recurringId ?? expected?.recurringId;
    if (expected) { await skipOccurrence(expected.recurringId, orig); await setOnceAmount(expected.recurringId, orig, null); await setOnceDate(expected.recurringId, orig, null); }
    if (scopeAll()) await db.recurring.update(series.id, { saved });   // "Every month": the repeating save's new amount
    if (!txn && !expected && st.saveRepeat) {
      recurringId = await db.recurring.add({ payee: payee || goal?.name || SAVE_LOOK.name, kind: "save", amount: 0, saved, categoryId: null, accountId: st.accountId,
        every: "month", next: addPeriod(st.date, "month"), active: 1, goalId });
    }
    await saveTxn({ id: txn?.id, date: st.date, amount: 0, saved, accountId: st.accountId, payee: payee || (goal && !txn ? goal.name : payee), note: st.note, recurringId, goalId });
    buzz.ok();
    sparksAt(btn, SAVE_LOOK.color, 16);
    await s.close(true);
    ctx.refresh({ refs: true, flash: true });
    if (st.saveRepeat) toast(`${money(saved, { whole: true })} to ${goal ? goal.name : "savings"} every month`);
    cheerIfReached(goalId, before);
  }

  el.querySelector("[data-del]")?.addEventListener("click", async (e) => {
    if (expected) {
      await skipOccurrence(expected.recurringId, orig);
      await s.close(true);
      ctx.refresh();
      toast(`Skipped ${expected.payee || "it"} on ${shortDate(expected.date)}`, { action: "Undo", onAction: async () => { await skipOccurrence(expected.recurringId, orig, false); ctx.refresh({ flash: true }); } });
      return;
    }
    const ok = await confirmSheet({ title: "Delete this?", body: `${st.payee || "This transaction"}, ${money(txn.saved || txn.amount)}`, yes: "Delete", danger: true, from: e.currentTarget });
    if (!ok) return;
    await db.txns.delete(txn.id);
    await s.close(true);
    ctx.refresh();
    toast("Deleted", { action: "Undo", onAction: async () => { await db.txns.add(txn); ctx.refresh({ flash: true }); } });
  });
  return s.done;
}

/** "Is this the payment due on 1 Jan, or one you paid today?" (for income: "the income expected on 23 Jan, or money
 *  you received today?"). Resolves "due", "now", or null (closed). */
function whichPayment(rep, date, amount, from) {
  const due = esc(shortDate(rep.next)), on = esc(shortDate(date));
  const w = amount > 0
    ? { title: "Which income is this?", next: "is next expected on", it: `It's the ${due} income`, now: `I received this on ${on}`, still: `${due} is still expected as well.` }
    : { title: "Which payment is this?", next: "is next due on", it: `It's the ${due} payment`, now: `I paid this on ${on}`, still: `${due} is still due as well.` };
  const s = sheet(`
    <p class="fine" style="margin-top:0">${esc(rep.payee)} ${w.next} <b>${due}</b>. Which is this ${esc(money(amount))}?</p>
    <div class="pick-two">
      <button class="btn btn-primary btn-big" data-pick="due">${w.it}<small>Scheduled for that day. Your balance changes then, and it repeats from there.</small></button>
      <button class="btn btn-quiet btn-big" data-pick="now">${w.now}<small>Counts now. ${w.still}</small></button>
    </div>`, { from, title: w.title });
  s.el.addEventListener("click", (e) => { const b = e.target.closest("[data-pick]"); if (b) { buzz.tap(); s.close(b.dataset.pick); } });
  return s.done.then((r) => r || null);
}
