import { spawn, execSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import './register-root-environment.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const isWin = process.platform === "win32";

// Ensure local packages are built before dev server starts
if (!fs.existsSync(path.resolve(projectRoot, "packages/canvas/dist/index.js"))) {
  console.log("[dev] Building @undone/canvas distribution...");
  execSync("npm --prefix packages/canvas run build", { cwd: projectRoot, stdio: "inherit" });
}
if (!fs.existsSync(path.resolve(projectRoot, "packages/notes-mcp/dist/index.js"))) {
  console.log("[dev] Building @undone/notes-mcp distribution...");
  execSync("npm --prefix packages/notes-mcp run build", { cwd: projectRoot, stdio: "inherit" });
}
if (!fs.existsSync(path.resolve(projectRoot, "packages/notes-board/dist/index.js"))) {
  console.log("[dev] Building @undone/notes-board distribution...");
  execSync("npm --prefix packages/notes-board run build", { cwd: projectRoot, stdio: "inherit" });
}
if (!fs.existsSync(path.resolve(projectRoot, "packages/interaction-builder/dist/index.js"))) {
  console.log("[dev] Building @undone/interaction-builder distribution...");
  execSync("npm --prefix packages/interaction-builder run build", { cwd: projectRoot, stdio: "inherit" });
}

// 1. Start Next.js dev server
const nextCmd = isWin ? "npx.cmd" : "npx";
const nextProcess = spawn(nextCmd, ["next", "dev", "--webpack"], {
  cwd: projectRoot,
  stdio: "inherit",
  shell: true,
});

// The worker polls Postgres while idle. Against a hosted (Neon) database that keeps the compute
// awake and spends the transfer allowance, so it runs there only when asked: INTERACTION_WORKER=1.
const envFile = path.join(projectRoot, ".env");
const envText = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "";
const dbUrl = process.env.DATABASE_URL || parseEnv(envText).DATABASE_URL || "";
const hostedDb = /neon\.tech|neon\.build/i.test(dbUrl);
const startWorker = process.env.INTERACTION_WORKER === "1" || (process.env.INTERACTION_WORKER !== "0" && !hostedDb);
const interactionWorker = startWorker
  ? spawn(process.execPath, ["--conditions=react-server", "--import", "tsx",
    "--import", "./scripts/register-root-environment.mjs", "src/server/interaction-worker.ts"], { cwd: projectRoot, stdio: "inherit" })
  : null;
if (interactionWorker) {
  interactionWorker.on("error", () => console.error("[interaction-worker] Could not start. New builder jobs will remain queued."));
  interactionWorker.on("exit", code => {
    if (code !== 0 && code !== null) console.error("[interaction-worker] Stopped unexpectedly. Restart npm run dev to resume builder jobs.");
  });
} else if (process.env.INTERACTION_WORKER === "0") {
  console.log("[interaction-worker] Not started: INTERACTION_WORKER=0.");
} else {
  console.log("[interaction-worker] Not started: .env points at Neon. Cohort builds will wait. Use `npm run db -- use local`, or set INTERACTION_WORKER=1 to run it anyway.");
}

// 2. Poll until Next.js dev server is reachable on port 3000
async function waitForDevServer(port = 3000, timeout = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const res = await fetch(`http://localhost:${port}`, {
        signal: AbortSignal.timeout(1000),
      });
      if (res.status < 500) return true;
    } catch {
      // Dev server still booting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

// 3. Once ready, launch Domshift
let domshiftProcess = null;

(async () => {
  const ready = await waitForDevServer(3000);
  if (!ready) {
    console.error("\x1b[31m[Domshift] Timed out waiting for Next.js dev server.\x1b[0m");
    return;
  }

  // Resolve domshift binary: prefer local workspace sibling if present, else fallback to npx
  const localCliBin = path.resolve(projectRoot, "../domshift/packages/cli/bin/domshift.js");
  const nodeModulesBin = path.resolve(projectRoot, "node_modules/@agrimsinghx/domshift/bin/domshift.js");

  let cliPath = null;
  if (fs.existsSync(localCliBin)) {
    cliPath = localCliBin;
  } else if (fs.existsSync(nodeModulesBin)) {
    cliPath = nodeModulesBin;
  }

  if (cliPath) {
    domshiftProcess = spawn(process.execPath, [cliPath, "3000"], {
      cwd: projectRoot,
      stdio: "inherit",
    });
  } else {
    const npxCmd = isWin ? "npx.cmd" : "npx";
    domshiftProcess = spawn(npxCmd, ["@agrimsinghx/domshift", "3000"], {
      cwd: projectRoot,
      stdio: "inherit",
      shell: true,
    });
  }

  domshiftProcess.on("exit", (code) => {
    if (code !== 0 && code !== null) {
      console.warn(`[Domshift] Process exited with code ${code}`);
    }
  });
})();

function killProcessTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (isWin) {
      execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: "ignore" });
    } else {
      proc.kill("SIGTERM");
    }
  } catch {
    try { proc.kill("SIGTERM"); } catch {}
  }
}

// 4. Handle clean termination
function cleanup() {
  if (interactionWorker) killProcessTree(interactionWorker);
  killProcessTree(domshiftProcess);
  killProcessTree(nextProcess);
  process.exit(0);
}

process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);

nextProcess.on("exit", (code) => {
  if (interactionWorker) killProcessTree(interactionWorker);
  killProcessTree(domshiftProcess);
  process.exit(code ?? 0);
});
