const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  clipboard,
  shell,
  utilityProcess,
  screen,
  safeStorage,
} = require("electron");
const { spawn, execFile } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const net = require("node:net");
const crypto = require("node:crypto");
const { createStorage } = require("./storage.cjs");
const { createAISettings } = require("./ai-settings.cjs");

app.setName("Atelier CV");
app.setAppUserModelId("com.ateliercv.desktop");
if (process.env.ATELIER_USER_DATA_DIR)
  app.setPath("userData", path.resolve(process.env.ATELIER_USER_DATA_DIR));
const single = app.requestSingleInstanceLock();
if (!single) {
  app.quit();
} else {
  void start();
}

let window, webProcess, workerProcess, origin, storage;
let closing = false,
  closeRequested = false,
  servicesStopping = false;
let flushPending;
let startupFailure;
let editorReady = false;
let aiSettings;
const aiAcks = new Map();
const token = crypto.randomBytes(32).toString("hex");
const root = path.resolve(__dirname, "..");
const resources = app.isPackaged ? process.resourcesPath : root;
const serverDir = app.isPackaged
  ? path.join(resources, "editor")
  : path.join(root, ".next", "standalone");
const workerExe = app.isPackaged
  ? path.join(resources, "worker", "atelier-worker.exe")
  : path.join(root, "desktop-build", "worker", "atelier-worker.exe");
const safeExternal = (value) => {
  try {
    const u = new URL(value);
    return ["https:", "http:", "mailto:", "tel:"].includes(u.protocol) &&
      !u.username &&
      !u.password &&
      value.length < 2000
      ? u.href
      : null;
  } catch {
    return null;
  }
};

function trusted(event) {
  if (
    !window ||
    event.sender !== window.webContents ||
    event.senderFrame !== window.webContents.mainFrame
  )
    throw Error("Untrusted desktop request.");
  try {
    if (new URL(event.senderFrame.url).origin !== origin) throw Error();
  } catch {
    throw Error("Untrusted desktop origin.");
  }
}
async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}
async function waitReady(url, deadline = 45000) {
  const end = Date.now() + deadline;
  let last;
  while (Date.now() < end && !closing) {
    if (startupFailure) throw startupFailure;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return await response.json();
      last = Error(`Service returned ${response.status}.`);
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw Error(
    `The local document service did not start. ${last?.message ?? ""}`,
  );
}
function send(action) {
  if (origin && window && !window.isDestroyed())
    window.webContents.send("atelier:menu-action", action);
}

function installMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "File",
        submenu: [
          {
            label: "New example resume",
            accelerator: "CmdOrCtrl+N",
            click: () => send("new"),
          },
          {
            label: "Import PDF or project…",
            accelerator: "CmdOrCtrl+O",
            click: () => send("import"),
          },
          { type: "separator" },
          {
            label: "Save project as…",
            accelerator: "CmdOrCtrl+Shift+S",
            click: () => send("save-project"),
          },
          {
            label: "Export PDF…",
            accelerator: "CmdOrCtrl+E",
            click: () => send("export-pdf"),
          },
          {
            label: "Export Word…",
            click: () => send("export-docx"),
          },
          { type: "separator" },
          { role: "quit" },
        ],
      },
      {
        label: "Edit",
        submenu: [
          {
            label: "Undo",
            accelerator: "CmdOrCtrl+Z",
            click: () => send("undo"),
          },
          {
            label: "Redo",
            accelerator: "CmdOrCtrl+Shift+Z",
            click: () => send("redo"),
          },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "selectAll" },
        ],
      },
      {
        label: "View",
        submenu: [
          {
            label: "LaTeX source workspace",
            accelerator: "CmdOrCtrl+Shift+L",
            click: () => send("source"),
          },
          { label: "Fit resume to window", click: () => send("fit") },
          { label: "Zoom in", click: () => send("zoom-in") },
          { label: "Zoom out", click: () => send("zoom-out") },
          { type: "separator" },
          { label: "AI assistant", click: () => send("assistant") },
          { role: "togglefullscreen" },
        ],
      },
      {
        label: "Help",
        submenu: [
          { label: "AI provider settings…", click: () => send("ai-settings") },
          { label: "Keyboard shortcuts", click: () => send("shortcuts") },
          {
            label: "Check LaTeX installation",
            click: () => void showToolchain(),
          },
          { type: "separator" },
          {
            label: "About Atelier CV",
            click: () =>
              void dialog.showMessageBox(window, {
                type: "info",
                title: "About Atelier CV",
                message: `Atelier CV ${app.getVersion()}`,
                detail:
                  "A Windows resume design studio. Your resumes are stored on this PC. PDF export uses your installed MiKTeX or TeX Live.\n\nThe starter resume is a fictional example.",
                buttons: ["OK"],
              }),
          },
        ],
      },
    ]),
  );
}

