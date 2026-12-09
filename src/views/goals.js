// Savings goals on the Budgets page: a ring per goal (how much of it you've saved), what's left, and when you'll get
// there. A goal's window edits it and puts money towards it. The add window's Save tab picks a goal (entry.js).
import { db, PALETTE } from "../db.js";
import { esc, money, today, shortDate, monthName, addPeriod } from "../fmt.js";
import { ring, drawIn } from "../charts.js";
import { icon, sheet, toast, confirmSheet } from "../ui.js";
import { buzz, sparksAt, confetti } from "../fx.js";
import { swatches, emojiPicker, wirePickers } from "./category.js";
import { amountSheet } from "../amountpad.js";
import { datePicker } from "../pickers.js";
import { goalProgress } from "../goals.js";

/** Every goal with where it stands (goalProgress), in order. */
export async function loadGoals() {
  const [goals, txns, reps] = await Promise.all([db.goals.orderBy("order").toArray(), db.txns.filter((t) => !!t.goalId).toArray(), db.recurring.toArray()]);
  return goalProgress(goals, txns, reps);
}

const whole = (v) => money(v, { whole: true });
const monthOf = (d) => monthName(d.slice(0, 7));

/** One line on how a goal is going. */
export function goalNote(g) {
  if (g.done) return "Reached 🎉";
  if (g.eta) return `${g.late ? "Due" : "On track for"} ${monthOf(g.eta)}${g.late && g.by ? `, after ${shortDate(g.by)}` : ""}`;
  if (g.perMonthNeeded) return `${whole(g.perMonthNeeded)} a month makes it by ${shortDate(g.by)}`;
  return `${whole(g.left)} to go`;
}

/** The Budgets page's section. */
export function goalsSection(goals, i0 = 0) {
  return `<div class="sec-head"><h2>Savings goals</h2><small class="sec-note">${goals.length ? `${whole(goals.reduce((s, g) => s + g.saved, 0))} put towards them` : "Something to save up for"}</small></div>
  <div class="goal-grid">
    ${goals.map((g, i) => `<button class="card goal-card rise" style="--i:${i0 + i}" data-act="goal" data-id="${g.id}">
      ${ring(g.pct, g.color, { size: 62, stroke: 7, label: g.emoji })}
      <b>${esc(g.name)}</b>
      <span class="goal-amt"><b>${whole(g.saved)}</b> of ${whole(g.target)}</span>
      <small class="${g.done ? "pos" : g.late ? "warn" : ""}">${esc(goalNote(g))}</small>
    </button>`).join("")}
    <button class="card add-plan goal-add rise" style="--i:${i0 + goals.length}" data-act="addGoal">${icon("plus")}<span>${goals.length ? "New goal" : "Add a savings goal"}</span></button>
  </div>`;
}

/** Add (g null) or edit a goal. `onSave(ctx, kind)` opens the add window to put money towards it. Resolves true if
 *  anything changed. */
export async function editGoal(ctx, g, from, { openEntry } = {}) {
  const st = { name: g?.name || "", emoji: g?.emoji || "🎯", color: g?.color || PALETTE[(Math.random() * PALETTE.length) | 0], target: g?.target || 0, by: g?.by || "" };
  const s = sheet(`
    ${g ? `<div class="goal-top">${ring(g.pct, g.color, { size: 74, stroke: 8, label: g.emoji })}<div>
        <b class="goal-big">${whole(g.saved)}</b><small>of ${whole(g.target)} · ${Math.round(g.pct * 100)}%</small><small>${esc(goalNote(g))}</small>
        ${g.monthly ? `<small>${whole(g.monthly)} a month going in by itself</small>` : ""}</div></div>
      <button class="btn btn-primary btn-big goal-put" data-put>${icon("plus")} Put money towards it</button>` : ""}
    <div class="pick-head"><span class="pick-preview row-ic lg" style="--c:${st.color}">${esc(st.emoji)}</span>
      <input class="input grow no-jelly" name="name" placeholder="What are you saving for?" value="${esc(st.name)}" maxlength="30"></div>
    <button type="button" class="set-row goal-field" data-target><span>${icon("target")}<b>Target</b></span><small data-show-target>${st.target ? whole(st.target) : "Set an amount"} ${icon("right")}</small></button>
    <button type="button" class="set-row goal-field" data-by><span>${icon("cal")}<b>By</b></span><small data-show-by>${st.by ? shortDate(st.by) : "Any time"} ${icon("right")}</small></button>
    ${swatches(st.color)}${emojiPicker(st.emoji)}
    <div class="entry-actions">${g ? `<button class="btn btn-danger-quiet" data-del aria-label="Delete goal">${icon("trash")}</button>` : ""}<button class="btn btn-primary btn-big grow" data-save>${g ? "Save" : "Add goal"}</button></div>`,
    { from, title: g ? g.name : "New savings goal", tall: true });
  wirePickers(s.el, st);
  drawIn(s.el);
  const nameIn = s.el.querySelector("[name=name]");
  const paint = () => {
    s.el.querySelector("[data-show-target]").innerHTML = `${st.target ? whole(st.target) : "Set an amount"} ${icon("right")}`;
    s.el.querySelector("[data-show-by]").innerHTML = `${st.by ? shortDate(st.by) : "Any time"} ${icon("right")}`;
  };
  s.el.addEventListener("click", async (e) => {
    if (e.target.closest("[data-target]")) {
      const c = await amountSheet({ value: st.target || null, title: "Target", from: e.target.closest("[data-target]"), minCents: 1 });
      if (c) { st.target = c; buzz.tap(); paint(); }
    } else if (e.target.closest("[data-by]")) {
      const d = await datePicker({ value: st.by || addPeriod(today(), "month", 6), min: today(), from: e.target.closest("[data-by]"), title: "Reach it by" });
      if (d) { st.by = d; buzz.tap(); paint(); }
    } else if (e.target.closest("[data-put]")) {
      await s.close(false);
      openEntry?.(ctx, { kind: "save", goalId: g.id, from });
    } else if (e.target.closest("[data-del]")) {
      const ok = await confirmSheet({ title: `Delete "${g.name}"?`, body: "The saves you put towards it stay in your savings.", yes: "Delete", danger: true, from: e.target.closest("[data-del]") });
      if (!ok) return;
      await db.transaction("rw", db.goals, db.txns, db.recurring, async () => {
        await db.goals.delete(g.id);
        await db.txns.where("goalId").equals(g.id).modify({ goalId: null });
        await db.recurring.filter((r) => r.goalId === g.id).modify({ goalId: null });
      });
      buzz.tap(); s.close(true);
    } else if (e.target.closest("[data-save]")) {
      st.name = nameIn.value.trim();
      if (!st.name) { nameIn.focus(); return; }
      if (!st.target) { s.el.querySelector("[data-target]").click(); return; }
      const row = { name: st.name, emoji: st.emoji, color: st.color, target: st.target, by: st.by, updatedAt: Date.now() };
      if (g) await db.goals.update(g.id, row);
      else await db.goals.add({ ...row, order: (await db.goals.count()) + 1, createdAt: Date.now() });
      buzz.ok(); sparksAt(e.target.closest("[data-save]"), st.color, 14);
      if (!g) toast(`Saving for ${st.name}. Pick it when you put money away`);
      s.close(true);
    }
  });
  return s.done;
}

/** After a save towards a goal: a cheer when that took it over the line. */
export async function cheerIfReached(goalId, before) {
  if (!goalId) return;
  const g = (await loadGoals()).find((x) => x.id === goalId);
  if (g?.done && !before) { confetti(); toast(`${g.emoji} ${g.name}: goal reached!`); }
}
