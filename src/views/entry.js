// The add / edit sheet: a big amount on its own keypad, a liquid Expense/Income switch, category chips that light
// up, and a save that sparks. Learns "payee -> category" so the next one is pre-picked.
import { db, saveTxn, learnRule } from "../db.js";
import { esc, money, today, dayLabel, currencySymbol } from "../fmt.js";
import { categorise } from "../csv.js";
import { sheet, icon, toast, confirmSheet } from "../ui.js";
import { buzz, pop, sparksAt, shake, confetti } from "../fx.js";
import { editCategory } from "./category.js";

export async function openEntry(ctx, { txn = null, from = null, kind = "expense" } = {}) {
  const { refs } = ctx;
  const rules = await db.rules.toArray();
  const recent = await db.txns.orderBy("date").reverse().limit(300).toArray();
  const payees = [...new Set(recent.map((t) => t.payee).filter(Boolean))].slice(0, 60);
  const st = {
    kind: txn ? (txn.amount > 0 ? "income" : "expense") : kind,
    digits: txn ? String(Math.abs(txn.amount)) : "",
    categoryId: txn?.categoryId ?? null,
    accountId: txn?.accountId ?? (refs.accounts.find((a) => !a.archived) || refs.accounts[0])?.id,
    date: txn?.date || today(),
    payee: txn?.payee || "",
    note: txn?.note || "",
    picked: !!txn,
  };

  const cents = () => +(st.digits || 0);
  // ctx.refs, not refs: it's reloaded when a category is added from the "Other" tile
  const catsFor = (k) => ctx.refs.categories.filter((c) => c.kind === k);
  // The category called "Other" isn't shown as a chip: the Other tile stands for it, and opens the new-category window
  const isOther = (c) => c.name.trim().toLowerCase() === "other";

  const body = `
    <div class="seg seg-kind" role="tablist">
      <i class="seg-blob"></i>
      <button role="tab" data-kind="expense">Expense</button>
      <button role="tab" data-kind="income">Income</button>
    </div>
    <div class="amount" aria-live="polite"><span class="amount-cur">${esc(currencySymbol())}</span><span class="amount-num"></span></div>
    <div class="field-row">
      <label class="field grow">${icon("tag")}<input class="no-jelly" name="payee" list="payees" placeholder="What was it?" autocomplete="off" value="${esc(st.payee)}" maxlength="80"></label>
      <datalist id="payees">${payees.map((p) => `<option value="${esc(p)}">`).join("")}</datalist>
      <label class="field date-field">${icon("cal")}<span class="date-label"></span><input type="date" name="date" value="${st.date}" max="2100-12-31"></label>
    </div>
    <div class="cats" role="radiogroup" aria-label="Category"></div>
    ${refs.accounts.filter((a) => !a.archived).length > 1 ? `<div class="accts chips-scroll">${refs.accounts.filter((a) => !a.archived).map((a) => `<button class="chip" data-acct="${a.id}">${esc(a.emoji)} ${esc(a.name)}</button>`).join("")}</div>` : ""}
    <label class="field note-field">${icon("edit")}<input class="no-jelly" name="note" placeholder="Note (optional)" value="${esc(st.note)}" maxlength="140"></label>
    <div class="keypad">
      ${["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "del"].map((k) => `<button class="key no-buzz" data-key="${k}">${k === "del" ? icon("backspace") : k}</button>`).join("")}
    </div>
    <div class="entry-actions">
      ${txn ? `<button class="btn btn-danger-quiet" data-del>${icon("trash")}</button>` : ""}
      <button class="btn btn-primary btn-big grow" data-save>${txn ? "Save changes" : "Add"}</button>
    </div>`;

  const s = sheet(body, { from, title: txn ? "Edit" : "New", tall: true });
  const el = s.el;
  const num = el.querySelector(".amount-num");
  const segEl = el.querySelector(".seg-kind");

  function paintAmount(bump) {
    const v = cents();
    num.textContent = (v / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    el.querySelector(".amount").classList.toggle("is-zero", v === 0);
    if (bump) pop(num);
  }
  function paintKind() {
    segEl.dataset.on = st.kind;
    segEl.querySelectorAll("[data-kind]").forEach((b) => b.setAttribute("aria-selected", b.dataset.kind === st.kind));
    el.querySelector(".amount").dataset.kind = st.kind;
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
  function paintDate() { el.querySelector(".date-label").textContent = dayLabel(st.date); }

  paintAmount(); paintKind(); paintAcct(); paintDate();

  segEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-kind]");
    if (!b || b.dataset.kind === st.kind) return;
    st.kind = b.dataset.kind; buzz.soft(); paintKind();
  });
  el.querySelector(".keypad").addEventListener("click", (e) => {
    const k = e.target.closest("[data-key]")?.dataset.key;
    if (!k) return;
    buzz.tap();
    if (k === "del") st.digits = st.digits.slice(0, -1);
    else if ((st.digits + k).replace(/^0+/, "").length <= 9) st.digits = (st.digits + k).replace(/^0+/, "");
    paintAmount(k !== "del");
  });
  el.querySelector(".cats").addEventListener("click", async (e) => {
    const ob = e.target.closest("[data-other]");
    if (ob) {
      const other = catsFor(st.kind).find(isOther);
      const id = await editCategory(ctx, null, ob, { kind: st.kind, fallback: other || null });
      if (id == null) return;
      st.categoryId = id; st.picked = true; paintKind();
      const nb = el.querySelector(`[data-cat="${id}"]`) || el.querySelector("[data-other]");
      nb.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
      sparksAt(nb, nb.style.getPropertyValue("--c"), 12); pop(nb);
      return;
    }
    const b = e.target.closest("[data-cat]");
    if (!b) return;
    st.categoryId = +b.dataset.cat; st.picked = true;
    el.querySelectorAll(".cat-pick").forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-checked", on); });
    sparksAt(b, b.style.getPropertyValue("--c"), 8);
  });
  el.querySelector(".accts")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-acct]");
    if (b) { st.accountId = +b.dataset.acct; paintAcct(); }
  });
  const payeeIn = el.querySelector("[name=payee]");
  payeeIn.addEventListener("input", () => {
    st.payee = payeeIn.value;
    if (st.picked) return;
    // Guess the category from what you've called this before
    const guess = categorise(st.payee, st.kind === "income" ? 1 : -1, rules, ctx.refs.categories);
    if (guess && guess !== st.categoryId) {
      st.categoryId = guess; paintKind();
      const b = el.querySelector(`[data-cat="${guess}"]`) || el.querySelector("[data-other]");
      b && b.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    }
  });
  el.querySelector("[name=note]").addEventListener("input", (e) => (st.note = e.target.value));
  const dateIn = el.querySelector("[name=date]");
  dateIn.addEventListener("change", () => { if (dateIn.value) { st.date = dateIn.value; paintDate(); } });

  // Keyboard up = hide the keypad so the field stays visible
  el.addEventListener("focusin", (e) => { if (e.target.matches("input:not([type=date])")) el.classList.add("typing"); });
  el.addEventListener("focusout", () => setTimeout(() => { if (!el.contains(document.activeElement) || !document.activeElement.matches("input")) el.classList.remove("typing"); }, 60));

  el.querySelector("[data-save]").addEventListener("click", async (e) => {
    if (!cents()) { shake(el.querySelector(".amount")); return; }
    if (!st.categoryId) { shake(el.querySelector(".cats")); toast("Pick a category"); return; }
    const amount = st.kind === "income" ? cents() : -cents();
    await saveTxn({ id: txn?.id, date: st.date, amount, categoryId: st.categoryId, accountId: st.accountId, payee: st.payee, note: st.note, recurringId: txn?.recurringId, importHash: txn?.importHash });
    if (st.payee) await learnRule(st.payee, st.categoryId);
    buzz.ok();
    const btn = e.currentTarget;
    sparksAt(btn, "var(--au-c3)", 16);
    if (st.kind === "income" && !txn) confetti({ count: 90, y: innerHeight * 0.6 });
    await s.close(true);
    ctx.refresh({ flash: true });
  });
  el.querySelector("[data-del]")?.addEventListener("click", async (e) => {
    const ok = await confirmSheet({ title: "Delete this?", body: `${st.payee || "This transaction"}, ${money(txn.amount)}`, yes: "Delete", danger: true, from: e.currentTarget });
    if (!ok) return;
    await db.txns.delete(txn.id);
    await s.close(true);
    ctx.refresh();
    toast("Deleted", { action: "Undo", onAction: async () => { await db.txns.add(txn); ctx.refresh({ flash: true }); } });
  });
  return s.done;
}