async function pdfLatex() {
  if (process.env.PDFLATEX_BIN) return process.env.PDFLATEX_BIN;
  const pref = await readPreferences();
  if (pref.pdfLatex) return pref.pdfLatex;
  const possible = [
    path.join(
      process.env.LOCALAPPDATA ?? "",
      "Programs",
      "MiKTeX",
      "miktex",
      "bin",
      "x64",
      "pdflatex.exe",
    ),
    path.join(
      process.env.ProgramFiles ?? "C:\\Program Files",
      "MiKTeX",
      "miktex",
      "bin",
      "x64",
      "pdflatex.exe",
    ),
  ];
  for (const p of possible) {
    try {
      await fs.access(p);
      return p;
    } catch {}
  }
  return "pdflatex";
}
async function readPreferences() {
  try {
    return JSON.parse(
      await fs.readFile(
        path.join(app.getPath("userData"), "preferences.json"),
        "utf8",
      ),
    );
  } catch {
    return {};
  }
}
async function showToolchain() {
  const response = await fetch(`${origin}/api/health`)
    .then((r) => r.json())
    .catch(() => ({ compiler: false }));
  if (response.compiler) {
    await dialog.showMessageBox(window, {
      type: "info",
      title: "LaTeX installation",
      message: "pdfLaTeX is ready",
      detail: "Genuine LaTeX PDF export is available on this PC.",
      buttons: ["OK"],
    });
    return;
  }
  const result = await dialog.showMessageBox(window, {
    type: "info",
    title: "Set up PDF export",
    message: "Install MiKTeX or TeX Live to export PDFs",
    detail:
      "Editing, saving and JSON/LaTeX exports work now. PDF export needs a local pdfLaTeX installation. After installing, restart Atelier CV. If it is installed in another location, choose pdflatex.exe.",
    buttons: ["Continue editing", "Get MiKTeX", "Choose pdflatex.exe…"],
    defaultId: 0,
    cancelId: 0,
  });
  if (result.response === 1)
    await shell.openExternal("https://miktex.org/download");
  if (result.response === 2) {
    const selected = await dialog.showOpenDialog(window, {
      title: "Choose pdflatex.exe",
      properties: ["openFile"],
      filters: [{ name: "pdfLaTeX", extensions: ["exe"] }],
    });
    if (selected.canceled) return;
    const executable = selected.filePaths[0];
    if (path.basename(executable).toLowerCase() !== "pdflatex.exe") {
      await dialog.showMessageBox(window, {
        type: "error",
        message: "Choose the program named pdflatex.exe.",
      });
      return;
    }
    await fs.mkdir(app.getPath("userData"), { recursive: true });
    await fs.writeFile(
      path.join(app.getPath("userData"), "preferences.json"),
      JSON.stringify({ pdfLatex: executable }),
    );
    await dialog.showMessageBox(window, {
      type: "info",
      message: "LaTeX location saved",
      detail: "Restart Atelier CV to use this installation.",
    });
  }
}

