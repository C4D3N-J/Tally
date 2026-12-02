// The category editor (new / edit), shared by the add sheet's "Other" tile and Settings > Categories, plus the colour
// swatches and the searchable icon picker that the account editor uses too.
import { db, PALETTE, postDueRecurring } from "../db.js";
import { esc, today, addPeriod, currencySymbol } from "../fmt.js";
import { icon, sheet, confirmSheet, toast } from "../ui.js";
import { buzz, pop, sparksAt } from "../fx.js";
import { EMOJI_SECTIONS, searchEmoji } from "../emoji.js";

export function swatches(current) {
  return `<div class="swatches">${PALETTE.map((c) => `<button type="button" class="swatch ${c === current ? "on" : ""}" data-color="${c}" style="--c:${c}" aria-label="${c}"></button>`).join("")}</div>`;
}

const btn = (e, current) => `<button type="button" class="emoji ${e === current ? "on" : ""}" data-emoji="${esc(e)}">${esc(e)}</button>`;
const PICTO = /\p{Extended_Pictographic}/u;

// Colour emoji are costly to draw, so the full library isn't drawn at once: the first sections now, the next ones as
// you scroll towards them (see wirePickers).
const FIRST = 2;
const sectionHtml = (s, current) => `<h3 class="emoji-sec">${esc(s.name)}</h3><div class="emoji-grid">${s.items.map((x) => btn(x.e, current)).join("")}</div>`;

function listHtml(q, current) {
  if (!q.trim()) return EMOJI_SECTIONS.slice(0, FIRST).map((s) => sectionHtml(s, current)).join("");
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
  let shown = FIRST;
  const more = () => {
    // within a screenful of the end of what's drawn: add the next section
    while (!q.value.trim() && shown < EMOJI_SECTIONS.length && list.scrollTop + list.clientHeight * 2 > list.scrollHeight) {
      list.insertAdjacentHTML("beforeend", sectionHtml(EMOJI_SECTIONS[shown++], st.emoji));
    }
  };
  list?.addEventListener("scroll", more, { passive: true });
  q?.addEventListener("input", () => { list.innerHTML = listHtml(q.value, st.emoji); list.scrollTop = 0; shown = FIRST; more(); });
  el.addEventListener("click", (e) => {
    const sw = e.target.closest("[data-color]"), em = e.target.closest("[data-emoji]");
    if (sw) { st.color = sw.dataset.color; el.querySelectorAll(".swatch").forEach((x) => x.classList.toggle("on", x === sw)); pop(sw); }
    if (em) { st.emoji = em.dataset.emoji; el.querySelectorAll(".emoji").forEach((x) => x.classList.toggle("on", x === em)); pop(em); buzz.tap(); }
    const prev = el.querySelector(".pick-preview");
    if (prev && (sw || em)) { prev.textContent = st.emoji; prev.style.setProperty("--c", st.color); pop(prev); }
  });
}

const EVERY = ["week", "fortnight", "month", "year"];

/** The repeating item a category owns (made by its "Repeats" switch), if any. */
export function linkedRepeat(categoryId) {
  return db.recurring.filter((r) => r.categoryId === categoryId && !!r.fromCategory).first();
}

/**
 * Opens the editor. `c` = the category to edit, or null for a new one.
 * opts.kind presets expense/income for a new one (and hides the switch); opts.fallback is a category to offer as
 * "Just use Other" instead; opts.amount (cents) pre-fills the repeat amount. Resolves with the saved (or fallback)
 * category id, or null if closed / deleted.
 * The "Repeats" switch gives the category its own repeating item (debit orders, salary...): Tally then adds that
 * transaction by itself on the next date and every period after, like the ones in Settings > Repeating.
 */
