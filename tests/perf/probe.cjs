// Graphics budget probe. Opens every page and the main windows the way the phone renders them (384x832 CSS px at a
// device pixel ratio of 2.8, like a Galaxy S25 Ultra) and reports, for each:
//   layers   - composited layers that draw content, and roughly how much GPU memory they need
//   loops    - animations that never end (each keeps a layer alive and the GPU busy)
//   idle     - paints per second while nothing is happening (should be ~0: anything else is a redraw loop)
// Used by `npm run perf`, which fails if any screen goes over the budget below.
const { chromium } = require("playwright");
const URL = process.env.PERF_URL || "http://localhost:4173/";
// A page at rest: the sky (2 canvases), the page, the tab bar and a few small bits. A window adds itself and the
// dimmer. Set from measurements in Dec 2026 with ~15% headroom: if a change pushes a screen over, find the layer
// (PERF_VERBOSE=1) rather than raising the number.
const PAGE = { mb: 175, layers: 12, loops: 0, idlePaints: 4 };
const WINDOW = { mb: 280, layers: 18, loops: 0, idlePaints: 4 };

(async () => {
  const b = await chromium.launch({ args: ["--force-device-scale-factor=2.8"] });
  const ctx = await b.newContext({ viewport: { width: 384, height: 832 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.8 });
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem("tally-look", JSON.stringify({ intro: "off" })); if (!sessionStorage.getItem("probe-terms")) localStorage.setItem("tally-terms", "2026-12-03"); });
  await p.goto(URL); await p.waitForTimeout(2500);
  // demo data, so every page has its full set of cards and charts
  const demo = p.locator('[data-act="demo"]'); if (await demo.count()) { await demo.first().click(); await p.waitForTimeout(2500); }
  const c = await ctx.newCDPSession(p);
  let layers = []; c.on("LayerTree.layerTreeDidChange", (e) => { if (e.layers) layers = e.layers; });
  await c.send("LayerTree.enable");
  const measure = async (name, BUDGET = PAGE) => {
    await p.waitForTimeout(3200);   // let entrances finish: we're measuring the resting state
    await c.send("LayerTree.disable"); await c.send("LayerTree.enable"); await p.waitForTimeout(300);   // a fresh snapshot, not one from before a re-render
    const d = layers.filter((l) => l.drawsContent && l.width * l.height > 0);
    const mb = Math.round(d.reduce((s, l) => s + Math.min(l.width, 384 * 1.5) * Math.min(l.height, 832 * 1.5) * 2.8 * 2.8 * 4, 0) / 1e6);
    const loops = await p.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations === Infinity)
      .map((a) => (a.animationName || "js") + "@" + ((a.effect.target?.className?.baseVal ?? a.effect.target?.className) || a.effect.target?.tagName || "?").toString().split(" ")[0]));
    await c.send("Tracing.start", { categories: "devtools.timeline", transferMode: "ReturnAsStream" });
    await p.waitForTimeout(1000);
    const done = new Promise((r) => c.once("Tracing.tracingComplete", r));
    await c.send("Tracing.end");
    const { stream } = await done; let raw = ""; for (;;) { const r = await c.send("IO.read", { handle: stream }); raw += r.data; if (r.eof) break; }
    const paints = (raw.match(/"name":"Paint"/g) || []).length;
    const over = mb > BUDGET.mb || d.length > BUDGET.layers || loops.length > BUDGET.loops || paints > BUDGET.idlePaints;
    console.log(`${over ? "OVER" : "ok  "} ${name.padEnd(22)} ${String(mb).padStart(4)} MB  ${String(d.length).padStart(3)} layers  ${String(loops.length).padStart(2)} loops  ${String(paints).padStart(3)} idle paints/s` + (process.env.PERF_VERBOSE ? `  [${[...new Set(loops)].join(", ")}]` : ""));
    return over;
  };
  let fails = 0;
  for (const r of ["home", "activity", "budgets", "insights", "insights/report", "settings", "settings/categories", "settings/accounts", "settings/recurring"]) {
    await p.goto(URL + "#/" + r); fails += await measure(r);
  }
  await p.goto(URL + "#/home"); await p.waitForTimeout(1500);
  await p.tap(".fab"); fails += await measure("add window", WINDOW);
  await p.tap("[data-other]"); fails += await measure("add + new category", WINDOW);
  // the cash report's test purchase: its window, then the report with the verdict and "What if" rows
  await p.goto(URL + "#/insights/report"); await p.reload(); await p.waitForTimeout(2500);   // reload: closes the add window
  await p.tap(".cr-wi"); fails += await measure("test purchase window", WINDOW);
  for (const k of ["5", "0", "0", "0"]) await p.tap(`.sheet [data-pad-key="${k}"]`); await p.tap("[data-save]"); fails += await measure("report + test purchase");
  // a new savings goal's window (on Budgets)
  await p.goto(URL + "#/budgets"); await p.reload(); await p.waitForTimeout(2500);
  await p.tap('[data-act="addGoal"]'); fails += await measure("savings goal window", WINDOW);
  // Month Wrapped: last month's story, from Insights, a few cards in
  await p.goto(URL + "#/insights"); await p.reload(); await p.waitForTimeout(2500);
  await p.tap('[data-act="prev"]'); await p.waitForTimeout(2000);
  await p.tap('[data-act="wrapped"]'); await p.waitForTimeout(1500);
  for (let k = 0; k < 2; k++) { await p.tap(".wr-card", { position: { x: 300, y: 200 } }); await p.waitForTimeout(600); }
  fails += await measure("month wrapped", WINDOW);
  // the one-time "Before you start" (terms) sheet, as a first-time user sees it on Home
  await p.evaluate(() => { localStorage.removeItem("tally-terms"); sessionStorage.setItem("probe-terms", "1"); });
  await p.goto(URL + "#/home"); await p.reload(); await p.waitForTimeout(2500);
  fails += await measure("terms window", WINDOW);
  await p.tap("[data-agree]");
  // the fingerprint lock screen (phone app only: a stand-in for the Android side is loaded first), as it goes up when
  // Tally leaves the screen
  await p.addInitScript({ path: require("path").join(__dirname, "fakebridge.js") });
  await p.goto(URL + "#/settings"); await p.reload(); await p.waitForTimeout(2500);
  await p.locator("label:has([data-lock-toggle]) .switch").tap(); await p.waitForTimeout(2000);
  await p.evaluate(() => window.__fire("pause"));
  fails += await measure("lock screen", WINDOW);
  console.log(errs.length ? "page errors: " + errs.join(" | ") : "no page errors");
  await b.close();
  if (errs.length) fails++;
  if (fails && process.env.PERF_STRICT) { console.error(`${fails} screen(s) over the graphics budget`); process.exit(1); }
})();
