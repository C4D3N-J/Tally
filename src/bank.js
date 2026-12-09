// Bank alerts (phone app only, off until you set it up in Settings > Bank alerts). The Android side
// (BankAlertListener) keeps the notifications from the apps you picked, and nothing else; this offers each one as a
// transaction you check and add, or dismiss. Nothing is ever added without you tapping Add.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { db } from "./db.js";
import { parseAlert } from "./bankparse.js";
import { categorise } from "./csv.js";
import { expectAway } from "./lock.js";

const Bank = Capacitor.isNativePlatform() ? registerPlugin("BankAlerts") : null;
export const bankSupported = !!Bank;
export { looksLikeBank } from "./bankparse.js";

/** { access, apps, nudge }: access is Android's Notification access switch for Tally. */
export const bankStatus = () => (Bank ? Bank.status() : Promise.resolve({ access: false, apps: [], nudge: true }));
export const bankApps = async () => (Bank ? (await Bank.apps()).apps.sort((a, b) => a.name.localeCompare(b.name)) : []);
export const setBankApps = (apps) => Bank?.setApps({ apps });
export const setBankNudge = (on) => Bank?.setNudge({ on });
export const openNotificationAccess = () => { expectAway(); return Bank?.openAccess(); };
export const openAppInfo = () => { expectAway(); return Bank?.openAppInfo(); };

/** The alerts waiting, newest first, each with what Tally makes of it: { id, appName, text, at, draft } where draft
 *  is { kind, amount, payee, date, categoryId } for the add window, or null if there's no amount in it. */
export async function pendingAlerts(refs) {
  if (!Bank) return [];
  const { alerts } = await Bank.list().catch(() => ({ alerts: [] }));
  if (!alerts.length) return [];
  const rules = await db.rules.toArray();
  return alerts.map((a) => {
    const d = parseAlert(a);
    const draft = d && { ...d, categoryId: d.payee ? categorise(d.payee, d.kind === "income" ? 1 : -1, rules, refs.categories) : null };
    return { ...a, draft };
  }).reverse();
}

/** Added or dismissed: forget them. */
export const dropAlerts = (ids) => Bank?.remove({ ids });
