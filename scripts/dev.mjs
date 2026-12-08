import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
const isWindows = process.platform === "win32";
const virtualPython = path.join(
  root,
  ".venv",
  isWindows ? "Scripts" : "bin",
  isWindows ? "python.exe" : "python",
);
const python =
  process.env.PYTHON_BIN ??
  (existsSync(virtualPython)
    ? virtualPython
    : isWindows
      ? "python"
      : "python3");
const children = [];
let stopping = false;

function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  for (const child of children) {
    if (!child.pid) continue;
    if (isWindows) {
      // Terminate only the process trees started by this script. Argument arrays
      // avoid shell expansion, and windowsHide avoids opening a console window.
      spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    } else {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {}
    }
  }
}
function start(name, command, args) {
  const child = spawn(command, args, {
    cwd: root,
    env: process.env,
    stdio: "inherit",
    shell: false,
    windowsHide: true,
    detached: !isWindows,
  });
  children.push(child);
  child.on("error", (error) => {
    console.error(`${name} could not start: ${error.message}`);
    stop(1);
  });
  child.on("exit", (code, signal) => {
    if (!stopping) {
      console.error(`${name} stopped${signal ? ` (${signal})` : ""}.`);
      stop(code ?? 1);
    }
  });
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
start("Document worker", python, [
  "-m",
  "uvicorn",
  "worker.app:app",
  "--host",
  "127.0.0.1",
  "--port",
  "8001",
  "--no-access-log",
]);
start("Web editor", process.execPath, [
  path.join(root, "node_modules", "next", "dist", "bin", "next"),
  "dev",
  "--webpack",
  "--hostname",
  "127.0.0.1",
  "--port",
  process.env.PORT ?? "3000",
]);
console.log(
  "Starting Atelier CV and its local document worker. Press Ctrl+C to stop both.",
);
