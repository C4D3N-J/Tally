import { Capacitor } from "@capacitor/core";
import { db, SAVE_LOOK, getSetting, setSetting, exportAll, importAll, wipeAll, ensureSeeded, PALETTE, loadDemo } from "../db.js";
import { esc, money, CURRENCIES, getCurrency, today, shortDate, currencySymbol } from "../fmt.js";
import { icon, actions, sheet, toast, confirmSheet } from "../ui.js";
import { buzz, sparksAt, confetti, pop, wobble } from "../fx.js";
import { swatches, emojiPicker, wirePickers, editCategory } from "./category.js";
import { pickSheet } from "../pickers.js";
import { TERMS_URL, PRIVACY_URL } from "../terms.js";
import { driveAvailable, driveStatus, driveSignIn, driveSignOut, driveSchedule, driveBackupNow, driveList, driveDownload, snapshotNow, driveAllowBackground } from "../drive.js";
import { lockSupported, lockStatus, lockPref, setLockPref, verify, expectAway } from "../lock.js";
import { remindSupported, remindPref, setRemindPref, allowNotifications } from "../remind.js";
import { amountSheet } from "../amountpad.js";
import { bankSupported, bankStatus, bankApps, setBankApps, setBankNudge, openNotificationAccess, openAppInfo, looksLikeBank } from "../bank.js";

export const THEMES = [
  { key: "cobalt", name: "Cobalt", c: ["#3b82f6", "#8b5cf6", "#22d3ee"] },
  { key: "purple", name: "Nebula", c: ["#a855f7", "#ec4899", "#38bdf8"] },
  { key: "red", name: "Ember", c: ["#ef4444", "#f59e0b", "#ec4899"] },
  { key: "emerald", name: "Borealis", c: ["#10b981", "#22d3ee", "#a3e635"] },
  { key: "light", name: "Daylight", c: ["#2563eb", "#7c3aed", "#0ea5e9"] },
];

