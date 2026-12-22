import { spawn, spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const backendDir = path.join(__dirname, "backend");
const frontendDir = path.join(__dirname, "frontend");
const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

function ensureDeps(dir, label) {
  if (!fs.existsSync(path.join(dir, "node_modules"))) {
    console.log(`📦 Installing ${label} dependencies (first-time setup)...`);
    const res = spawnSync(npmCmd, ["install"], {
      cwd: dir,
      stdio: "inherit",
      shell: isWin,
    });
    if (res.status !== 0) {
      console.error(`❌ Failed to install ${label} dependencies.`);
      process.exit(1);
    }
  }
}

ensureDeps(backendDir, "backend");
ensureDeps(frontendDir, "frontend");

console.log("\n========================================================");
console.log("🏛️  FIX MY WARD — LOCALHOST + SQLITE SQL MODE");
console.log("========================================================");
console.log("🌐 Frontend : http://localhost:5173");
console.log("⚙️  Backend  : http://localhost:5000");
console.log("🗄️  Database : backend/data/fixmyward.sqlite (Local SQL)");
console.log("👤 Citizen  : citizen@fixmyward.gov.in / password123");
console.log("🛡️  Admin    : admin@fixmyward.gov.in / adminpassword123");
console.log("========================================================\n");

const backendEnv = {
  ...process.env,
  DB_MODE: "sqlite",
  PORT: process.env.PORT || "5000",
  JWT_SECRET: process.env.JWT_SECRET || "fixmyward_local_dev_jwt_secret_key",
};

const frontendEnv = {
  ...process.env,
  VITE_API_URL: "http://localhost:5000",
};

const backend = spawn(npmCmd, ["start"], {
  cwd: backendDir,
  env: backendEnv,
  stdio: "inherit",
  shell: isWin,
});

const frontend = spawn(npmCmd, ["run", "dev", "--", "--port", "5173", "--host"], {
  cwd: frontendDir,
  env: frontendEnv,
  stdio: "inherit",
  shell: isWin,
});

function shutdown() {
  console.log("\n🛑 Shutting down Fix My Ward local servers...");
  if (!backend.killed) backend.kill("SIGINT");
  if (!frontend.killed) frontend.kill("SIGINT");
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

backend.on("exit", (code) => {
  if (code !== null && code !== 0) {
    console.error(`❌ Backend exited with code ${code}`);
    shutdown();
  }
});

frontend.on("exit", (code) => {
  if (code !== null && code !== 0) {
    console.error(`❌ Frontend exited with code ${code}`);
    shutdown();
  }
});
