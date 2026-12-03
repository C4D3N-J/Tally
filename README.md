<div align="center">

<img src="docs/icon.svg" width="88" alt="Tally icon">

# Tally

**A simple, good-looking personal budget app for Android.**<br>
Your money stays on your phone: no account, no server, no ads, no tracking.

[![Latest release](https://img.shields.io/github/v/release/C4D3N-J/Tally?include_prereleases&label=download&color=3b82f6)](https://github.com/C4D3N-J/Tally/releases/latest)
[![Android 8+](https://img.shields.io/badge/Android-8%2B-34d399)](#install)
[![Free for personal use](https://img.shields.io/badge/license-personal%20use-a855f7)](LICENSE)

[**Download**](https://github.com/C4D3N-J/Tally/releases/latest) · [Website](https://c4d3n-j.github.io/Tally/) · [Terms](https://c4d3n-j.github.io/Tally/terms.html) · [Privacy](https://c4d3n-j.github.io/Tally/privacy.html)

<br>

<img src="docs/screenshots/home.webp" width="23%" alt="Home">&nbsp;
<img src="docs/screenshots/add.webp" width="23%" alt="Adding an expense">&nbsp;
<img src="docs/screenshots/budgets.webp" width="23%" alt="Budgets">&nbsp;
<img src="docs/screenshots/insights-charts.webp" width="23%" alt="Insights">

</div>

## Features

| | |
|---|---|
| ⚡ **Quick to add** | Its own keypad (it does sums too), the category guessed from the name, any date and account. Long-press **+** for income. |
| 🏠 **Home** | What you'll have left at the end of the month, budget rings, payments coming up and recent activity. |
| 🎯 **Budgets** | A monthly budget per category, with a gauge and bars that warn you when you're spending ahead of the month. |
| 🔁 **Repeating items** | Pay day, debit orders and subscriptions are added on their own when they come due. |
| 🔮 **Months ahead** | See where you'll land next month: repeating items, scheduled payments and every budget counted as spent. |
| 🐷 **Savings** | Mark part of your balance as savings, by hand or every month, without it leaving your cash. |
| 📊 **Insights** | Spending by category, pace through the month, six months of in vs. out, weekdays, top places and a day-by-day cash report. |
| 🏦 **Bank CSV import** | Reads most bank exports, skips duplicates, sorts into categories and learns from what you pick. |
| ☁️ **Google Drive backup** | Optional. Sign in with Google and Tally backs up to a **Tally backups** folder in your own Drive every day, at a time you choose, even when it's closed. Restore in one tap. |
| 💾 **Backup to a file** | Export everything through Android's share sheet, and restore it on any phone. |
| 🎨 **Themes and motion** | Cobalt, Nebula, Ember, Borealis and Daylight. Springy animations, with Calm and Off if you'd rather keep it still. |

<div align="center">
<img src="docs/screenshots/insights.webp" width="23%" alt="Insights">&nbsp;
<img src="docs/screenshots/report.webp" width="23%" alt="Cash report">&nbsp;
<img src="docs/screenshots/add-save.webp" width="23%" alt="Savings">&nbsp;
<img src="docs/screenshots/activity.webp" width="23%" alt="Activity">
<br><sub>Screenshots use Tally's built-in demo data.</sub>
</div>

## Privacy

Everything you enter is stored on your phone and nowhere else. Tally has no server and no account, and no analytics or
ads. The only time it goes online is the optional Google Drive backup, which sends your backups straight from your
phone to **your own** Drive, using a permission that only lets Tally see the files it made.
The full details are in the [privacy policy](https://c4d3n-j.github.io/Tally/privacy.html).

## Install

1. On your Android phone, open the [latest release](https://github.com/C4D3N-J/Tally/releases/latest).
2. Tap the **`.apk`** under *Assets* to download it, then open it.
3. If Android asks, allow your browser to install apps.

To update, install the newer APK over the top: your data stays. Tally isn't on the Play Store, so Android may call it
an app from an unknown source. That's normal for apps installed this way.

> **Tip:** turn on Google Drive backup, or export a backup from Settings now and then. Uninstalling an Android app
> erases its data.

> [!WARNING]
> **Use at your own risk.** Tally is free and provided **as is**, without warranty of any kind. It isn't financial
> advice, its figures and projections can be wrong, and you're responsible for your own data and backups. To the
> maximum extent permitted by law, the author isn't liable for any loss, including lost data or money. By downloading,
> installing or using Tally you agree to the [Terms of Use](https://c4d3n-j.github.io/Tally/terms.html) and
> [Privacy Policy](https://c4d3n-j.github.io/Tally/privacy.html).

---

## Building it yourself

<details>
<summary><b>Develop</b></summary>

```bash
npm install
npm run dev        # open the printed address in a browser, or on your phone on the same Wi-Fi
npm test           # unit tests and the flicker lint
npm run build && npm run perf   # graphics budget check at phone size
```

The Capacitor CLI needs Node 24 or newer.

**Stack:** Vite, vanilla JS and Tailwind 3, wrapped as an Android app with Capacitor 9. Data is IndexedDB (Dexie),
amounts are whole cents. Charts are hand-drawn SVG, and the Inter font is bundled so it works offline.

```
src/main.js        app shell, routing, tab bar, Android back button
src/db.js          database, summaries, repeating items, backup, demo data
src/cash.js        cash timeline and projections (months ahead, budgets, savings)
src/csv.js         bank CSV parsing and auto-categorising
src/drive.js       Google Drive backup (web side)
src/views/*.js     one file per screen
src/fx.js          motion: jelly presses, ripples, tilt, sparks, confetti, haptics
src/styles.css     the look
android/.../DriveBackup*.java, BackupWorker.java   Google sign-in, Drive uploads, daily job
tests/             unit tests, plus the flicker lint and graphics probe
```
</details>

<details>
<summary><b>Getting an APK from GitHub Actions</b></summary>

Every push runs **Build APK**, which tests the app, checks the graphics budget, builds a signed APK and publishes it
as a GitHub Release (`v0.1.<run>`).
</details>

<details>
<summary><b>Signing (do this before using your build for real)</b></summary>

Android only installs an update over an existing app if both are signed with the same key. Without the secrets
below, each build gets a throwaway test signature, so updating means uninstalling, and **uninstalling erases Tally's
data**.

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

Then in your GitHub repo: **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Value |
|---|---|
| `TALLY_KEYSTORE_BASE64` | the copied text (Windows) or the contents of `tally.keystore.b64` |
| `TALLY_STORE_PASSWORD` | the password you chose |
| `TALLY_KEY_PASSWORD` | the same password (PKCS12 uses one) |

Keep `tally.keystore` and its password somewhere safe, like a password manager. If you lose it, future updates need
a reinstall, so back up from Settings first.
</details>

<details>
<summary><b>Google Drive backup in your own build</b></summary>

Google only lets an app sign in if its package name and signing key are registered in a Google Cloud project. The
official releases are registered; a build signed with your own key needs its own (free) setup:

1. In [Google Cloud console](https://console.cloud.google.com/), create a project and enable the **Google Drive API**.
2. In **Google Auth Platform**, set up the consent screen (External), and under **Data access** add only the
   `…/auth/drive.file` scope.
3. Under **Clients**, create an **Android** client with package name `app.tally.budget` and your key's SHA-1.
   Each Actions run prints it under *Signing fingerprint*.
4. Under **Audience**, add yourself as a test user, or publish the app.

No client ID or secret goes in the code. Everything else in Tally works without this.
</details>

## License

Free for personal, non-commercial use: download it, use it, and change it for yourself.

**No commercial spin-offs.** You may not clone, fork, rebrand or build on Tally (its code or its design) to make any
product or service that earns money, whether by selling it, subscriptions, ads, in-app purchases or selling data,
without the author's written permission.

Provided as is, with no warranty and no liability, and subject to the
[Terms of Use](https://c4d3n-j.github.io/Tally/terms.html). See [LICENSE](LICENSE).