export async function render(view, ctx, sub) {
  if (sub === "recurring") return renderRecurring(view, ctx);
  if (sub === "categories") return renderCategories(view, ctx);
  if (sub === "accounts") return renderAccounts(view, ctx);
  if (sub === "import") return (await import("./import.js")).render(view, ctx);

  const s = ctx.settings;
  const [nTx, nRec, bal] = await Promise.all([db.txns.count(), db.recurring.count(), import("../db.js").then((m) => m.balances())]);
  ctx.bal = bal.total;
  view.innerHTML = `
  <header class="top"><button class="icon-btn" data-act="back" aria-label="Back">${icon("left")}</button>
    <div class="top-titles center"><h1 class="title-glow">Settings</h1></div><span class="icon-btn ghost"></span></header>

  <section class="rise" style="--i:0"><div class="sec-head"><h2>Look</h2></div>
    <div class="theme-grid">${THEMES.map((t) => `
      <button class="theme-card tilt ${s.theme === t.key ? "on" : ""}" data-act="theme" data-k="${t.key}" style="--a:${t.c[0]};--b:${t.c[1]};--d:${t.c[2]}">
        <span class="theme-sky ${t.key === "light" ? "light" : ""}"><i></i><i></i><i></i></span><b>${esc(t.name)}</b></button>`).join("")}</div>
  </section>

  <section class="card settings-list rise" style="--i:1">
    <div class="set-row"><span>${icon("bolt")}<b>Motion</b></span>
      <div class="seg seg-sm seg-motion" data-on="${s.motion}"><i class="seg-blob"></i>
        ${["full", "calm", "off"].map((m) => `<button data-act="motion" data-m="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join("")}</div></div>
    <div class="set-row"><span>${icon("spark")}<b>Intro</b></span>
      <div class="seg seg-sm seg-motion seg-intro" data-on="${s.intro || "full"}"><i class="seg-blob"></i>
        ${[["full", "Full"], ["quick", "Quick"], ["off", "Off"]].map(([k, l]) => `<button data-act="introPref" data-m="${k}">${l}</button>`).join("")}</div></div>
    <button class="set-row" data-act="intro"><span>${icon("repeat")}<b>Replay the intro</b></span><small>${icon("right")}</small></button>
    <label class="set-row"><span>${icon("phone")}<b>Haptics</b></span>
      <span class="switch"><input type="checkbox" data-set="haptics" ${s.haptics ? "checked" : ""}><i></i></span></label>
    <label class="set-row"><span><em class="cur-badge">${esc(currencySymbol())}</em><b>Currency</b></span>
      <select class="select" data-set="currency">${CURRENCIES.map((c) => `<option ${c === getCurrency() ? "selected" : ""}>${c}</option>`).join("")}</select></label>
  </section>

  <section class="card settings-list rise" style="--i:2">
    <button class="set-row" data-act="balance"><span>${icon("wallet")}<b>Balance right now</b></span><small>${money(ctx.bal ?? 0)} ${icon("right")}</small></button>
    <button class="set-row" data-act="go" data-to="settings/accounts"><span>${icon("wallet")}<b>Accounts</b></span><small>${ctx.refs.accounts.length} ${icon("right")}</small></button>
    <button class="set-row" data-act="go" data-to="settings/categories"><span>${icon("tag")}<b>Categories</b></span><small>${ctx.refs.categories.length} ${icon("right")}</small></button>
    <button class="set-row" data-act="go" data-to="settings/recurring"><span>${icon("repeat")}<b>Repeating</b></span><small>${nRec} ${icon("right")}</small></button>
  </section>

  <div class="sec-head"><h2>Privacy</h2></div>
  <section class="card settings-list rise" style="--i:3" data-lock>${lockSupported ? `<div class="set-row"><span>${icon("finger")}<b>Fingerprint lock</b></span><small>Checking…</small></div>` : `
    <div class="set-row off"><span>${icon("finger")}<b>Fingerprint lock</b></span><small>In the phone app</small></div>`}</section>

  <div class="sec-head"><h2>Reminders</h2></div>
  <section class="card settings-list rise" style="--i:3" data-remind>${remindSupported ? `<div class="set-row"><span>${icon("bell")}<b>Reminders</b></span><small>Checking…</small></div>` : `
    <div class="set-row off"><span>${icon("bell")}<b>Reminders</b></span><small>In the phone app</small></div>`}</section>

  <div class="sec-head"><h2>Bank alerts</h2></div>
  <section class="card settings-list rise" style="--i:3" data-bank>${bankSupported ? `<div class="set-row"><span>${icon("bell")}<b>Bank alerts</b></span><small>Checking…</small></div>` : `
    <div class="set-row off"><span>${icon("bell")}<b>Bank alerts</b></span><small>In the phone app</small></div>`}</section>

  <div class="sec-head"><h2>Google Drive backup</h2></div>
  <section class="card settings-list drive-card rise" style="--i:3" data-drive>${driveAvailable ? `<div class="set-row"><span>${icon("cloud")}<b>Checking…</b></span></div>` : `
    <div class="set-row off"><span>${icon("cloud")}<b>Google Drive backup</b></span><small>In the phone app</small></div>`}</section>

  <section class="card settings-list rise" style="--i:3">
    <button class="set-row" data-act="go" data-to="settings/import"><span>${icon("upload")}<b>Import bank CSV</b></span><small>${icon("right")}</small></button>
    <button class="set-row" data-act="backup"><span>${icon("download")}<b>Back up everything</b></span><small>${nTx} items</small></button>
    <label class="set-row"><span>${icon("file")}<b>Restore a backup</b></span><small>${icon("right")}</small><input type="file" accept="application/json,.json,*/*" data-restore hidden></label>
  </section>

  <section class="card settings-list rise" style="--i:4">
    <button class="set-row" data-act="demo"><span>${icon("spark")}<b>Add demo data</b></span></button>
    <button class="set-row danger" data-act="wipe"><span>${icon("trash")}<b>Erase everything</b></span></button>
  </section>

  <section class="card settings-list rise" style="--i:5">
    <a class="set-row" href="${TERMS_URL}" target="_blank" rel="noopener"><span>${icon("file")}<b>Terms of use</b></span><small>${icon("right")}</small></a>
    <a class="set-row" href="${PRIVACY_URL}" target="_blank" rel="noopener"><span>${icon("check")}<b>Privacy policy</b></span><small>${icon("right")}</small></a>
  </section>
  <p class="fine center">Tally ${esc(__APP_VERSION__)} · your data stays on this phone${driveAvailable ? " (and your own Drive, if you turn on backups)" : ""}<br>
    Free for personal use · provided as is, use at your own risk</p>`;
  if (driveAvailable) driveCard(view.querySelector("[data-drive]"), ctx);
  if (remindSupported) remindCard(view.querySelector("[data-remind]"));
  if (bankSupported) bankCard(view.querySelector("[data-bank]"));
  if (lockSupported) lockCard(view.querySelector("[data-lock]"), await getSetting("widgetAmounts", true));

  actions(view, {
    back: () => history.back(),
    go: (el) => ctx.go(el.dataset.to),
    balance: async (el) => (await import("./balance.js")).editStartingBalance(ctx, el),
    intro: () => ctx.replayIntro(),
    theme: async (el) => {
      await setSetting("theme", el.dataset.k);
      await ctx.applySettings({ theme: el.dataset.k });
      view.querySelectorAll(".theme-card").forEach((c) => c.classList.toggle("on", c === el));
      sparksAt(el, getComputedStyle(el).getPropertyValue("--a"), 14);
    },
    introPref: async (el) => {
      await setSetting("intro", el.dataset.m);
      await ctx.applySettings({ intro: el.dataset.m });
      view.querySelector(".seg-intro").dataset.on = el.dataset.m;
    },
    motion: async (el) => {
      await setSetting("motion", el.dataset.m);
      await ctx.applySettings({ motion: el.dataset.m });
      view.querySelector(".seg-motion:not(.seg-intro)").dataset.on = el.dataset.m;
    },
    backup: async (el) => {
      const data = JSON.stringify(await exportAll());
      await saveFile(`tally-backup-${today()}.json`, data, "application/json");
      buzz.ok(); sparksAt(el, "var(--good)");
    },
    demo: async (el) => {
      const ok = await confirmSheet({ title: "Add demo data?", body: "Adds six months of made-up transactions so you can see the charts. You can erase it all later.", yes: "Add it", from: el });
      if (!ok) return;
      await loadDemo();
      await ctx.refresh({ refs: true });
      confetti();
      ctx.go("home");
    },
    wipe: async (el) => {
      const ok = await confirmSheet({ title: "Erase everything?", body: "Every transaction, budget, account and setting on this phone. This can't be undone, so back up first if you might want it.", yes: "Erase", danger: true, from: el });
      if (!ok) return;
      await wipeAll();
      await ensureSeeded();
      await ctx.refresh({ refs: true, settings: true });
      toast("All clear. Fresh start.");
      ctx.go("home");
    },
  });
  view.addEventListener("change", async (e) => {
    const k = e.target.dataset.set;
    if (k === "haptics") { await setSetting("haptics", e.target.checked); ctx.applySettings({ haptics: e.target.checked }); buzz.tap(); }
    if (k === "currency") { await setSetting("currency", e.target.value); await ctx.applySettings({ currency: e.target.value }); ctx.refresh(); }
    if (e.target.matches("[data-restore]")) {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        const ok = await confirmSheet({ title: "Restore this backup?", body: `It replaces everything on this phone with ${data.txns?.length ?? 0} transactions from ${data.exportedAt ? new Date(data.exportedAt).toLocaleDateString() : "the file"}.`, yes: "Restore", danger: true });
        if (!ok) return;
        await importAll(data);
        snapshotNow();
        await ctx.refresh({ refs: true, settings: true });
        toast("Backup restored"); confetti();
        ctx.go("home");
      } catch (err) { toast(err.message || "That file couldn't be read", { tone: "bad" }); }
      e.target.value = "";
    }
  });
}

/** Save a file: on the phone, through the share sheet (Drive, Files, email...); in a browser, as a download. */
export async function saveFile(name, text, mime) {
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
    const { Share } = await import("@capacitor/share");
    const res = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    expectAway();   // the share sheet takes Tally to the background: don't lock on the way back
    await Share.share({ title: name, files: [res.uri], dialogTitle: "Save your Tally backup" }).catch(() => {});
  } else {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
}

// ---- sub pages --------------------------------------------------------------------------------------------------
function subHeader(title) {
  return `<header class="top"><button class="icon-btn" data-act="back" aria-label="Back">${icon("left")}</button>
    <div class="top-titles center"><h1 class="title-glow">${esc(title)}</h1></div><button class="icon-btn" data-act="new" aria-label="Add">${icon("plus")}</button></header>`;
}

async function renderCategories(view, ctx) {
  const cats = await db.categories.orderBy("order").toArray();
  const counts = {};
  await db.txns.each((t) => { counts[t.categoryId] = (counts[t.categoryId] || 0) + 1; });
  const repeats = {};
  (await db.recurring.toArray()).filter((r) => r.fromCategory && r.active).forEach((r) => (repeats[r.categoryId] = r));
  const block = (kind, title) => `<div class="sec-head"><h2>${title}</h2></div><div class="card list-card">
    ${cats.filter((c) => c.kind === kind).map((c, i) => `<button class="up-row rise" style="--i:${i}" data-act="edit" data-id="${c.id}">
      <span class="row-ic" style="--c:${c.color}">${esc(c.emoji)}</span><span class="row-main"><b>${esc(c.name)}</b><small>${counts[c.id] || 0} transactions${c.budget ? " · " + money(c.budget, { whole: true }) + "/mo" : ""}${repeats[c.id] ? " · repeats every " + esc(repeats[c.id].every) : ""}</small></span>${icon("right", "dim")}</button>`).join("")}</div>`;
  view.innerHTML = subHeader("Categories") + block("expense", "Expense") + block("income", "Income");
  actions(view, {
    back: () => history.back(),
    new: (el) => editCategory(ctx, null, el),
    edit: (el) => editCategory(ctx, cats.find((c) => c.id === +el.dataset.id), el),
  });
}

async function renderAccounts(view, ctx) {
  const { balances } = await import("../db.js");
  const { accounts, total } = await balances();
  view.innerHTML = subHeader("Accounts") + `
    <section class="card hero tilt rim rise" style="--i:0"><div class="hero-glow"></div><small class="eyebrow">Across everything</small><div class="hero-num">${money(total)}</div></section>
    <div class="card list-card">${accounts.map((a, i) => `<button class="up-row rise" style="--i:${i + 1}" data-act="edit" data-id="${a.id}">
      <span class="row-ic" style="--c:${a.color}">${esc(a.emoji)}</span><span class="row-main"><b>${esc(a.name)}</b><small>${a.archived ? "Hidden" : esc(a.type || "bank")}</small></span>
      <span class="row-amt ${a.balance >= 0 ? "" : "neg"}">${money(a.balance)}</span></button>`).join("")}</div>
    <p class="fine">The opening balance is what the account held before your first transaction in Tally.</p>`;
  actions(view, {
    back: () => history.back(),
    new: (el) => editAccount(ctx, null, el),
    edit: (el) => editAccount(ctx, accounts.find((a) => a.id === +el.dataset.id), el),
  });
}

function editAccount(ctx, a, from) {
  const st = { name: a?.name || "", emoji: a?.emoji || "🏦", color: a?.color || "#22c55e", type: a?.type || "bank" };
  const s = sheet(`
    <div class="pick-head"><span class="pick-preview row-ic lg" style="--c:${st.color}">${esc(st.emoji)}</span>
      <input class="input grow no-jelly" name="name" placeholder="Account name" value="${esc(st.name)}" maxlength="30"></div>
    <label class="field">${esc(currencySymbol())}<input class="no-jelly" name="opening" inputmode="decimal" placeholder="Opening balance" value="${a ? ((a.opening || 0) / 100).toFixed(2) : ""}"></label>
    <div class="chips-scroll types">${["bank", "savings", "credit", "cash", "investment"].map((t) => `<button type="button" class="chip ${t === st.type ? "on" : ""}" data-type="${t}">${t}</button>`).join("")}</div>
    ${swatches(st.color)}${emojiPicker(st.emoji)}
    <div class="entry-actions">${a ? `<button class="btn btn-quiet" data-hide>${a.archived ? "Show" : "Hide"}</button>` : ""}<button class="btn btn-primary btn-big grow" data-save>${a ? "Save" : "Add account"}</button></div>`,
    { from, title: a ? "Edit account" : "New account", tall: true });
  wirePickers(s.el, st);
  s.el.querySelector(".types").addEventListener("click", (e) => { const b = e.target.closest("[data-type]"); if (b) { st.type = b.dataset.type; s.el.querySelectorAll("[data-type]").forEach((x) => x.classList.toggle("on", x === b)); } });
  s.el.querySelector("[data-save]").addEventListener("click", async () => {
    st.name = s.el.querySelector("[name=name]").value.trim();
    if (!st.name) { s.el.querySelector("[name=name]").focus(); return; }
    const opening = Math.round(parseFloat(s.el.querySelector("[name=opening]").value.replace(/[^\d.\-]/g, "") || "0") * 100) || 0;
    if (a) await db.accounts.update(a.id, { ...st, opening });
    else await db.accounts.add({ ...st, opening, archived: 0, createdAt: Date.now() });
    buzz.ok(); await s.close(); await ctx.refresh({ refs: true });
  });
  s.el.querySelector("[data-hide]")?.addEventListener("click", async () => {
    await db.accounts.update(a.id, { archived: a.archived ? 0 : 1 }); await s.close(); await ctx.refresh({ refs: true });
  });
}

async function renderRecurring(view, ctx) {
  const list = await db.recurring.orderBy("next").toArray();
  const { refs } = ctx;
  const monthly = list.filter((r) => r.active).reduce((s, r) => s + (r.amount || 0) * ({ week: 52 / 12, fortnight: 26 / 12, month: 1, year: 1 / 12 }[r.every] || 1), 0);
  view.innerHTML = subHeader("Repeating") + `
    <section class="card hero tilt rim rise" style="--i:0"><div class="hero-glow"></div><small class="eyebrow">Each month, on average</small>
      <div class="hero-num ${monthly < 0 ? "" : "pos"}">${money(Math.round(monthly), { sign: true })}</div>
      <div class="hero-sub"><span>Added for you automatically when they come due</span></div></section>
    <div class="card list-card">${list.length ? list.map((r, i) => { const c = r.saved ? SAVE_LOOK : refs.cat[r.categoryId]; return `<button class="up-row rise ${r.active ? "" : "off"}" style="--i:${i + 1}" data-act="edit" data-id="${r.id}">
      <span class="row-ic" style="--c:${c?.color || "#64748b"}">${esc(c?.emoji || "↻")}</span>
      <span class="row-main"><b>${esc(r.payee)}</b><small>Every ${esc(r.every)} · next ${esc(shortDate(r.next))}${r.active ? "" : " · paused"}</small></span>
      ${r.saved ? `<span class="row-amt save">${r.saved < 0 ? "−" : ""}${money(Math.abs(r.saved))}</span>` : `<span class="row-amt ${r.amount > 0 ? "pos" : ""}">${r.amount ? money(r.amount, { sign: true }) : `<small class="text-ink-3">amount from next one</small>`}</span>`}</button>`; }).join("") : `<p class="empty-line">Rent, subscriptions, pay day: add them once and Tally fills them in.</p>`}</div>`;
  actions(view, {
    back: () => history.back(),
    new: (el) => editRecurring(ctx, null, el),
    edit: (el) => editRecurring(ctx, list.find((r) => r.id === +el.dataset.id), el),
  });
}

export function editRecurring(ctx, r, from) {
  const { refs } = ctx;
  const st = { payee: r?.payee || "", kind: r?.saved ? "save" : r && r.amount > 0 ? "income" : "expense", amount: r ? Math.abs(r.amount || r.saved || 0) / 100 : "", categoryId: r?.categoryId || null,
    accountId: r?.accountId || refs.accounts[0]?.id, every: r?.every || "month", next: r?.next || today(), active: r ? r.active : 1 };
  const catChips = () => st.kind === "save" ? "" : refs.categories.filter((c) => c.kind === st.kind).map((c) => `<button type="button" class="chip ${c.id === st.categoryId ? "on" : ""}" data-cat="${c.id}">${esc(c.emoji)} ${esc(c.name)}</button>`).join("");
  const s = sheet(`
    <div class="seg seg-sm seg-k seg-3" data-on="${st.kind}"><i class="seg-blob"></i><button data-k="expense">Bill</button><button data-k="income">Income</button><button data-k="save">Save</button></div>
    <label class="field">${icon("tag")}<input class="no-jelly" name="payee" placeholder="Name, e.g. Netflix" value="${esc(st.payee)}" maxlength="60"></label>
    <label class="field">${esc(currencySymbol())}<input class="no-jelly" name="amount" inputmode="decimal" placeholder="Amount" value="${st.amount}"></label>
    <div class="chips-scroll every">${["week", "fortnight", "month", "year"].map((e) => `<button type="button" class="chip ${e === st.every ? "on" : ""}" data-every="${e}">Every ${e}</button>`).join("")}</div>
    <label class="field">${icon("cal")}<span class="grow">Next one</span><input class="no-jelly" type="date" name="next" value="${st.next}"></label>
    <div class="chips-scroll rcats">${catChips()}</div>
    <div class="entry-actions">${r ? `<button class="btn btn-danger-quiet" data-del>${icon("trash")}</button><button class="btn btn-quiet" data-pause>${r.active ? "Pause" : "Resume"}</button>` : ""}
      <button class="btn btn-primary btn-big grow" data-save>${r ? "Save" : "Add"}</button></div>`,
    { from, title: r ? "Edit repeating" : "New repeating", tall: true });
  const el = s.el;
  el.addEventListener("click", async (e) => {
    const k = e.target.closest("[data-k]"), ev = e.target.closest("[data-every]"), c = e.target.closest("[data-cat]");
    if (k) { st.kind = k.dataset.k; el.querySelector(".seg-k").dataset.on = st.kind; st.categoryId = null; el.querySelector(".rcats").innerHTML = catChips(); }
    if (ev) { st.every = ev.dataset.every; el.querySelectorAll("[data-every]").forEach((x) => x.classList.toggle("on", x === ev)); }
    if (c) { st.categoryId = +c.dataset.cat; el.querySelectorAll("[data-cat]").forEach((x) => x.classList.toggle("on", x === c)); }
    if (e.target.closest("[data-save]")) {
      const payee = el.querySelector("[name=payee]").value.trim();
      const amt = Math.round(parseFloat(el.querySelector("[name=amount]").value.replace(/[^\d.]/g, "")) * 100);
      const next = el.querySelector("[name=next]").value || today();
      const name = payee || (st.kind === "save" ? SAVE_LOOK.name : "");
      if (!name || !amt) { toast("Give it a name and an amount"); return; }
      // a repeating save puts money aside on each date without touching the balance
      const row = st.kind === "save"
        ? { payee: name, kind: "save", amount: 0, saved: amt, categoryId: null, accountId: st.accountId, every: st.every, next, active: st.active }
        : { payee: name, kind: null, saved: 0, amount: st.kind === "income" ? amt : -amt, categoryId: st.categoryId, accountId: st.accountId, every: st.every, next, active: st.active };
      if (r) await db.recurring.update(r.id, row); else await db.recurring.add(row);
      const { postDueRecurring } = await import("../db.js");
      const n = await postDueRecurring();
      buzz.ok(); await s.close(); await ctx.refresh({ refs: true });
      if (n) toast(`Added ${n} that ${n === 1 ? "was" : "were"} already due`);
    }
    if (e.target.closest("[data-pause]")) { await db.recurring.update(r.id, { active: r.active ? 0 : 1 }); await s.close(); ctx.refresh({ refs: true }); }
    if (e.target.closest("[data-del]")) {
      const ok = await confirmSheet({ title: `Stop ${r.payee}?`, body: "Past transactions stay. Nothing new will be added.", yes: "Delete", danger: true, from: e.target.closest("button") });
      if (ok) { await db.recurring.delete(r.id); await s.close(); ctx.refresh({ refs: true }); }
    }
  });
}

// ---- Google Drive backup ----------------------------------------------------------------------------------------
// Signed out: one row to sign in. Signed in: the account, a daily switch, the time it runs, when it last ran, and
// Back up now / Restore / Sign out. The backups go to a "Tally backups" folder you can see in your Drive.
const hhmm = (h, m) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
function when(ms) {
  if (!ms) return "Never";
  const d = new Date(ms), t = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 864e5);
  return days === 0 ? `Today ${t}` : days === 1 ? `Yesterday ${t}` : days === -1 ? `Tomorrow ${t}` : `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} ${t}`;
}

// Reminders: payments due tomorrow, and a heads-up when the balance is heading below a line. Each switch asks Android
// to allow notifications as it turns on. The time is when they arrive (the day before, for payments).
async function remindCard(el) {
  let p = await remindPref();
  const paint = () => {
    el.innerHTML = `<label class="set-row"><span>${icon("bell")}<span class="stack"><b>Payments due tomorrow</b><small>The day before a repeating payment, income or save</small></span></span>
        <span class="switch"><input type="checkbox" data-remind-k="bills" ${p.bills ? "checked" : ""}><i></i></span></label>
      <label class="set-row"><span>${icon("trend")}<span class="stack"><b>Money's getting tight</b><small>When your balance is heading below ${esc(money(p.line, { whole: true }))} in the next 30 days</small></span></span>
        <span class="switch"><input type="checkbox" data-remind-k="low" ${p.low ? "checked" : ""}><i></i></span></label>
      ${p.low ? `<button class="set-row" data-remind-act="line"><span>${icon("target")}<b>Warn me below</b></span><small>${esc(money(p.line, { whole: true }))} ${icon("right")}</small></button>` : ""}
      ${p.bills || p.low ? `<button class="set-row" data-remind-act="time"><span>${icon("cal")}<b>Remind me at</b></span><small>${hhmm(p.hour, p.minute)} ${icon("right")}</small></button>` : ""}`;
  };
  paint();
  el.addEventListener("change", async (e) => {
    const box = e.target.closest("[data-remind-k]");
    if (!box) return;
    if (box.checked && !(await allowNotifications())) {
      box.checked = false;
      toast("Tally isn't allowed to send notifications. Allow them in your phone's settings for Tally", { tone: "bad" });
      return;
    }
    p = await setRemindPref({ [box.dataset.remindK]: box.checked });
    buzz.tap(); paint();
    if (box.checked) toast(box.dataset.remindK === "bills" ? `You'll hear about payments the day before, at ${hhmm(p.hour, p.minute)}` : "You'll get a heads-up if money's getting tight");
  });
  el.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-remind-act]");
    if (!b) return;
    if (b.dataset.remindAct === "time") {
      const t = await pickTime(p.hour, p.minute, b, { title: "Remind me at", note: "Reminders arrive at this time: the day before, for payments.", verb: "Remind me at" });
      if (t) { p = await setRemindPref(t); buzz.ok(); paint(); }
    } else {
      const c = await amountSheet({ value: p.line, title: "Warn me below", from: b });
      if (c != null) { p = await setRemindPref({ line: c }); buzz.ok(); paint(); }
    }
  });
}

