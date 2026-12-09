// "From your bank" on Home: the bank alerts waiting (src/bank.js), each with what Tally made of it. Add opens the add
// window filled in from it, to check and save; × dismisses it. Either way the alert is forgotten.
import { esc, money, shortDate } from "../fmt.js";
import { icon, toast } from "../ui.js";
import { buzz } from "../fx.js";
import { pendingAlerts, dropAlerts } from "../bank.js";
import { openEntry } from "./entry.js";

export async function bankInbox(refs) {
  const list = await pendingAlerts(refs);
  if (!list.length) return { html: "", list };
  const row = (a) => {
    const d = a.draft, c = d?.categoryId ? refs.cat[d.categoryId] : null;
    return `<div class="alert-row" data-alert="${esc(a.id)}">
      <span class="row-ic" style="--c:${c?.color || "#64748b"}">${esc(c?.emoji || (d?.kind === "income" ? "💰" : "🏦"))}</span>
      <span class="alert-mid"><b>${esc(d?.payee || a.appName || "Bank alert")}</b>
        <small>${d ? `<b class="alert-amt ${d.kind === "income" ? "pos" : ""}">${money(d.kind === "income" ? d.amount : -d.amount, { sign: d.kind === "income" })}</b> · ` : ""}${esc(a.appName)} · ${esc(shortDate(d?.date || new Date(a.at).toISOString().slice(0, 10)))}</small></span>
      <button class="btn btn-primary alert-add" data-alert-add="${esc(a.id)}">Add</button>
      <button class="icon-btn sm alert-x" data-alert-x="${esc(a.id)}" aria-label="Dismiss">${icon("x")}</button>
    </div>`;
  };
  return { list, html: `<section class="rise" style="--i:1">
    <div class="sec-head"><h2>From your bank</h2><small class="sec-note">${list.length} to check</small></div>
    <div class="card list-card alert-list">${list.slice(0, 6).map(row).join("")}</div>
  </section>` };
}

/** Open the add window from an alert; the alert goes once it's added. */
export async function addFromAlert(ctx, a, from) {
  const added = await openEntry(ctx, a.draft ? { draft: a.draft, kind: a.draft.kind, from } : { from });
  if (added) { await dropAlerts([a.id]); ctx.refresh(); }
}

export function wireInbox(view, ctx, list) {
  view.querySelector(".alert-list")?.addEventListener("click", async (e) => {
    const add = e.target.closest("[data-alert-add]"), x = e.target.closest("[data-alert-x]");
    if (add) { buzz.tap(); addFromAlert(ctx, list.find((a) => a.id === add.dataset.alertAdd), add); }
    if (x) {
      const rowEl = x.closest("[data-alert]");
      buzz.soft();
      await dropAlerts([x.dataset.alertX]);
      rowEl.remove();
      toast("Dismissed");
      if (!view.querySelector("[data-alert]")) ctx.refresh();
    }
  });
}