function installIpc() {
  ipcMain.handle("atelier:ai-get", async (event) => {
    trusted(event);
    return aiSettings.get();
  });
  ipcMain.handle("atelier:ai-save", async (event, input) => {
    trusted(event);
    const result = await aiSettings.save(input);
    await applyAIEnvironment(await aiSettings.environment());
    return result;
  });
  ipcMain.handle("atelier:ai-test", async (event, input) => {
    trusted(event);
    return aiSettings.test(input);
  });
  ipcMain.handle("atelier:ai-models", async (event, input) => {
    trusted(event);
    return aiSettings.models(input);
  });
  ipcMain.handle("atelier:storage", async (event, payload) => {
    trusted(event);
    if (!payload || typeof payload.operation !== "string")
      throw Error("Invalid workspace request.");
    return storage.request(payload.operation, payload.args);
  });
  ipcMain.handle("atelier:copy-text", (event, text) => {
    trusted(event);
    if (typeof text !== "string" || text.length > 2_000_000)
      throw Error("Invalid clipboard content.");
    clipboard.writeText(text);
    return true;
  });
  ipcMain.handle("atelier:save-file", async (event, file) => {
    trusted(event);
    if (!file || typeof file.name !== "string" || typeof file.mime !== "string")
      throw Error("Invalid export request.");
    const bytes =
      file.bytes instanceof ArrayBuffer
        ? Buffer.from(file.bytes)
        : ArrayBuffer.isView(file.bytes)
          ? Buffer.from(
              file.bytes.buffer,
              file.bytes.byteOffset,
              file.bytes.byteLength,
            )
          : null;
    if (!bytes || bytes.length > 32 * 1024 * 1024)
      throw Error("Export exceeds 32 MB.");
    const types = {
      "application/pdf": { name: "PDF document", extensions: ["pdf"] },
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        {
          name: "Word document",
          extensions: ["docx"],
        },
      "application/json": { name: "Atelier CV project", extensions: ["json"] },
      "application/zip": { name: "LaTeX source package", extensions: ["zip"] },
      "application/x-tex": { name: "LaTeX source", extensions: ["tex"] },
    };
    const filter = types[file.mime];
    if (!filter) throw Error("Unsupported export format.");
    const name = file.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").slice(0, 160);
    const selected = await dialog.showSaveDialog(window, {
      title: "Save resume export",
      defaultPath: path.join(app.getPath("documents"), name),
      filters: [filter],
      properties: ["createDirectory", "showOverwriteConfirmation"],
    });
    if (selected.canceled || !selected.filePath) return { canceled: true };
    await fs.writeFile(selected.filePath, bytes);
    return { canceled: false, path: selected.filePath };
  });
  ipcMain.handle("atelier:close-ready", (event, result) => {
    trusted(event);
    if (flushPending && result?.nonce === flushPending.nonce) {
      flushPending.resolve(result);
      flushPending = null;
    }
    return true;
  });
}

async function applyAIEnvironment(config) {
  if (!webProcess || !editorReady)
    throw Error(
      "AI settings were saved. Wait for the editor to finish opening, then save again.",
    );
  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      aiAcks.delete(requestId);
      reject(
        Error(
          "Settings were saved, but the AI service did not confirm them. Restart Atelier CV.",
        ),
      );
    }, 6000);
    aiAcks.set(requestId, () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      webProcess.postMessage({ type: "ai-config", requestId, config });
    } catch {
      clearTimeout(timer);
      aiAcks.delete(requestId);
      reject(Error("The AI service could not be updated. Restart Atelier CV."));
    }
  });
}