export async function editCategory(ctx, c, from, { kind = null, fallback = null, amount = 0 } = {}) {
  const st = { name: c?.name || "", emoji: c?.emoji || "✨", color: c?.color || PALETTE[(Math.random() * PALETTE.length) | 0], kind: c?.kind || kind || "expense" };
  const rep = c ? await linkedRepeat(c.id) : null;
  const rs = { on: !!rep, every: rep?.every || "month", next: rep?.next || addPeriod(today(), "month"), nextTouched: !!rep,
    amount: rep ? Math.abs(rep.amount) / 100 : amount > 0 ? amount / 100 : "" };
  const s = sheet(`
    <div class="pick-head"><span class="pick-preview row-ic lg" style="--c:${st.color}">${esc(st.emoji)}</span>
      <input class="input grow no-jelly" name="name" placeholder="${c ? "Name" : "Name your new category"}" value="${esc(st.name)}" maxlength="30"></div>
    ${c || kind ? "" : `<div class="seg seg-sm seg-k" data-on="${st.kind}"><i class="seg-blob"></i><button data-k="expense">Expense</button><button data-k="income">Income</button></div>`}
    <div class="repeat-box ${rs.on ? "on" : ""}">
      <label class="set-row"><span>${icon("repeat")}<span class="stack"><b>Repeats</b><small>Debit orders, salary, subscriptions…</small></span></span>
        <span class="switch"><input type="checkbox" data-repeat ${rs.on ? "checked" : ""}><i></i></span></label>
      <div class="repeat-fields">
        <label class="field">${esc(currencySymbol())}<input class="no-jelly" name="ramount" inputmode="decimal" placeholder="How much each time" value="${rs.amount}"></label>
        <div class="chips-scroll every">${EVERY.map((e) => `<button type="button" class="chip ${e === rs.every ? "on" : ""}" data-every="${e}">Every ${e}</button>`).join("")}</div>
        <label class="field">${icon("cal")}<span class="grow">Next one</span><input class="no-jelly" type="date" name="rnext" value="${rs.next}"></label>
        <p class="fine">Tally adds it for you on that date, then every <span data-every-word>${rs.every}</span>. You'll find it in Settings → Repeating too.</p>
      </div>
    </div>
    ${swatches(st.color)}${emojiPicker(st.emoji)}
    <div class="entry-actions">${c ? `<button class="btn btn-danger-quiet" data-del>${icon("trash")}</button>` : ""}${fallback ? `<button class="btn btn-quiet" data-fallback>Just use ${esc(fallback.name)}</button>` : ""}<button class="btn btn-primary btn-big grow" data-save>${c ? "Save" : "Add category"}</button></div>`,
    { from, title: c ? "Edit category" : kind ? `New ${kind} category` : "New category", tall: true });
  wirePickers(s.el, st);
  const nameIn = s.el.querySelector("[name=name]");
  s.el.querySelector(".seg-k")?.addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b) { st.kind = b.dataset.k; e.currentTarget.dataset.on = st.kind; } });
  s.el.querySelector("[data-fallback]")?.addEventListener("click", () => s.close(fallback.id));
  const box = s.el.querySelector(".repeat-box"), nextIn = s.el.querySelector("[name=rnext]");
  s.el.querySelector("[data-repeat]").addEventListener("change", (e) => {
    rs.on = e.target.checked; box.classList.toggle("on", rs.on); buzz.tap();
    if (rs.on) setTimeout(() => box.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
  });
  box.addEventListener("click", (e) => {
    const ev = e.target.closest("[data-every]");
    if (!ev) return;
    rs.every = ev.dataset.every;
    box.querySelectorAll("[data-every]").forEach((x) => x.classList.toggle("on", x === ev));
    box.querySelector("[data-every-word]").textContent = rs.every;
    if (!rs.nextTouched) nextIn.value = addPeriod(today(), rs.every);   // keep "one period from now" until you pick a date
  });
  nextIn.addEventListener("change", () => { rs.nextTouched = true; });
  s.el.querySelector("[data-save]").addEventListener("click", async (e) => {
    st.name = nameIn.value.trim();
    if (!st.name) { nameIn.focus(); return; }
    const amt = Math.round(parseFloat(s.el.querySelector("[name=ramount]").value.replace(/[^\d.]/g, "")) * 100) || 0;
    if (rs.on && amt <= 0) { s.el.querySelector("[name=ramount]").focus(); toast("How much is it each time?"); return; }
    let id = c?.id;
    if (c) await db.categories.update(c.id, { name: st.name, emoji: st.emoji, color: st.color });
    else id = await db.categories.add({ ...st, budget: 0, order: (await db.categories.count()) + 1 });
    let posted = 0;
    if (rs.on) {
      const accounts = await db.accounts.toArray();
      const row = { payee: st.name, amount: st.kind === "income" ? amt : -amt, categoryId: id, every: rs.every, next: nextIn.value || addPeriod(today(), rs.every),
        accountId: rep?.accountId ?? (accounts.find((a) => !a.archived) || accounts[0])?.id, active: rep ? rep.active : 1, fromCategory: 1 };
      if (rep) await db.recurring.update(rep.id, row); else await db.recurring.add(row);
      posted = await postDueRecurring();
    } else if (rep) await db.recurring.delete(rep.id);   // switched off: stop adding it (past ones stay)
    buzz.ok(); sparksAt(e.currentTarget, st.color, 14);
    await ctx.refresh({ refs: true });
    await s.close(id);
    if (posted) toast(`Added ${posted} that ${posted === 1 ? "was" : "were"} already due`);
  });
  s.el.querySelector("[data-del]")?.addEventListener("click", async (e) => {
    const n = await db.txns.where("categoryId").equals(c.id).count();
    const ok = await confirmSheet({ title: `Delete ${c.name}?`, body: n ? `${n} transactions will become uncategorised.` : "Nothing uses it yet.", yes: "Delete", danger: true, from: e.currentTarget });
    if (!ok) return;
    await db.transaction("rw", db.categories, db.txns, db.rules, db.recurring, async () => {
      await db.txns.where("categoryId").equals(c.id).modify({ categoryId: null });
      await db.rules.filter((r) => r.categoryId === c.id).delete();
      await db.recurring.filter((r) => r.categoryId === c.id && !!r.fromCategory).delete();   // its own repeat goes with it
      await db.recurring.filter((r) => r.categoryId === c.id).modify({ categoryId: null });
      await db.categories.delete(c.id);
    });
    await ctx.refresh({ refs: true });
    await s.close(null);
  });
  return s.done.then((r) => (r === undefined ? null : r));
}
