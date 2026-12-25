# Tally: notes for Claude

Tally is a personal budget app: Vite + vanilla JS + Tailwind, wrapped as an Android APK with Capacitor. The owner
uses it on a Samsung S25 Ultra. GitHub Actions builds a signed APK on every push, and each build is published as a
release (`v0.1.<run>`). The owner installs it over the top, which keeps the data.

## Working with the owner

- End every reply with a short **Summary** block. The owner reads on a phone.
- When the owner says something looks "dank", they mean it looks weird or bad, not good.
- Commit and push to the working branch when a change is done and tested. Don't open PRs or merge unless asked.

## UI rules

- **Never use the browser's or Android's built-in controls.** No stock date picker, `<select>` dropdown, `<datalist>`,
  search "x", `alert` / `confirm` / `prompt`, or native tooltips. Everything must be themed.
  - Use the themed versions in `src/pickers.js`: `datePicker`, `pickSheet`, and `upgrade()`. `upgrade()` swaps any
    `<input type="date">`, `<select>` or `<input type="search">` for a themed one automatically.
  - Use `sheet` / `confirmSheet` / `toast` in `src/ui.js`.
  - The only exception is the system file chooser for importing a CSV or restoring a backup (`<input type="file">`,
    kept hidden behind a themed row). Android has no other way to open a file.
  - Likewise Android's own prompts that only the system can show: Google's sign-in / consent screens for Drive
    backup, the "let Tally run in the background" battery prompt (Settings > Google Drive backup), the
    fingerprint / PIN prompt for the fingerprint lock (`src/lock.js`; the lock screen around it is themed), and the
    "allow notifications" prompt when a reminder is turned on (`src/remind.js`), and Android's Notification access and
    App info screens that bank alerts send you to (`src/bank.js`).
- **Text boxes keep the keyboard's own features.** Never set `captureInput` in `capacitor.config.json`: it hides the
  text box from the keyboard, so the space-bar cursor slide, suggestions and autocorrect stop working everywhere.
  Money fields use the calculator pad (`src/amountpad.js`), which has its own slide-to-move cursor.
- **Windows (sheets) fit the screen and never scroll sideways** unless there's truly no other way. Chip rows and
  category tiles wrap onto new lines inside sheets.
- **The page stays visible behind a window that doesn't fill the screen.** Only a sheet that's fully covered by
  another sheet stops being drawn (see `cover()` in `src/ui.js`).
- **Jelly everywhere, but cheap.** Presses, toggles, segments, tabs and entrances get a springy squash. Use `scale` /
  `transform` / `opacity` only (WAAPI `scale` via `wobble()` / `pop()` in `src/fx.js`). Nothing moves when Motion is
  Off.

## Performance lessons (Android WebView flicker)

All of these caused flicker or layers dropping out on the phone:

- View Transitions, `backdrop-filter`, `preserve-3d`;
- full-screen masks, and `clip-path` animations on big elements;
- `filter` on animating SVG;
- animating `background-color` / `background-position`, or registered custom properties, on large areas;
- custom properties set on `:root` every frame;
- big blurred `box-shadow`s on large layers;
- many full-colour emoji drawn at once (draw them in sections as the list scrolls);
- endless (`infinite`) animations, and animations that hold their end state (`both` / `forwards`): each keeps a GPU
  layer alive for good. Use `backwards` in CSS and no `fill` in WAAPI;
- a `::before` / `::after` behind its box with `z-index: -1` on a card. It got a full-size layer per card (13 on
  Home) and was the main cause of the black flashes when windows opened. Paint it as a `background-image`;
- `will-change`, and 3D tilt per card (a layer each).

Keep graphics memory low: small canvases, and pause what's hidden behind sheets.

### The flicker guard (run it for every new page or window)

- `npm test` runs `tests/perf/lint.cjs`, which fails on the patterns above. For a real exception, add a `perf-ok`
  comment with the reason on the same line, e.g. a window that is removed when its animation ends.
- `npm run perf` serves the last build in `dist/` and runs `tests/perf/probe.cjs`, which opens every page and the
  main windows at the S25 Ultra's size and fails if any is over budget. The budget covers GPU layers and memory,
  endless animations and idle repaints. CI runs both before building the APK.
- Add new pages and windows to the probe's list. If a screen goes over, find the layer with `PERF_VERBOSE=1` and
  remove it. Don't raise the budget.

## Data

- Data lives in IndexedDB (Dexie, `src/db.js`), with amounts in integer cents (negative = expense).
- When the stored shape changes, add a Dexie `version(n).upgrade()` step so existing data carries over. Never wipe.
