const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const validId = (id) =>
  typeof id === "string" && /^[a-zA-Z0-9_-]{1,150}$/.test(id);
const folders = {
  documents: "documents",
  assets: "assets",
  snapshots: "snapshots",
};
const validGitHubPreferences = (value) =>
  typeof value?.profile === "string" &&
  value.profile === value.profile.trim() &&
  /^(?:[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?)?$/i.test(value.profile) &&
  typeof value.preferMcp === "boolean";

function createStorage(userData) {
  const root = path.resolve(userData, "workspace");
  const pending = new Map();
  async function read(file) {
    try {
      return JSON.parse(await fs.readFile(file, "utf8"));
    } catch (e) {
      if (e.code === "ENOENT") return undefined;
      throw e;
    }
  }
  function location(folder, id) {
    if (!folders[folder] || !validId(id))
      throw Error("Invalid workspace record.");
    return path.join(root, folder, `${id}.json`);
  }
  async function write(file, value) {
    const serialized = JSON.stringify(value);
    if (Buffer.byteLength(serialized) > 16 * 1024 * 1024)
      throw Error("This workspace record exceeds 16 MB.");
    const previous = pending.get(file) ?? Promise.resolve();
    const task = previous
      .catch(() => {})
      .then(async () => {
        await fs.mkdir(path.dirname(file), { recursive: true });
        const temporary = `${file}.${crypto.randomUUID()}.tmp`;
        try {
          await fs.writeFile(temporary, serialized, {
            encoding: "utf8",
            mode: 0o600,
          });
          await fs.rename(temporary, file);
        } finally {
          await fs.rm(temporary, { force: true });
        }
      });
    pending.set(file, task);
    try {
      await task;
    } finally {
      if (pending.get(file) === task) pending.delete(file);
    }
  }
  async function list(folder) {
    const directory = path.join(root, folder);
    let names;
    try {
      names = await fs.readdir(directory);
    } catch (e) {
      if (e.code === "ENOENT") return [];
      throw e;
    }
    const values = await Promise.all(
      names
        .filter((n) => n.endsWith(".json") && validId(n.slice(0, -5)))
        .map((n) => read(path.join(directory, n))),
    );
    return values.filter(Boolean);
  }
  return {
    root,
    async request(operation, args = {}) {
      switch (operation) {
        case "saveDocument": {
          const doc = args.document;
          if (
            !doc ||
            doc.schemaVersion !== 1 ||
            !validId(doc.id) ||
            !Array.isArray(doc.sections) ||
            !doc.header ||
            !doc.metadata
          )
            throw Error("Invalid resume document.");
          await write(location("documents", doc.id), doc);
          await write(path.join(root, "active.json"), { id: doc.id });
          return null;
        }
        case "loadActive": {
          const active = await read(path.join(root, "active.json"));
          return active && validId(active.id)
            ? ((await read(location("documents", active.id))) ?? null)
            : null;
        }
        case "listDocuments":
          return list("documents");
        case "loadGitHubPreferences": {
          const saved = await read(path.join(root, "github-preferences.json"));
          return validGitHubPreferences(saved)
            ? { profile: saved.profile, preferMcp: saved.preferMcp }
            : null;
        }
        case "saveGitHubPreferences": {
          const { preferences } = args;
          if (!validGitHubPreferences(preferences))
            throw Error("Invalid GitHub integration preferences.");
          const { profile, preferMcp } = preferences;
          await write(path.join(root, "github-preferences.json"), {
            profile,
            preferMcp,
          });
          return null;
        }
        case "putAsset": {
          const a = args.asset;
          if (
            !a ||
            !validId(a.id) ||
            !["image/png", "image/jpeg"].includes(a.mime) ||
            typeof a.data !== "string" ||
            a.data.length > 8_500_000 ||
            !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
              a.data,
            )
          )
            throw Error("Invalid photo asset.");
          const raw = Buffer.from(a.data, "base64");
          const png =
            raw.length >= 8 &&
            raw
              .subarray(0, 8)
              .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
          const jpeg =
            raw.length >= 4 &&
            raw[0] === 255 &&
            raw[1] === 216 &&
            raw[2] === 255;
          if (
            raw.length > 6 * 1024 * 1024 ||
            (a.mime === "image/png" ? !png : !jpeg)
          )
            throw Error("Photo bytes do not match a valid PNG or JPEG.");
          await write(location("assets", a.id), a);
          return null;
        }
        case "getAsset":
          return (await read(location("assets", args.id))) ?? null;
        case "saveSnapshot": {
          const s = args.snapshot;
          if (
            !s ||
            !validId(s.id) ||
            !validId(s.documentId) ||
            s.document?.schemaVersion !== 1 ||
            typeof s.name !== "string" ||
            s.name.length > 300
          )
            throw Error("Invalid named version.");
          await write(location("snapshots", s.id), s);
          return null;
        }
        case "listSnapshots":
          if (!validId(args.id)) throw Error("Invalid document ID.");
          return (await list("snapshots")).filter(
            (s) => s.documentId === args.id,
          );
        case "clearLocalData": {
          await Promise.allSettled([...pending.values()]);
          for (const folder of Object.values(folders)) {
            const target = path.resolve(root, folder);
            if (!target.startsWith(root + path.sep) || target === root)
              throw Error("Invalid workspace cleanup target.");
            await fs.rm(target, { recursive: true, force: true });
          }
          await fs.rm(path.join(root, "active.json"), { force: true });
          await fs.rm(path.join(root, "github-preferences.json"), {
            force: true,
          });
          return null;
        }
        default:
          throw Error("Unsupported workspace operation.");
      }
    },
  };
}
module.exports = { createStorage, validId };
