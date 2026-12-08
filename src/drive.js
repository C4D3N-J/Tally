// Google Drive backups. The work is done on the Android side (android/.../DriveBackup.java): Google sign-in, a daily
// job at the time you pick (it runs even when Tally is closed), and the uploads to a "Tally backups" folder in your
// Drive. Java can't read the WebView's database, so this file hands it a fresh snapshot (the same JSON as
// Settings > Back up everything) a few seconds after anything changes, and whenever the app goes to the background.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { db, exportAll } from "./db.js";
import { expectAway } from "./lock.js";

const native = Capacitor.isNativePlatform();
const Plugin = native ? registerPlugin("DriveBackup") : null;
export const driveAvailable = native;

let timer = null, dirty = false;
async function writeSnapshot() {
  clearTimeout(timer); timer = null;
  if (!Plugin) return;
  dirty = false;
  try { await Plugin.saveSnapshot({ json: JSON.stringify(await exportAll()) }); }
  catch (err) { dirty = true; console.warn("snapshot", err); }
}
function changed() {
  dirty = true;
  clearTimeout(timer);
  timer = setTimeout(writeSnapshot, 4000);
}

/** Start keeping the snapshot fresh. Call once, after the database is open. */
export function watchForBackup() {
  if (!Plugin) return;
  for (const t of db.tables) for (const ev of ["creating", "updating", "deleting"]) t.hook(ev, changed);
  App.addListener("pause", () => { if (dirty || timer) writeSnapshot(); });
  writeSnapshot();   // right away too, so there's always one to upload
}
/** Write it now (after a restore, which clears tables without hooks firing). */
export const snapshotNow = () => writeSnapshot();

const off = { available: false };
const call = (m, args) => (Plugin ? Plugin[m](args || {}) : Promise.resolve(off));
export const driveStatus = () => call("status");
// these can open Google's sign-in / consent screen or the battery prompt: coming back from it doesn't lock Tally
const away = (m, args) => { expectAway(); return call(m, args); };
export const driveSignIn = () => away("signIn");
export const driveSignOut = () => call("signOut");
export const driveSchedule = (o) => call("setSchedule", o);
export const driveBackupNow = async () => { await writeSnapshot(); return away("backupNow"); };
export const driveList = () => away("listBackups");
export const driveDownload = (id) => away("download", { id });
export const driveAllowBackground = () => away("allowBackground");

/**
 * Catch up on a missed daily backup. Android (Samsung especially) can hold the daily job back for a long time while
 * Tally is closed, or drop it. So when the app opens or comes back to the front: put the job back if it's gone, and
 * if the last scheduled time has passed without a backup, back up now, quietly (no Google screens). Resolves with
 * "done", "signin" (Google needs you), "failed", or null (nothing needed).
 */
let lastCatchUp = 0;
export async function driveCatchUp() {
  if (!Plugin || Date.now() - lastCatchUp < 10 * 60e3) return null;
  lastCatchUp = Date.now();
  let st;
  try { st = await Plugin.ensure(); } catch { return null; }
  if (!st.email || !st.enabled || !st.nextRunAt) return null;
  const lastDue = st.nextRunAt - 864e5;   // the scheduled time that most recently passed
  if (st.lastBackupAt >= lastDue || Date.now() < lastDue) return null;
  try { await writeSnapshot(); await Plugin.backupNow({ quiet: true }); return "done"; }
  catch (err) { return err?.code === "signin" ? "signin" : "failed"; }
}
