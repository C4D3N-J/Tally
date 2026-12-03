// `npm run perf`: serves the built app and runs the graphics-budget probe against it. Fails if any screen is over.
const { spawn } = require("child_process");
const path = require("path");
const root = path.join(__dirname, "..", "..");
const srv = spawn(process.execPath, [path.join(root, "node_modules/vite/bin/vite.js"), "preview", "--port", "4179", "--strictPort"], { cwd: root, stdio: "ignore" });
const stop = (code) => { srv.kill(); process.exit(code); };
setTimeout(() => {
  const probe = spawn(process.execPath, [path.join(__dirname, "probe.cjs")], { stdio: "inherit", env: { ...process.env, PERF_STRICT: "1", PERF_URL: "http://localhost:4179/" } });
  probe.on("exit", (c) => stop(c ?? 1));
}, 2500);