// Bank alerts: off until set up. Set up, it shows whether Android's Notification access is on for Tally, which apps
// it listens to, and the "Add to Tally?" nudge; Turn off forgets the apps and any alerts kept.
async function bankCard(el) {
  let st = await bankStatus();
  let names = {};
  const paint = () => {
    if (!st.apps.length) {
      el.innerHTML = `<button class="set-row" data-bank-act="setup"><span>${icon("bell")}<span class="stack"><b>Add from your bank's alerts</b><small>Off. Tally offers to add what your bank's app tells you, for you to check</small></span></span><small>Set up ${icon("right")}</small></button>`;
      return;
    }
    const list = st.apps.map((a) => names[a] || a.split(".").slice(-2)[0]).join(", ");
    el.innerHTML = `<button class="set-row" data-bank-act="access"><span>${icon("check")}<span class="stack"><b>Notification access</b><small>${st.access ? "On: Tally gets your bank's alerts" : "Off: tap to switch Tally on in Android's settings"}</small></span></span><small class="${st.access ? "pos" : "neg"}">${st.access ? "On" : "Off"} ${icon("right")}</small></button>
      <button class="set-row" data-bank-act="apps"><span>${icon("phone")}<span class="stack"><b>Listening to</b><small>${esc(list)}</small></span></span><small>${icon("right")}</small></button>
      <label class="set-row"><span>${icon("bell")}<span class="stack"><b>Nudge me</b><small>An "Add to Tally?" notification for each alert</small></span></span>
        <span class="switch"><input type="checkbox" data-bank-nudge ${st.nudge ? "checked" : ""}><i></i></span></label>
      <button class="set-row danger" data-bank-act="off"><span>${icon("x")}<b>Turn off bank alerts</b></span></button>`;
  };
  const refresh = async () => {
    st = await bankStatus();
    if (st.apps.length && st.apps.some((a) => !names[a])) names = Object.fromEntries((await bankApps()).map((a) => [a.id, a.name]));
    paint();
  };
  await refresh();
  document.addEventListener("visibilitychange", () => { if (!document.hidden && el.isConnected) refresh(); });   // back from Android's settings
  el.addEventListener("change", async (e) => {
    if (!e.target.matches("[data-bank-nudge]")) return;
    if (e.target.checked && !(await allowNotifications())) { e.target.checked = false; toast("Allow notifications for Tally in your phone's settings first", { tone: "bad" }); return; }
    await setBankNudge(e.target.checked); buzz.tap();
  });
  el.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-bank-act]");
    if (!b) return;
    const act = b.dataset.bankAct;
    if (act === "setup") { if (await bankSetup(b)) await refresh(); }
    if (act === "access") openNotificationAccess();
    if (act === "apps") { const apps = await pickBankApps(st.apps, b); if (apps?.length) { await setBankApps(apps); buzz.ok(); await refresh(); } }
    if (act === "off") {
      const ok = await confirmSheet({ title: "Turn off bank alerts?", body: "Tally stops looking at your bank's notifications and forgets any it kept. To take away its access completely, switch Tally off under Notification access too.", yes: "Turn off", danger: true, from: b });
      if (!ok) return;
      await setBankApps([]); buzz.tap(); await refresh();
      if (st.access) openNotificationAccess();
    }
  });
}

