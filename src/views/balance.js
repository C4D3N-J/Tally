// "What's in your account right now?" Tally stores an opening balance per account (what it held before anything in
// Tally), but people know today's balance, not that. So this asks for today's balance and works the opening out:
// opening = balance now - everything already in Tally up to today. Future-dated (scheduled) ones don't count yet.
import { db } from "../db.js";
import { esc, money, today, currencySymbol } from "../fmt.js";
import { icon, sheet, toast } from "../ui.js";
import { buzz, shake, sparksAt, pop } from "../fx.js";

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
    <p class="fine" style="margin-top:0">Check your banking app and enter what's in the account <b>right now</b>. Tally works out the rest, including anything you've already added, so your balance carries on from here.</p>
    ${accounts.length > 1 ? `<div class="chips-scroll sb-accts">${accounts.map((a) => `<button type="button" class="chip ${a.id === st.id ? "on" : ""}" data-sb-acct="${a.id}">${esc(a.emoji)} ${esc(a.name)}</button>`).join("")}</div>` : ""}
    <div class="seg seg-sm sb-sign" data-on="${st.owing ? "income" : "expense"}"><i class="seg-blob"></i><button data-k="expense">In the account</button><button data-k="income">Owing / overdrawn</button></div>
    <label class="field sb-field">${esc(currencySymbol())}<input class="no-jelly" name="now" inputmode="decimal" placeholder="Balance right now" value="${cur ? (Math.abs(cur) / 100).toFixed(2) : ""}" autocomplete="off"></label>
    <div class="entry-actions"><button class="btn btn-primary btn-big grow" data-save>Set balance</button></div>`,
    { from, title: "Balance right now" });
  const el = s.el, input = el.querySelector("[name=now]");
  el.querySelector(".sb-sign").addEventListener("click", (e) => {
    const b = e.target.closest("[data-k]");
    if (!b) return;
    st.owing = b.dataset.k === "income";
    e.currentTarget.dataset.on = b.dataset.k;
  });
  el.querySelector(".sb-accts")?.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-sb-acct]");
    if (!b) return;
    st.id = +b.dataset.sbAcct;
    el.querySelectorAll("[data-sb-acct]").forEach((x) => x.classList.toggle("on", x === b));
    const v = await nowOf(st.id);
    input.value = v ? (Math.abs(v) / 100).toFixed(2) : "";
    st.owing = v < 0; el.querySelector(".sb-sign").dataset.on = st.owing ? "income" : "expense";
    pop(input.closest(".field"));
  });
  el.querySelector("[data-save]").addEventListener("click", async (e) => {
    const raw = input.value.replace(/[^\d.]/g, "");
    if (raw === "" || isNaN(parseFloat(raw))) { shake(input.closest(".field")); input.focus(); return; }
    const now = Math.round(parseFloat(raw) * 100) * (st.owing ? -1 : 1);
    await db.accounts.update(st.id, { opening: now - (await soFar(st.id)) });
    buzz.ok(); sparksAt(e.currentTarget, "var(--au-c3)", 16);
    await s.close(true);
    await ctx.refresh({ refs: true, flash: true });
    toast(`Balance set to ${money(now)}`);
  });
  setTimeout(() => { if (!input.value) input.focus(); }, 450);
  return s.done;
}
