// Reminders (phone app only): Android notifications Tally schedules ahead of time, so they arrive while it's closed.
//   - Bills: the day before a repeating payment, income or save is due ("Tomorrow: Medical Aid R2,707"). One
//     notification a day, however many are due; tapping it opens the payment (or Home when there are several).
//   - Low balance: when the balance is heading below a line you choose in the next 30 days, once per dip.
// Both are off until you turn them on in Settings > Reminders (Android asks to allow notifications then). They're
// worked out again whenever your data changes, so a payment that's moved, skipped or changed is reminded right.
// "Amounts on the widget" off (Settings > Privacy) leaves the amounts out, as they show on the lock screen.
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { db, getSetting, setSetting, expectedBetween, cashTimelineData, SAVE_LOOK } from "./db.js";
import { money, today, iso, parseIso, shortDate } from "./fmt.js";
import { expectAway } from "./lock.js";
import { LocalNotifications as L } from "@capacitor/local-notifications";

export const remindSupported = Capacitor.isNativePlatform();

const DEF = { bills: false, low: false, line: 0, hour: 8, minute: 0 };
// "remind" is private: on a lock screen set to hide sensitive content, it shows "Tally" but not the amounts
// (the first version's "reminders" channel was public, and Android won't change that, so it's replaced)
const BILL_ID = 41000, LOW_ID = 42000, CHANNEL = "remind";

export async function remindPref() { return { ...DEF, ...(await getSetting("remind", {})) }; }
/** Change the settings; the reminders are planned again by themselves (the settings table is watched). */
export async function setRemindPref(patch) {
  const p = { ...(await remindPref()), ...patch };
  await setSetting("remind", p);
  return p;
}

/** Ask Android to allow notifications (its own prompt). Resolves true if they're allowed. */
export async function allowNotifications() {
  if (!remindSupported) return false;
  let p = await L.checkPermissions();
  if (p.display !== "granted") { expectAway(); p = await L.requestPermissions(); }   // the prompt pauses Tally: don't lock
  return p.display === "granted";
}

const addDays = (s, n) => { const d = parseIso(s); d.setDate(d.getDate() + n); return iso(d); };
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Work out every reminder again and hand them to Android. */
async function plan() {
  const p = await remindPref();
  const mine = (await L.getPending()).notifications.filter((n) => n.id >= BILL_ID && n.id < LOW_ID + 1000);
  if (mine.length) await L.cancel({ notifications: mine.map((n) => ({ id: n.id })) });
  if (!p.bills && !p.low) return;
  if ((await L.checkPermissions()).display !== "granted") return;
  const amounts = await getSetting("widgetAmounts", true);
  const now = Date.now();
  const at = (date) => { const d = parseIso(date); d.setHours(p.hour, p.minute, 0, 0); return d; };
  const out = [];
  const note = (id, title, body, when, url) => out.push({ id, title, body, channelId: CHANNEL, smallIcon: "ic_stat_tally", iconColor: "#3b6ff0",
    schedule: { at: when, allowWhileIdle: true }, extra: { url } });

  if (p.bills) {
    const cats = Object.fromEntries((await db.categories.toArray()).map((c) => [c.id, c]));
    const name = (x) => (x.saved ? x.payee || SAVE_LOOK.name : (x.fromCategory && cats[x.categoryId]?.name) || x.payee || cats[x.categoryId]?.name || "A payment");
    const amt = (x) => (x.saved ? `${money(x.saved)} to savings` : money(x.amount, { sign: x.amount > 0 }));
    const items = (await expectedBetween(addDays(today(), 1), addDays(today(), 36))).filter((x) => x.amount || x.saved);
    const byDay = new Map();
    for (const x of items) byDay.set(x.date, [...(byDay.get(x.date) || []), x]);
    let k = 0;
    for (const [date, xs] of [...byDay].sort((a, b) => a[0].localeCompare(b[0]))) {
      const when = at(addDays(date, -1));
      if (+when <= now || k >= 30) continue;
      const one = xs.length === 1;
      const title = one ? `Tomorrow: ${name(xs[0])}` : `Tomorrow: ${plural(xs.length, "payment")}`;
      const body = amounts ? xs.map((x) => (one ? amt(x) : `${name(x)} ${amt(x)}`)).join(" · ") : one ? "Due tomorrow" : xs.map(name).join(" · ");
      note(BILL_ID + k++, title, body, when, one ? `app.tally.budget://item/${encodeURIComponent(xs[0].id)}` : "app.tally.budget://home");
    }
  }

  if (p.low) {
    // the lowest end-of-day balance in the next 30 days
    const { months } = await cashTimelineData();
    const end = addDays(today(), 30);
    let low = null;
    for (const d of months.flatMap((m) => m.days)) if (d.date > today() && d.date <= end && (!low || d.end < low.end)) low = d;
    if (low && low.end < p.line) {
      // once per dip: the same low day keeps its time, and isn't told again once that's passed
      const told = await getSetting("remindLow", null);
      let when = told?.date === low.date ? new Date(told.at) : at(today());
      if (told?.date !== low.date && +when <= now + 60e3) when = at(addDays(today(), 1));
      if (+when > now) {
        await setSetting("remindLow", { date: low.date, at: +when });
        note(LOW_ID, "Heads-up: money's getting tight",
          amounts ? `Your balance dips to ${money(low.end)} on ${shortDate(low.date)}` : `Your balance is heading below your line by ${shortDate(low.date)}`,
          when, "app.tally.budget://home");
      }
    }
  }
  if (out.length) await L.schedule({ notifications: out });
}

let timer = 0, running = Promise.resolve();
const again = () => { running = running.then(plan).catch((e) => console.warn("reminders", e)); return running; };
/** Plan the reminders now. */
export const replanReminders = () => (remindSupported ? again() : Promise.resolve());

/** Start: plan now, again whenever the data changes, and open what a tapped reminder points to with `open(url)`. */
export async function watchReminders(open) {
  if (!remindSupported) return;
  await L.createChannel({ id: CHANNEL, name: "Reminders", description: "Payments due tomorrow, and when money's getting tight", importance: 4, visibility: 0 }).catch(() => {});
  L.deleteChannel({ id: "reminders" }).catch(() => {});
  L.addListener("localNotificationActionPerformed", (e) => { const url = e?.notification?.extra?.url; if (url) open(url); });
  const soon = () => { clearTimeout(timer); timer = setTimeout(again, 3000); };
  // the settings table too: the reminder settings themselves, the currency, and "amounts on the widget"
  for (const tb of [db.txns, db.recurring, db.accounts, db.categories, db.kv]) for (const ev of ["creating", "updating", "deleting"]) tb.hook(ev, (_, b) => {
    if (b === "remindLow" || b?.key === "remindLow") return;   // written by plan() itself (b: the key on an update, the row on a create)
    soon();
  });
  App.addListener("resume", soon);   // a new day: tomorrow's reminders
  again();
}
