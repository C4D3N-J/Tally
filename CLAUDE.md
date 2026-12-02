# Tally: notes for Claude

Tally is a personal budget app: Vite + vanilla JS + Tailwind, wrapped as an Android APK with Capacitor. The owner
uses it on a Samsung S25 Ultra. GitHub Actions builds a signed APK on every push, and each build is published as a
release (`v0.1.<run>`). The owner installs it over the top, which keeps the data.

## Working with the owner

- End every reply with a short **Summary** block. The owner reads on a phone.
- Commit and push to the working branch when a change is done and tested. Don't open PRs or merge unless asked.

## UI rules

- **Never use the browser's or Android's built-in controls.** No stock date picker, `<select>` dropdown, `<datalist>`,
  search "x", `alert` / `confirm` / `prompt`, or native tooltips. Everything must be themed.
  - Use the themed versions in `src/pickers.js`: `datePicker`, `pickSheet`, and `upgrade()`. `upgrade()` swaps any
    `<input type="date">`, `<select>` or `<input type="search">` for a themed one automatically.
  - Use `sheet` / `confirmSheet` / `toast` in `src/ui.js`.
  - The only exception is the system file chooser for importing a CSV or restoring a backup (`<input type="file">`,
    kept hidden behind a themed row). Android has no other way to open a file.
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
- many full-colour emoji drawn at once (draw them in sections as the list scrolls).

Keep graphics memory low: small canvases, and pause what's hidden behind sheets.

## Data

- Data lives in IndexedDB (Dexie, `src/db.js`), with amounts in integer cents (negative = expense).
- When the stored shape changes, add a Dexie `version(n).upgrade()` step so existing data carries over. Never wipe.