/** Pick the apps to listen to (your bank's): banks and payment apps first. Resolves the list, or null if closed. */
async function pickBankApps(current, from) {
  const all = await bankApps();
  const chosen = new Set(current);
  const sug = all.filter(looksLikeBank), rest = all.filter((a) => !looksLikeBank(a));
  const row = (a) => `<button type="button" class="chip ${chosen.has(a.id) ? "on" : ""}" data-app="${esc(a.id)}">${esc(a.name)}</button>`;
  const s = sheet(`
    <p class="fine" style="margin:0 0 10px">Tally only looks at notifications from the apps you pick here. It ignores every other app.</p>
    <label class="field">${icon("search")}<input class="no-jelly" type="search" data-app-q placeholder="Search your apps" autocomplete="off"></label>
    ${sug.length ? `<small class="eyebrow goal-eyebrow">Suggested</small><div class="save-chips" data-app-list>${sug.map(row).join("")}</div>` : ""}
    <small class="eyebrow goal-eyebrow">All apps</small><div class="save-chips" data-app-list>${rest.map(row).join("")}</div>
    <div class="entry-actions"><button class="btn btn-primary btn-big grow" data-done>Done</button></div>`, { from, title: "Your bank's app", tall: true });
  s.el.addEventListener("click", (e) => {
    const c = e.target.closest("[data-app]");
    if (c) { chosen.has(c.dataset.app) ? chosen.delete(c.dataset.app) : chosen.add(c.dataset.app); c.classList.toggle("on"); buzz.soft(); pop(c); }
    if (e.target.closest("[data-done]")) s.close([...chosen]);
  });
  s.el.querySelector("[data-app-q]").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    s.el.querySelectorAll("[data-app]").forEach((c) => { c.hidden = !!q && !c.textContent.toLowerCase().includes(q); });
  });
  return s.done.then((r) => (Array.isArray(r) ? r : null));
}

