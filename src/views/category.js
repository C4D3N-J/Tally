// The category editor (new / edit), shared by the add sheet's "Other" tile and Settings > Categories, plus the colour
// swatches and the searchable icon picker that the account editor uses too.
import { db, PALETTE } from "../db.js";
import { esc } from "../fmt.js";
import { icon, sheet, confirmSheet } from "../ui.js";
import { buzz, pop, sparksAt } from "../fx.js";
import { EMOJI_SECTIONS, searchEmoji } from "../emoji.js";

export function swatches(current) {
  return `<div class="swatches">${PALETTE.map((c) => `<button type="button" class="swatch ${c === current ? "on" : ""}" data-color="${c}" style="--c:${c}" aria-label="${c}"></button>`).join("")}</div>`;
}

const btn = (e, current) => `<button type="button" class="emoji ${e === current ? "on" : ""}" data-emoji="${esc(e)}">${esc(e)}</button>`;
const PICTO = /\p{Extended_Pictographic}/u;

function listHtml(q, current) {
  if (!q.trim()) {
    return EMOJI_SECTIONS.map((s) => `<h3 class="emoji-sec">${esc(s.name)}</h3><div class="emoji-grid">${s.items.map((x) => btn(x.e, current)).join("")}</div>`).join("");
  }
  const hits = searchEmoji(q);
  // typed or pasted an emoji that isn't in the library? offer it as-is
  const typed = [...new Intl.Segmenter().segment(q.trim())].map((s) => s.segment).filter((g) => PICTO.test(g) && !hits.some((h) => h.e === g));
  const all = [...typed, ...hits.map((h) => h.e)];
  return all.length
    ? `<div class="emoji-grid">${all.map((e) => btn(e, current)).join("")}</div>`
    : `<p class="emoji-none">No icons match “${esc(q.trim())}”. Try another word, or type an emoji with your keyboard.</p>`;
}

export function emojiPicker(current) {
  const n = EMOJI_SECTIONS.reduce((s, x) => s + x.items.length, 0);
  return `<div class="emoji-pick">
    <label class="field emoji-search">${icon("search")}<input class="no-jelly" type="search" data-emoji-q placeholder="Search ${n} icons: coffee, rent, dog…" autocomplete="off" enterkeyhint="search"></label>
    <div class="emoji-scroll" data-emoji-list>${listHtml("", current)}</div>
  </div>`;
}

/** Wires the swatches, the icon picker and its search to `st` ({ color, emoji }) and the .pick-preview. */
export function wirePickers(el, st) {
  const q = el.querySelector("[data-emoji-q]"), list = el.querySelector("[data-emoji-list]");
  q?.addEventListener("input", () => { list.innerHTML = listHtml(q.value, st.emoji); list.scrollTop = 0; });
  el.addEventListener("click", (e) => {
    const sw = e.target.closest("[data-color]"), em = e.target.closest("[data-emoji]");
    if (sw) { st.color = sw.dataset.color; el.querySelectorAll(".swatch").forEach((x) => x.classList.toggle("on", x === sw)); pop(sw); }
    if (em) { st.emoji = em.dataset.emoji; el.querySelectorAll(".emoji").forEach((x) => x.classList.toggle("on", x === em)); pop(em); buzz.tap(); }
    const prev = el.querySelector(".pick-preview");
    if (prev && (sw || em)) { prev.textContent = st.emoji; prev.style.setProperty("--c", st.color); pop(prev); }
  });
}

/**
 * Opens the editor. `c` = the category to edit, or null for a new one.
 * opts.kind presets expense/income for a new one (and hides the switch); opts.fallback is a category to offer as
 * "Just use Other" instead. Resolves with the saved (or fallback) category id, or null if closed / deleted.
 */
export function editCategory(ctx, c, from, { kind = null, fallback = null } = {}) {
  const st = { name: c?.name || "", emoji: c?.emoji || "✨", color: c?.color || PALETTE[(Math.random() * PALETTE.length) | 0], kind: c?.kind || kind || "expense" };
  const s = sheet(`
    <div class="pick-head"><span class="pick-preview row-ic lg" style="--c:${st.color}">${esc(st.emoji)}</span>
      <input class="input grow no-jelly" name="name" placeholder="${c ? "Name" : "Name your new category"}" value="${esc(st.name)}" maxlength="30"></div>
    ${c || kind ? "" : `<div class="seg seg-sm seg-k" data-on="${st.kind}"><i class="seg-blob"></i><button data-k="expense">Expense</button><button data-k="income">Income</button></div>`}
    ${swatches(st.color)}${emojiPicker(st.emoji)}
    <div class="entry-actions">${c ? `<button class="btn btn-danger-quiet" data-del>${icon("trash")}</button>` : ""}${fallback ? `<button class="btn btn-quiet" data-fallback>Just use ${esc(fallback.name)}</button>` : ""}<button class="btn btn-primary btn-big grow" data-save>${c ? "Save" : "Add category"}</button></div>`,
    { from, title: c ? "Edit category" : kind ? `New ${kind} category` : "New category", tall: true });
  wirePickers(s.el, st);
  const nameIn = s.el.querySelector("[name=name]");
  s.el.querySelector(".seg-k")?.addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b) { st.kind = b.dataset.k; e.currentTarget.dataset.on = st.kind; } });
  s.el.querySelector("[data-fallback]")?.addEventListener("click", () => s.close(fallback.id));
  s.el.querySelector("[data-save]").addEventListener("click", async (e) => {
    st.name = nameIn.value.trim();
    if (!st.name) { nameIn.focus(); return; }
    let id = c?.id;
    if (c) await db.categories.update(c.id, { name: st.name, emoji: st.emoji, color: st.color });
    else id = await db.categories.add({ ...st, budget: 0, order: (await db.categories.count()) + 1 });
    buzz.ok(); sparksAt(e.currentTarget, st.color, 14);
    await ctx.refresh({ refs: true });
    await s.close(id);
  });
  s.el.querySelector("[data-del]")?.addEventListener("click", async (e) => {
    const n = await db.txns.where("categoryId").equals(c.id).count();
    const ok = await confirmSheet({ title: `Delete ${c.name}?`, body: n ? `${n} transactions will become uncategorised.` : "Nothing uses it yet.", yes: "Delete", danger: true, from: e.currentTarget });
    if (!ok) return;
    await db.transaction("rw", db.categories, db.txns, db.rules, db.recurring, async () => {
      await db.txns.where("categoryId").equals(c.id).modify({ categoryId: null });
      await db.rules.filter((r) => r.categoryId === c.id).delete();
      await db.recurring.filter((r) => r.categoryId === c.id).modify({ categoryId: null });
      await db.categories.delete(c.id);
    });
    await ctx.refresh({ refs: true });
    await s.close(null);
  });
  return s.done.then((r) => (r === undefined ? null : r));
}
