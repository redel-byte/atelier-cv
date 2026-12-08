import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
if (process.platform !== "win32")
  throw Error(
    "Build the Windows document worker on Windows. Cross-compilation is unsupported.",
  );
const virtualPython = path.join(root, ".venv", "Scripts", "python.exe");
const python =
  process.env.PYTHON_BIN ??
  (existsSync(virtualPython) ? virtualPython : "python");
const child = spawn(
  python,
  [
    "-m",
    "PyInstaller",
    "--noconfirm",
    "--log-level",
    "WARN",
    "--distpath",
    path.join(root, "desktop-build"),
    "--workpath",
    path.join(root, "desktop-build", "pyinstaller-cache"),
    path.join(root, "desktop", "worker.spec"),
  ],
  {
    cwd: root,
    env: process.env,
    stdio: "inherit",
    shell: false,
    windowsHide: true,
  },
);
child.on("error", (error) => {
  console.error(
    `Cannot build the desktop worker: ${error.message}. Install requirements-desktop.txt first.`,
  );
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
  if (code === 0)
    console.log(
      "Bundled Python document worker: desktop-build/worker/atelier-worker.exe",
    );
});