/** First-time set-up: what it does and doesn't do, pick the apps, then Android's Notification access. */
async function bankSetup(from) {
  const s = sheet(`
    <ul class="bank-safe">
      <li>${icon("check")}<span><b>It only reads notifications.</b> It never talks to your bank or its app, never sees a password, and can't move money.</span></li>
      <li>${icon("check")}<span><b>Only the apps you pick.</b> Everything else is ignored and never kept.</span></li>
      <li>${icon("check")}<span><b>Nothing leaves your phone.</b> The alerts stay in Tally, the last 50 at most, until you add or dismiss them.</span></li>
      <li>${icon("check")}<span><b>You add each one yourself.</b> Tally fills in the amount and the place; nothing is added until you tap Add.</span></li>
    </ul>
    <h3 class="bank-step">1. Pick your bank's app</h3>
    <button class="set-row goal-field" data-step="apps"><span>${icon("phone")}<b data-apps-label>Choose apps</b></span><small>${icon("right")}</small></button>
    <h3 class="bank-step">2. Let Tally see their notifications</h3>
    <button class="set-row goal-field" data-step="access"><span>${icon("bell")}<b>Open Notification access</b></span><small>${icon("right")}</small></button>
    <p class="fine">Android warns that this lets an app read all notifications: Tally ignores every app you didn't pick. If it says the setting is <b>restricted</b>, open Tally's App info, tap <b>⋮</b> at the top right, choose <b>Allow restricted settings</b>, and try again.</p>
    <button class="set-row goal-field" data-step="info"><span>${icon("gear")}<b>Open Tally's App info</b></span><small>${icon("right")}</small></button>
    <div class="entry-actions"><button class="btn btn-primary btn-big grow" data-done>Done</button></div>`, { from, title: "Add from your bank's alerts", tall: true });
  let apps = [];
  s.el.addEventListener("click", async (e) => {
    const step = e.target.closest("[data-step]")?.dataset.step;
    if (step === "apps") {
      const r = await pickBankApps(apps, e.target.closest("[data-step]"));
      if (r) { apps = r; const all = await bankApps(); s.el.querySelector("[data-apps-label]").textContent = apps.length ? all.filter((a) => apps.includes(a.id)).map((a) => a.name).join(", ") : "Choose apps"; }
    }
    if (step === "access") { if (!apps.length) { toast("Pick your bank's app first"); return; } await setBankApps(apps); openNotificationAccess(); }
    if (step === "info") openAppInfo();
    if (e.target.closest("[data-done]")) {
      if (!apps.length) { s.close(false); return; }
      await setBankApps(apps);
      allowNotifications();   // for the "Add to Tally?" nudges
      const st = await bankStatus();
      toast(st.access ? "Bank alerts are on. They'll show on Home" : "Now switch Tally on under Notification access", { tone: st.access ? "" : "bad" });
      s.close(true);
    }
  });
  return s.done;
}

