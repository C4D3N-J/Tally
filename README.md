# Tally

A cool and simple personal budget app, for Android. Everything stays on your phone: no account, no server, no tracking.

Built on the **Aurora** look from the work apps (glass over a drifting aurora, turning rims, jelly presses, panels that
bloom out of their button) and pushed further for a phone: the gyroscope tilts the cards and the sky, presses buzz,
numbers roll, charts draw themselves in, budgets fill like liquid, and good moments throw confetti.

## What it does

- **Home**: what's left to spend this month, with a pace marker, daily allowance, budget rings, bills coming up and recent activity.
- **Add** (the glowing + button; long-press it for income): its own keypad, category guessed from the name, any date and account.
- **Activity**: search everything, filter by category, swipe left to delete (with undo).
- **Budgets**: a monthly budget per category, with a gauge and liquid bars that warn you when you're ahead of pace.
- **Insights**: spending by category, pace through the month, six months of in vs. out, weekdays, top places.
- **Repeating**: rent, subscriptions and pay day are added automatically when they come due.
- **Bank CSV import**: reads most bank exports (one amount column, or separate money-in/money-out columns; most date
  formats), skips duplicates, and sorts into categories. It learns from what you pick.
- **Backup and restore** to a file through Android's share sheet (Drive, Files, email…).
- **Themes**: Cobalt, Nebula, Ember, Borealis, Daylight. **Motion**: Full, Calm or Off.

## Stack

Vite + vanilla JS + Tailwind 3, wrapped as an Android app with Capacitor 9. Data is IndexedDB (Dexie).
Charts are hand-drawn SVG. Inter is bundled, so it works offline.

```
src/main.js       app shell, routing, tab bar, Android back button
src/fx.js         motion: jelly, ripples, gyro tilt, blooms, sparks, confetti, haptics
src/ui.js         icons, bottom sheets, toasts
src/db.js         database, summaries, recurring, backup, demo data
src/csv.js        CSV parsing and auto-categorising (tests in tests/)
src/views/*.js    one file per screen
src/styles.css    the Aurora look
```

## Develop

```bash
npm install
npm run dev        # open the printed address on your phone (same Wi-Fi) or in a desktop browser
npm test
```

The Capacitor CLI needs Node 24 or newer.

## Getting the APK

Every push runs **Build APK** in GitHub Actions. The finished APK is attached to a GitHub Release (`v0.1.<run>`):
open the Releases page on your phone, tap the `.apk`, and allow your browser to install apps if Android asks.

## Signing (do this before using it for real)

Android only installs an update over an existing app if both are signed with the same key. Without the secrets below, each build gets a
throwaway test signature, so updating means uninstalling, and **uninstalling erases Tally's data**.

Create a key once, on any computer with Java (Temurin JDK 21 from adoptium.net if `keytool` isn't found).

**Windows (PowerShell)**, one line each:

```powershell
keytool -genkeypair -keystore tally.keystore -storetype PKCS12 -alias tally -keyalg RSA -keysize 3072 -validity 18250 -dname "CN=Tally"
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\tally.keystore")) | Set-Clipboard
```

**macOS / Linux**:

```bash
keytool -genkeypair -keystore tally.keystore -storetype PKCS12 -alias tally -keyalg RSA -keysize 3072 -validity 18250 -dname "CN=Tally"
base64 -w0 tally.keystore > tally.keystore.b64     # macOS: base64 -i tally.keystore -o tally.keystore.b64
```

Then in GitHub: **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Value |
|---|---|
| `TALLY_KEYSTORE_BASE64` | the copied text (Windows) or the contents of `tally.keystore.b64` |
| `TALLY_STORE_PASSWORD` | the password you chose |
| `TALLY_KEY_PASSWORD` | the same password (PKCS12 uses one) |

Keep `tally.keystore` and its password somewhere safe (a password manager). If you lose it, future updates need a
reinstall: back up from Settings first.
