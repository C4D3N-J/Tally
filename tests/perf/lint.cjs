// Flicker guard: fails on the CSS / JS patterns that made the Android WebView flash black or drop layers
// (see "Performance lessons" in CLAUDE.md). Runs in `npm test` and in CI, so a new page can't bring them back.
// To allow a real exception, put `perf-ok` in a comment on the same line, with the reason.
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(css|js|html)$/.test(f.name)) files.push(p); } })(path.join(root, "src"));
files.push(path.join(root, "index.html"));

const RULES = [
  [/\binfinite\b/, "endless animation (keeps a GPU layer alive and the GPU busy forever)"],
  [/animation[^;{]*\b(both|forwards)\b|animation-fill-mode\s*:\s*(both|forwards)|fill\s*:\s*["'](both|forwards)["']/, "an animation that holds its end state keeps its layer for good: use `backwards` (CSS) or no fill (WAAPI)"],
  [/backdrop-filter/, "backdrop-filter flickers on the phone"],
  [/preserve-3d|perspective\s*:/, "3D layers flicker on the phone"],
  [/startViewTransition|view-transition/, "View Transitions flash black on the phone"],
  [/will-change/, "will-change makes a permanent layer"],
  [/::(before|after)[^{]*\{[^}]*z-index\s*:\s*-\d/, "a pseudo-element behind its box with z-index:-1 gets its own full-size layer: paint it as a background-image"],
  [/\b(alert|confirm|prompt)\s*\(/, "browser dialog: use sheet / confirmSheet / toast from ui.js"],
  [/<datalist/, "browser suggestion list: use a themed popover"],
  [/documentElement\.style\.setProperty/, "a custom property on :root every frame repaints the whole page"],
];

let bad = 0;
if (JSON.parse(fs.readFileSync(path.join(root, "capacitor.config.json"), "utf8")).android?.captureInput) {
  console.log("capacitor.config.json  captureInput gives the keyboard a blank stand-in for the text box: no space-bar cursor, suggestions or autocorrect"); bad++;
}
for (const f of files) {
  const src = fs.readFileSync(f, "utf8");
  const lines = src.split("\n");
  for (const [re, why] of RULES) {
    // single-line rules line by line; the pseudo rule needs the whole block
    const multi = re.source.includes("[^}]*");
    if (multi) {
      for (const m of src.matchAll(new RegExp(re.source, "g"))) {
        const ln = src.slice(0, m.index).split("\n").length;
        const block = m[0];
        if (/perf-ok/.test(block) || /\/\*/.test(block.split("{")[0])) continue;
        console.log(`${path.relative(root, f)}:${ln}  ${why}`); bad++;
      }
      continue;
    }
    lines.forEach((l, i) => {
      if (!re.test(l) || /perf-ok/.test(l)) return;
      const code = l.replace(/\/\*.*?\*\//g, "").replace(/(^|[^:])\/\/.*$/, "$1").trim();
      if (!re.test(code) || code.startsWith("*") || code.startsWith("/*")) return;   // only in a comment
      console.log(`${path.relative(root, f)}:${i + 1}  ${why}\n    ${code.slice(0, 140)}`); bad++;
    });
  }
}
if (bad) { console.error(`\n${bad} flicker risk(s). See "Performance lessons" in CLAUDE.md.`); process.exit(1); }
console.log(`flicker lint: ${files.length} files clean`);
