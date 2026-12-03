// The category editor (new / edit), shared by the add sheet's "Other" tile and Settings > Categories, plus the colour
// swatches and the searchable icon picker that the account editor uses too.
import { db, PALETTE, postDueRecurring } from "../db.js";
import { esc, money, today, addPeriod } from "../fmt.js";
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
const repeatHint = (kind) => (kind === "income" ? "Salary, allowances, rent you receive…" : "Debit orders, subscriptions, rent…");

/** The repeating item a category owns (made by its "Repeats" switch), if any. */
export function linkedRepeat(categoryId) {
  return db.recurring.filter((r) => r.categoryId === categoryId && !!r.fromCategory).first();
}

/**
 * After a transaction is saved in a category that repeats: remember its amount (and account) for the next ones, and
 * if it falls in the current period (after the previous due date), count it as this period's, so the schedule moves
 * on and it isn't added twice.
 */
export async function noteRepeatPaid({ categoryId, amount, accountId, date, isNew = true, advance = true }) {
  const rep = categoryId ? await linkedRepeat(categoryId) : null;
  if (!rep || !amount) return;
  let next = rep.next, guard = 0;
  if (!isNew) { await db.recurring.update(rep.id, { amount }); return; }   // editing an old one: just the amount
  if (!advance) { await db.recurring.update(rep.id, { amount, accountId: accountId ?? rep.accountId }); return; }   // a separate one: the schedule stays
  if (date > addPeriod(next, rep.every, -1)) while (next <= date && guard++ < 400) next = addPeriod(next, rep.every);
  if (next === rep.next && date > addPeriod(rep.next, rep.every, -1)) next = addPeriod(rep.next, rep.every);   // paid a little early
  await db.recurring.update(rep.id, { amount, accountId: accountId ?? rep.accountId, next });
}

/**
 * Opens the editor. `c` = the category to edit, or null for a new one.
 * opts.kind presets expense/income for a new one (and hides the switch); opts.fallback is a category to offer as
 * "Just use Other" instead. Resolves with the saved (or fallback) category id, or null if closed / deleted.
 * The "Repeats" switch gives the category a schedule (how often + the next date) for debit orders, salary...
 * There's no amount here: the amount comes from the add screen. Each time you add one in this category, Tally
 * remembers its amount and from then on adds it by itself on schedule (see noteRepeatPaid).
 */
export async function editCategory(ctx, c, from, { kind = null, fallback = null, repeat = false } = {}) {
  const st = { name: c?.name || "", emoji: c?.emoji || "✨", color: c?.color || PALETTE[(Math.random() * PALETTE.length) | 0], kind: c?.kind || kind || "expense" };
  const rep = c ? await linkedRepeat(c.id) : null;
  const rs = { on: !!rep || (!c && repeat), every: rep?.every || "month", next: rep?.next || addPeriod(today(), "month"), nextTouched: !!rep };
  const s = sheet(`
    <div class="pick-head"><span class="pick-preview row-ic lg" style="--c:${st.color}">${esc(st.emoji)}</span>
      <input class="input grow no-jelly" name="name" placeholder="${c ? "Name" : "Name your new category"}" value="${esc(st.name)}" maxlength="30"></div>
    ${c || kind ? "" : `<div class="seg seg-sm seg-k" data-on="${st.kind}"><i class="seg-blob"></i><button data-k="expense">Expense</button><button data-k="income">Income</button></div>`}
    <div class="repeat-box ${rs.on ? "on" : ""}">
      <label class="set-row"><span>${icon("repeat")}<span class="stack"><b>Repeats</b><small data-repeat-hint>${repeatHint(st.kind)}</small></span></span>
        <span class="switch"><input type="checkbox" data-repeat ${rs.on ? "checked" : ""}><i></i></span></label>
      <div class="repeat-fields">
        <div class="chips-scroll every">${EVERY.map((e) => `<button type="button" class="chip ${e === rs.every ? "on" : ""}" data-every="${e}">Every ${e}</button>`).join("")}</div>
        <label class="field">${icon("cal")}<span class="grow">Next one</span><input class="no-jelly" type="date" name="rnext" value="${rs.next}"></label>
        <p class="fine">${rep?.amount ? `Tally adds <b>${money(rep.amount)}</b> on that date, then every <span data-every-word>${rs.every}</span>: the amount of the last one you added. Add one with a new amount and it follows.`
          : `Add the amount on the add screen as usual. From then on Tally adds it for you on that date, then every <span data-every-word>${rs.every}</span>, using the amount of the last one you added.`}</p>
      </div>
    </div>
    ${swatches(st.color)}${emojiPicker(st.emoji)}
    <div class="entry-actions">${c ? `<button class="btn btn-danger-quiet" data-del>${icon("trash")}</button>` : ""}${fallback ? `<button class="btn btn-quiet" data-fallback>Just use ${esc(fallback.name)}</button>` : ""}<button class="btn btn-primary btn-big grow" data-save>${c ? "Save" : "Add category"}</button></div>`,
    { from, title: c ? "Edit category" : repeat ? (st.kind === "income" ? "New recurring income" : "New recurring payment") : kind ? `New ${kind} category` : "New category", tall: true });
  wirePickers(s.el, st);
  const nameIn = s.el.querySelector("[name=name]");
  s.el.querySelector(".seg-k")?.addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b) { st.kind = b.dataset.k; e.currentTarget.dataset.on = st.kind; s.el.querySelector("[data-repeat-hint]").textContent = repeatHint(st.kind); } });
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
    let id = c?.id;
    if (c) await db.categories.update(c.id, { name: st.name, emoji: st.emoji, color: st.color });
    else id = await db.categories.add({ ...st, budget: 0, order: (await db.categories.count()) + 1 });
    let posted = 0;
    if (rs.on) {
      const accounts = await db.accounts.toArray();
      // the amount isn't set here: it's kept from the last one added (0 = none yet, so nothing is added until then)
      const row = { payee: st.name, amount: rep?.amount || 0, categoryId: id, every: rs.every, next: nextIn.value || addPeriod(today(), rs.every),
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
