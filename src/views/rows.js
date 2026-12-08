// One transaction row, used on Home and Activity. Swipe left to delete (with undo), tap to edit.
import { esc, money, dayLabel, today, shortDate } from "../fmt.js";
import { icon } from "../ui.js";
import { buzz } from "../fx.js";
import { SAVE_LOOK } from "../db.js";

/** How a transaction (or expected / repeating item) looks in a list: icon, colour, title, category line and amount.
 *  A save shows the money set aside (it doesn't change the balance), in the savings colour. */
export function txnLook(t, refs) {
  if (t.saved || t.kind === "save") {
    const out = (t.saved || 0) < 0;
    return { emoji: SAVE_LOOK.emoji, color: SAVE_LOOK.color, title: t.payee || SAVE_LOOK.name, cat: out ? "Out of savings" : "Into savings",
      amt: `<span class="row-amt save">${out ? "−" : ""}${money(Math.abs(t.saved || 0))}</span>` };
  }
  const c = refs.cat[t.categoryId];
  return { emoji: c?.emoji || "•", color: c?.color || "#64748b", title: t.payee || c?.name || "Untitled", cat: c?.name || "Uncategorised",
    amt: `<span class="row-amt ${t.amount > 0 ? "pos" : ""}">${money(t.amount, { sign: true })}</span>` };
}

/** opts.date: start the second line with the day it happened ("Today", "Yesterday", "Mon, 1 Dec"), for lists not grouped by day. */
export function txnRow(t, refs, i = 0, opts = {}) {
  const L = txnLook(t, refs);
  const a = refs.acct[t.accountId];
  const color = L.color;
  const title = L.title;
  const sub = [opts.date ? dayLabel(t.date) : "", L.cat, refs.accounts.length > 1 && a ? a.name : "", t.recurringId ? "↻" : ""].filter(Boolean).join(" · ");
  // only the first screenful rises in; animating hundreds of rows at once is what makes long lists stutter
  const later = t.date > today();   // future-dated: shown, but not in the balance until its day
  // t.projected: a repeating item expected that day, not a transaction yet. Tap to edit it (that makes it a real one),
  // swipe to skip it.
  const act = t.projected ? "expected" : "edit";
  return `<div class="row-wrap ${i >= 16 ? "no-rise" : ""} ${later ? "is-later" : ""}" style="--i:${Math.min(i, 14)}" data-id="${t.id}">
    <div class="row-del" aria-hidden="true">${icon("trash")}</div>
    <button class="row" data-act="${act}" data-id="${t.id}">
      <span class="row-ic" style="--c:${color}">${esc(L.emoji)}</span>
      <span class="row-main"><b>${esc(title)}</b><small>${t.projected ? `<em class="sched">Expected</em> ${t.usual != null ? `<em class="sched once">usually ${esc(money(Math.abs(t.usual), { whole: true }))}</em> ` : ""}${t.movedFrom ? `<em class="sched once">moved from ${esc(shortDate(t.movedFrom))}</em> ` : ""}` : later ? `<em class="sched">Scheduled</em> ` : ""}${esc(sub)}${t.note ? " · " + esc(t.note) : ""}</small></span>
      ${L.amt}
    </button>
  </div>`;
}

export function groupedRows(list, refs) {
  const byDay = new Map();
  for (const t of list) { if (!byDay.has(t.date)) byDay.set(t.date, []); byDay.get(t.date).push(t); }
  let i = 0;
  return [...byDay.entries()].map(([day, items]) => {
    const net = items.reduce((s, t) => s + t.amount, 0);
    return `<section class="day"><h3 class="day-head"><span>${esc(dayLabel(day))}</span><span class="${net > 0 ? "pos" : ""}">${money(net, { sign: true })}</span></h3>
      ${items.map((t) => txnRow(t, refs, i++)).join("")}</section>`;
  }).join("");
}

/** Swipe-to-delete on .row-wrap children of host. onDelete(id as a string, wrapEl) is called once the row has flown away. */
export function swipeRows(host, onDelete) {
  let el = null, x0 = 0, y0 = 0, dx = 0, locked = null, armed = false;
  host.addEventListener("pointerdown", (e) => {
    const w = e.target.closest(".row-wrap");
    if (!w || e.button) return;
    el = w; x0 = e.clientX; y0 = e.clientY; dx = 0; locked = null; armed = false;
  });
  host.addEventListener("pointermove", (e) => {
    if (!el) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (!locked) {
      if (Math.abs(mx) > 14 && Math.abs(mx) > Math.abs(my) * 2) { locked = "x"; el.classList.add("swiping"); el.setPointerCapture?.(e.pointerId); }
      else if (Math.abs(my) > 8) { locked = "y"; el = null; return; }
      else return;
    }
    dx = Math.min(0, mx);
    const w = el.offsetWidth;
    const pull = dx < -w * 0.6 ? -w * 0.6 - Math.pow(-dx - w * 0.6, 0.7) : dx;
    el.style.setProperty("--dx", pull + "px");
    const nowArmed = -dx > Math.min(140, w * 0.38);
    if (nowArmed !== armed) { armed = nowArmed; el.classList.toggle("armed", armed); buzz.soft(); }
  });
  const end = () => {
    if (!el) return;
    const w = el;
    el = null;
    w.classList.remove("swiping");
    if (locked === "x") {
      // swallow the click that follows a swipe
      const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      w.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => w.removeEventListener("click", swallow, { capture: true }), 350);
    }
    if (armed) {
      buzz.thud();
      w.style.setProperty("--dx", -w.offsetWidth * 1.1 + "px");
      w.classList.add("gone");
      setTimeout(() => onDelete(w.dataset.id, w), 260);   // the id as written: "p…" for an expected item
    } else w.style.setProperty("--dx", "0px");
  };
  host.addEventListener("pointerup", end);
  host.addEventListener("pointercancel", end);
}
