// Runs the same checks as the CI workflow (.github/workflows/ci.yml), in the same order,
// so a failure shows up here instead of after the push:
//   lint → unit tests → type check → production build → UI audit (light, then dark)
//
//   npm run verify            everything (what CI runs)
//   npm run verify -- --fast  lint, tests and type check only (skips build + audits)
import { spawn, spawnSync } from "node:child_process";
import http from "node:http";

const FAST = process.argv.includes("--fast");
const PORT = Number(process.env.VERIFY_PORT || 3000);
const env = { ...process.env, NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api" };

const started = Date.now();
const results = [];

function step(name, command) {
  console.log(`\n━━ ${name}\n$ ${command}`);
  const t = Date.now();
  const r = spawnSync(command, { stdio: "inherit", shell: true, env });
  const ok = r.status === 0;
  results.push({ name, ok, seconds: Math.round((Date.now() - t) / 1000) });
  if (!ok) finish(`✖ ${name} failed — fix it before pushing.`);
}

function finish(message) {
  console.log("\n──────────────── verify summary ────────────────");
  for (const r of results) console.log(`${r.ok ? "✓" : "✖"} ${r.name} (${r.seconds}s)`);
  console.log(`\n${message}  [${Math.round((Date.now() - started) / 1000)}s]`);
  process.exit(message.startsWith("✖") ? 1 : 0);
}

const up = () => new Promise((resolve) => {
  const req = http.get({ host: "localhost", port: PORT, path: "/login", timeout: 1500 }, (res) => { res.resume(); resolve(res.statusCode < 500); });
  req.on("error", () => resolve(false));
  req.on("timeout", () => { req.destroy(); resolve(false); });
});

step("Lint", "npm run lint");
step("Unit tests", "npm test");
step("Type check", "npx tsc --noEmit --incremental false");

if (FAST) finish("✓ Fast checks passed (build and UI audits skipped; CI still runs them).");

if (await up()) finish(`✖ Something is already listening on port ${PORT}. Stop it (or set VERIFY_PORT) so the audit tests the fresh build.`);

step("Production build", "npm run build");

console.log("\n━━ Start production server");
const server = spawn("npx next start -p " + PORT, { shell: true, env, stdio: "ignore" });
const stopServer = () => {
  if (process.platform === "win32") spawnSync(`taskkill /pid ${server.pid} /T /F`, { shell: true, stdio: "ignore" });
  else server.kill("SIGTERM");
};
process.on("exit", stopServer);
process.on("SIGINT", () => { stopServer(); process.exit(130); });

let ready = false;
for (let i = 0; i < 60 && !ready; i++) {
  ready = await up();
  if (!ready) await new Promise((r) => setTimeout(r, 1000));
}
if (!ready) { stopServer(); finish("✖ The production server did not start within 60 seconds."); }

for (const theme of ["light", "dark"]) {
  console.log(`\n━━ UI audit, ${theme} theme\n$ node scripts/ui-audit.mjs`);
  const t = Date.now();
  const r = spawnSync("node scripts/ui-audit.mjs", { stdio: "inherit", shell: true, env: { ...env, THEME: theme, BASE_URL: `http://localhost:${PORT}` } });
  results.push({ name: `UI audit, ${theme} theme`, ok: r.status === 0, seconds: Math.round((Date.now() - t) / 1000) });
  if (r.status !== 0) { stopServer(); finish(`✖ UI audit (${theme}) failed — fix it before pushing.`); }
}

stopServer();
finish("✓ Everything CI checks passed. Safe to push.");