// Fingerprint lock: a switch (it asks for your fingerprint before it turns on), and how soon it locks again once
// Tally is in the background. Off, with the reason, when the phone has no fingerprint or screen lock set up.
const LOCK_AFTER = [[0, "Now"], [60, "1 min"], [300, "5 min"]];
async function lockCard(el, widgetAmounts) {
  const st = await lockStatus().catch(() => ({ available: false, reason: "Not available" }));
  const paint = () => {
    const p = lockPref();
    if (!st.available && !p.on) {
      el.innerHTML = `<div class="set-row off"><span>${icon("finger")}<span class="stack"><b>Fingerprint lock</b><small>${esc(st.reason || "Not available on this phone")}</small></span></span></div>${widgetRow()}`;
      return;
    }
    el.innerHTML = `<label class="set-row"><span>${icon("finger")}<span class="stack"><b>Fingerprint lock</b><small>${st.fingerprint ? "Your fingerprint opens Tally" : "Your screen lock opens Tally"}, or your phone's PIN</small></span></span>
        <span class="switch"><input type="checkbox" data-lock-toggle ${p.on ? "checked" : ""}><i></i></span></label>
      ${p.on ? `<div class="set-row"><span>${icon("repeat")}<b>Relock</b></span>
        <div class="seg seg-sm seg-lock" data-on="${p.after}"><i class="seg-blob"></i>${LOCK_AFTER.map(([v, l]) => `<button type="button" data-after="${v}">${l}</button>`).join("")}</div></div>` : ""}
      ${widgetRow()}`;
  };
  // the home-screen widget: it can show "Locked" instead of your balance
  function widgetRow() {
    return `<label class="set-row"><span>${icon("home")}<span class="stack"><b>Amounts on the widget</b><small>${widgetAmounts ? "Your widget and reminders show amounts" : "The widget says \"Locked\", and reminders leave amounts out"}</small></span></span>
      <span class="switch"><input type="checkbox" data-widget-amounts ${widgetAmounts ? "checked" : ""}><i></i></span></label>`;
  }
  paint();
  el.addEventListener("change", async (e) => {
    if (e.target.matches("[data-widget-amounts]")) {
      widgetAmounts = e.target.checked;
      await setSetting("widgetAmounts", widgetAmounts);   // the widget picks it up (widget.js watches settings)
      buzz.tap(); paint();
      return;
    }
    const box = e.target.closest("[data-lock-toggle]");
    if (!box) return;
    if (box.checked) {
      // make sure it works (and that it's you) before it can lock you out
      const r = await verify("Confirm it's you to turn on the lock");
      if (!r.ok) { box.checked = false; if (r.code !== "cancel") toast(r.message || "That didn't work"); return; }
      await setLockPref({ on: true });
      buzz.ok(); toast("Tally will ask for your fingerprint");
    } else {
      await setLockPref({ on: false });
      buzz.tap();
    }
    paint();
  });
  el.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-after]");
    if (!b) return;
    await setLockPref({ after: +b.dataset.after });
    const seg = el.querySelector(".seg-lock");
    seg.dataset.on = b.dataset.after; buzz.soft(); wobble(seg.querySelector(".seg-blob"), 0.8, 600);
  });
}