async function flushRenderer() {
  if (
    !origin ||
    !window ||
    window.isDestroyed() ||
    new URL(window.webContents.getURL()).origin !== origin
  )
    return { ok: true };
  return new Promise((resolve) => {
    const nonce = crypto.randomUUID();
    const timeout = setTimeout(() => {
      if (flushPending?.nonce === nonce) {
        flushPending = null;
        resolve({
          ok: false,
          error: "The editor did not confirm its last save.",
        });
      }
    }, 4000);
    flushPending = {
      nonce,
      resolve: (result) => {
        clearTimeout(timeout);
        resolve(result);
      },
    };
    window.webContents.send("atelier:prepare-close", nonce);
  });
}
async function stopServices() {
  if (servicesStopping) return;
  servicesStopping = true;
  try {
    webProcess?.kill();
  } catch {}
  if (workerProcess?.pid) {
    const pid = String(workerProcess.pid);
    if (process.platform === "win32")
      await new Promise((resolve) =>
        execFile(
          "taskkill.exe",
          ["/PID", pid, "/T", "/F"],
          { windowsHide: true },
          () => resolve(),
        ),
      );
    else workerProcess.kill("SIGTERM");
  }
}
async function closeApp() {
  if (closeRequested || closing) return;
  closeRequested = true;
  const saved = await flushRenderer();
  if (!saved.ok) {
    const choice = await dialog.showMessageBox(window, {
      type: "warning",
      title: "Save before closing",
      message: "The last change could not be confirmed saved",
      detail: saved.error ?? "Try saving a project backup before closing.",
      buttons: ["Keep editing", "Close anyway"],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice.response === 0) {
      closeRequested = false;
      return;
    }
  }
  closing = true;
  await stopServices();
  window?.destroy();
  app.quit();
}

async function start() {
  app.on("second-instance", () => {
    if (window) {
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    }
  });
  app.on("before-quit", (event) => {
    if (!closing) {
      event.preventDefault();
      void closeApp();
    }
  });
  app.on("window-all-closed", () => {
    if (!closing) void closeApp();
  });
  await app.whenReady();
  storage = createStorage(app.getPath("userData"));
  aiSettings = createAISettings({
    userData: app.getPath("userData"),
    safeStorage,
  });
  const area = screen.getPrimaryDisplay().workAreaSize;
  window = new BrowserWindow({
    width: Math.min(1540, area.width - 32),
    height: Math.min(1000, area.height - 32),
    minWidth: 1000,
    minHeight: 650,
    title: "Atelier CV",
    backgroundColor: "#f6f8fb",
    icon: path.join(__dirname, "icon.png"),
    show: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });
  window.on("close", (event) => {
    if (!closing) {
      event.preventDefault();
      void closeApp();
    }
  });
  window.webContents.on("page-title-updated", (event) => {
    event.preventDefault();
    window.setTitle("Atelier CV");
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    const target = safeExternal(url);
    if (target && new URL(target).origin !== origin)
      void shell.openExternal(target);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (!origin || new URL(url).origin !== origin) event.preventDefault();
  });
  const session = window.webContents.session;
  session.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  );
  session.setPermissionCheckHandler(() => false);
  session.webRequest.onHeadersReceived((details, callback) => {
    if (origin && details.url.startsWith(origin + "/"))
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          "Content-Security-Policy": [
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'self'",
          ],
        },
      });
    else callback({});
  });
  installMenu();
  installIpc();
  try {
    await window.loadFile(path.join(__dirname, "loading.html"));
    if (closing) return;
    await fs.access(path.join(serverDir, "server.js"));
    await fs.access(workerExe);
    if (closing) return;
    const workerPort = await freePort(),
      serverPort = await freePort();
    origin = `http://127.0.0.1:${serverPort}`;
    let initialAI = {
      AI_BASE_URL: "",
      AI_MODEL: "",
      AI_API_KEY: "",
      AI_PROVIDER: "local",
    };
    try {
      initialAI = await aiSettings.environment();
    } catch {
      /* AI settings never block manual editing. The settings dialog reports recovery errors. */
    }
    const env = {
      ...process.env,
      ...initialAI,
      ATELIER_DESKTOP: "1",
      WORKER_URL: `http://127.0.0.1:${workerPort}`,
      WORKER_TOKEN: token,
      PDFLATEX_BIN: await pdfLatex(),
      PYTHONDONTWRITEBYTECODE: "1",
    };
    if (closing) return;
    workerProcess = spawn(workerExe, ["--port", String(workerPort)], {
      cwd: path.dirname(workerExe),
      env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    workerProcess.on("error", (error) => {
      if (!closing && !editorReady)
        startupFailure = Error(
          `The document tool could not start: ${error.message}`,
        );
    });
    workerProcess.on("exit", (code) => {
      if (!closing && !editorReady)
        startupFailure = Error(
          `The document tool stopped during startup (code ${code}).`,
        );
    });
    workerProcess.stdout?.resume();
    workerProcess.stderr?.resume();
    await waitReady(`${env.WORKER_URL}/health`);
    if (closing) return;
    webProcess = utilityProcess.fork(path.join(__dirname, "server.cjs"), [], {
      cwd: serverDir,
      env: {
        ...env,
        NODE_ENV: "production",
        NEXT_TELEMETRY_DISABLED: "1",
        HOSTNAME: "127.0.0.1",
        PORT: String(serverPort),
        ATELIER_SERVER_DIR: serverDir,
      },
      execArgv: ["--max-old-space-size=512"],
      stdio: "pipe",
      serviceName: "Atelier CV editor",
    });
    webProcess.on("exit", (code) => {
      if (!closing && !editorReady)
        startupFailure = Error(
          `The bundled editor stopped during startup (code ${code}). Reinstall Atelier CV.`,
        );
    });
    webProcess.on("message", (message) => {
      if (message?.type === "ai-config-applied") {
        const acknowledge = aiAcks.get(message.requestId);
        if (acknowledge) {
          aiAcks.delete(message.requestId);
          acknowledge();
        }
      }
    });
    webProcess.stdout?.resume();
    webProcess.stderr?.resume();
    await waitReady(`${origin}/api/health`);
    if (!closing) {
      await window.loadURL(origin);
      editorReady = true;
    }
    if (!closing) {
      const status = await fetch(`${origin}/api/health`).then((r) => r.json());
      if (!status.compiler) void showToolchain();
    }
  } catch (error) {
    if (closing || !window || window.isDestroyed()) {
      await stopServices();
      return;
    }
    await dialog.showMessageBox(window, {
      type: "error",
      title: "Atelier CV could not start",
      message: "The desktop editor could not start its local tools.",
      detail:
        (error instanceof Error ? error.message : String(error)) +
        "\n\nReinstall the application. For a development checkout, run npm run desktop:prepare first.",
      buttons: ["Close"],
    });
    closing = true;
    await stopServices();
    app.quit();
  }
}
