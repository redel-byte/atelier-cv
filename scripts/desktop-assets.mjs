import { mkdir, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import sharp from "sharp";
await mkdir("desktop", { recursive: true });
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><rect width="256" height="256" rx="54" fill="#173B5E"/><path d="M159 103c-11-19-60-17-70 9-12 33 4 65 31 65 17 0 29-8 37-20v20h29V80h-28v76c-9 13-24 13-32 5-10-10-9-35 0-45 10-11 24-10 33 0" fill="white"/><path d="M139 204c29 4 50-2 70-17" fill="none" stroke="#94B4DB" stroke-width="11" stroke-linecap="round"/></svg>`;
await writeFile("desktop/icon.svg", svg);
await sharp(Buffer.from(svg)).png().toFile("desktop/icon.png");
const python =
  process.env.PYTHON_BIN ??
  (process.platform === "win32" ? "python" : "python3");
const result = spawnSync(
  python,
  [
    "-c",
    "from PIL import Image; Image.open('desktop/icon.png').save('desktop/icon.ico',format='ICO',sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])",
  ],
  { stdio: "inherit", windowsHide: true },
);
if (result.status !== 0)
  throw Error("Could not create the Windows application icon.");