async function driveCard(el, ctx) {
  let st;
  try { st = await driveStatus(); } catch { st = { available: false }; }
  const paint = () => {
    if (!el.isConnected) return;
    if (!st.email) {
      el.innerHTML = `<button class="set-row" data-drive-act="signin"><span>${icon("cloud")}<b>Sign in with Google</b></span><small>Daily backup to your Drive ${icon("right")}</small></button>`;
      return;
    }
    const failed = st.lastError && st.lastErrorAt > st.lastBackupAt;
    el.innerHTML = `
      <div class="set-row"><span>${icon("cloud")}<b class="drive-email">${esc(st.email)}</b></span><small>"Tally backups" folder</small></div>
      <label class="set-row"><span>${icon("repeat")}<b>Back up every day</b></span>
        <span class="switch"><input type="checkbox" data-drive-toggle ${st.enabled ? "checked" : ""}><i></i></span></label>
      <button class="set-row ${st.enabled ? "" : "off"}" data-drive-act="time"><span>${icon("cal")}<b>At</b></span><small>${hhmm(st.hour, st.minute)}${st.enabled && st.nextRunAt ? ` · next ${esc(when(st.nextRunAt).toLowerCase())}` : ""} ${icon("right")}</small></button>
      ${st.enabled && st.batteryOk === false ? `<button class="set-row drive-warn" data-drive-act="battery"><span>${icon("bolt")}<span class="stack"><b>Let it run while Tally is closed</b><small>Your phone's battery saver is holding the daily backup back. Tap and choose Allow.</small></span></span><small>${icon("right")}</small></button>` : ""}
      <div class="set-row"><span>${icon("check")}<b>Last backup</b></span><small class="${failed ? "neg" : ""}">${failed ? esc(st.lastError) : esc(when(st.lastBackupAt))}</small></div>
      <button class="set-row" data-drive-act="now"><span>${icon("upload")}<b>Back up now</b></span><small>${icon("right")}</small></button>
      <button class="set-row" data-drive-act="restore"><span>${icon("download")}<b>Restore from Drive</b></span><small>${icon("right")}</small></button>
      <button class="set-row danger" data-drive-act="signout"><span>${icon("x")}<b>Sign out of Google</b></span></button>`;
  };
  paint();
  const busy = (b, on) => { if (b) { b.disabled = on; b.classList.toggle("busy", on); } };
  el.addEventListener("change", async (e) => {
    if (!e.target.matches("[data-drive-toggle]")) return;
    st = await driveSchedule({ enabled: e.target.checked });
    buzz.tap(); paint();
    if (st.enabled) toast(`Backs up every day at ${hhmm(st.hour, st.minute)}`);
  });
  el.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-drive-act]");
    if (!b) return;
    const act = b.dataset.driveAct;
    if (act === "battery") {
      // Android's own "allow in the background" prompt (there's no other way to ask); check again when we're back
      await driveAllowBackground().catch(() => {});
      // the prompt is a small dialog, so the page may never count as hidden: check on return, and a little later too
      let told = false;
      const recheck = async () => {
        if (document.visibilityState !== "visible") return;
        try { st = await driveStatus(); } catch { return; }
        paint();
        if (st.batteryOk && !told) { told = true; document.removeEventListener("visibilitychange", recheck); toast("Daily backups can run in the background now"); }
      };
      document.addEventListener("visibilitychange", recheck);
      for (const ms of [3000, 8000, 20000]) setTimeout(recheck, ms);
      return;
    }
    try {
      if (act === "signin") {
        busy(b, true);
        st = await driveSignIn();
        paint(); buzz.ok();
        toast("Signed in. Backing up now…");
        st = await driveBackupNow(); paint();
        toast(`Backed up to Drive. Daily at ${hhmm(st.hour, st.minute)}`); confetti();
      } else if (act === "time") {
        const t = await pickTime(st.hour, st.minute, b);
        if (!t) return;
        st = await driveSchedule({ ...t, enabled: true });
        paint(); buzz.ok();
        toast(`Backs up every day at ${hhmm(st.hour, st.minute)}`);
      } else if (act === "now") {
        busy(b, true); b.querySelector("b").textContent = "Backing up…";
        st = await driveBackupNow(); paint(); buzz.ok(); sparksAt(el.querySelector("[data-drive-act=now]") || el, "var(--good)");
        toast("Backed up to Drive");
      } else if (act === "restore") {
        busy(b, true);
        const { files = [] } = await driveList();
        busy(b, false);
        if (!files.length) { toast("No backups in Drive yet"); return; }
        const kb = (n) => (n ? `${Math.max(1, Math.round(+n / 1024))} KB` : "");
        const id = await pickSheet({ title: "Restore which backup?", from: b,
          options: files.map((f) => ({ value: f.id, label: `${when(Date.parse(f.createdTime))}${f.size ? " · " + kb(f.size) : ""}` })) });
        if (!id) return;
        const { json } = await driveDownload(id);
        const data = JSON.parse(json);
        const ok = await confirmSheet({ title: "Restore this backup?", body: `It replaces everything on this phone with ${data.txns?.length ?? 0} transactions from ${data.exportedAt ? new Date(data.exportedAt).toLocaleString() : "Drive"}.`, yes: "Restore", danger: true, from: b });
        if (!ok) return;
        await importAll(data);
        await snapshotNow();
        await ctx.refresh({ refs: true, settings: true });
        toast("Backup restored"); confetti();
        ctx.go("home");
      } else if (act === "signout") {
        const ok = await confirmSheet({ title: "Sign out of Google?", body: "Daily backups stop. The backups already in your Drive stay there.", yes: "Sign out", danger: true, from: b });
        if (!ok) return;
        st = await driveSignOut(); paint();
        toast("Signed out. Backups stopped.");
      }
    } catch (err) {
      busy(b, false);
      if (err?.code !== "cancelled") toast(err?.message || "That didn't work", { tone: "bad" });
      try { st = await driveStatus(); } catch { /* keep the old one */ }
      paint();
    }
  });
}

/** A themed time picker: hour and minute chips that wrap (no clock dial, no sideways scrolling). */
function pickTime(hour, minute, from, { title = "Backup time", note = "Android runs it as close to this time as it can, once it has a connection. Overnight is a good time.", verb = "Back up at" } = {}) {
  const st = { hour, minute: [0, 15, 30, 45].includes(minute) ? minute : 0 };
  const s = sheet(`
    <p class="fine" style="margin:0 0 10px">${note}</p>
    <small class="eyebrow">Hour</small>
    <div class="time-grid hours">${Array.from({ length: 24 }, (_, h) => `<button type="button" class="chip" data-h="${h}">${String(h).padStart(2, "0")}</button>`).join("")}</div>
    <small class="eyebrow">Minute</small>
    <div class="time-grid mins">${[0, 15, 30, 45].map((m) => `<button type="button" class="chip" data-m="${m}">:${String(m).padStart(2, "0")}</button>`).join("")}</div>
    <div class="entry-actions"><button class="btn btn-primary btn-big grow" data-save>${verb} <span data-show></span></button></div>`,
    { from, title });
  const paint = () => {
    s.el.querySelectorAll("[data-h]").forEach((b) => b.classList.toggle("on", +b.dataset.h === st.hour));
    s.el.querySelectorAll("[data-m]").forEach((b) => b.classList.toggle("on", +b.dataset.m === st.minute));
    s.el.querySelector("[data-show]").textContent = hhmm(st.hour, st.minute);
  };
  paint();
  s.el.addEventListener("click", (e) => {
    const h = e.target.closest("[data-h]"), m = e.target.closest("[data-m]");
    if (h) { st.hour = +h.dataset.h; buzz.tap(); pop(h); paint(); }
    if (m) { st.minute = +m.dataset.m; buzz.tap(); pop(m); paint(); }
    if (e.target.closest("[data-save]")) s.close({ ...st });
  });
  return s.done.then((r) => r || null);
}
