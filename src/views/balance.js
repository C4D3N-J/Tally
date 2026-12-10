// "What's in your account right now?" People know today's balance, not what the account held before Tally.
// - A new account (nothing added yet): the opening balance is set, so it starts from there.
// - Otherwise the difference is added today as a "Balance adjustment" transaction, so the history shows where the
//   balance moved instead of the whole timeline jumping. Future-dated (scheduled) ones don't count yet.
import { db, adjustCategory, saveTxn } from "../db.js";
import { esc, money, today, currencySymbol } from "../fmt.js";
import { icon, sheet, toast } from "../ui.js";
import { buzz, sparksAt } from "../fx.js";
import { padHtml, wirePad } from "../amountpad.js";

async function soFar(accountId) {
  const t = today();
  let s = 0;
  await db.txns.where("accountId").equals(accountId).each((x) => { if (x.date <= t) s += x.amount; });
  return s;
}

export async function editStartingBalance(ctx, from) {
  const accounts = (await db.accounts.toArray()).filter((a) => !a.archived);
  if (!accounts.length) { toast("Add an account first"); return; }
  const st = { id: accounts[0].id, owing: false };
  const nowOf = async (id) => { const a = accounts.find((x) => x.id === id); return (a.opening || 0) + (await soFar(id)); };
  const cur = await nowOf(st.id);
  st.owing = cur < 0;
  const s = sheet(`
    <p class="fine" style="margin-top:0">Check your banking app and enter what's in the account <b>right now</b>. If it's different, Tally adds a <b>Balance adjustment</b> for the difference today, so your history shows where it changed.</p>
    ${accounts.length > 1 ? `<div class="chips-scroll sb-accts">${accounts.map((a) => `<button type="button" class="chip ${a.id === st.id ? "on" : ""}" data-sb-acct="${a.id}">${esc(a.emoji)} ${esc(a.name)}</button>`).join("")}</div>` : ""}
    <div class="seg seg-sm sb-sign" data-on="${st.owing ? "income" : "expense"}"><i class="seg-blob"></i><button data-k="expense">In the account</button><button data-k="income">Owing / overdrawn</button></div>
    ${padHtml()}
    <p class="fine sb-diff" aria-live="polite">&nbsp;</p>
    <div class="entry-actions"><button class="btn btn-primary btn-big grow" data-save>Set balance</button></div>`,
    { from, title: "Balance right now" });
  const el = s.el;
  st.cur = cur;
  st.fresh = !(await db.txns.where("accountId").equals(st.id).count());
  const diffNote = () => {
    const box = el.querySelector(".sb-diff");
    if (!box || !pad) return;
    const d = pad.cents() * (st.owing ? -1 : 1) - st.cur;
    box.innerHTML = !pad.valid() ? "&nbsp;" : st.fresh ? "Sets where this account starts." : !d ? "Matches what Tally has." :
      `Adds <b class="${d > 0 ? "pos" : "neg"}">${d > 0 ? "+" : "−"}${money(Math.abs(d))}</b> as a balance adjustment today.`;
  };
  let pad = null;
  pad = wirePad(el, Math.abs(cur), { minCents: 0, onChange: () => diffNote() });
  diffNote();
  el.querySelector(".sb-sign").addEventListener("click", (e) => {
    const b = e.target.closest("[data-k]");
    if (!b) return;
    st.owing = b.dataset.k === "income";
    e.currentTarget.dataset.on = b.dataset.k;
    diffNote();
  });
  el.querySelector(".sb-accts")?.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-sb-acct]");
    if (!b) return;
    st.id = +b.dataset.sbAcct;
    el.querySelectorAll("[data-sb-acct]").forEach((x) => x.classList.toggle("on", x === b));
    const v = await nowOf(st.id);
    st.cur = v; st.fresh = !(await db.txns.where("accountId").equals(st.id).count());
    st.owing = v < 0; el.querySelector(".sb-sign").dataset.on = st.owing ? "income" : "expense";
    pad.set(Math.abs(v));
    diffNote();
  });
  el.querySelector("[data-save]").addEventListener("click", async (e) => {
    if (!pad.valid()) { pad.shake(); return; }
    const now = pad.cents() * (st.owing ? -1 : 1);
    const diff = now - (await nowOf(st.id));
    if (!diff) { await s.close(true); toast("That already matches"); return; }
    if (!(await db.txns.where("accountId").equals(st.id).count())) await db.accounts.update(st.id, { opening: now - (await soFar(st.id)) });
    else await saveTxn({ date: today(), amount: diff, categoryId: await adjustCategory(), accountId: st.id, payee: "Balance adjustment", note: `Balance set to ${money(now)}` });
    buzz.ok(); sparksAt(e.currentTarget, "var(--au-c3)", 16);
    await s.close(true);
    await ctx.refresh({ refs: true, flash: true });
    toast(`Balance set to ${money(now)}`);
  });
  return s.done;
}
