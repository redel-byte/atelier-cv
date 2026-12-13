import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseSeed } from "../src/lib/seed";

type Storage = {
  root: string;
  request: (
    operation: string,
    args?: Record<string, unknown>,
  ) => Promise<unknown>;
};
const { createStorage } = createRequire(import.meta.url)(
  "../desktop/storage.cjs",
) as {
  createStorage: (userData: string) => Storage;
};

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6Z8sAAAAASUVORK5CYII=";
let temporary = "";
let storage: Storage;
const document = (id = "resume-one", title = "Example resume") => {
  const doc = parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
  doc.id = id;
  doc.metadata.title = title;
  return doc;
};

beforeEach(async () => {
  temporary = await mkdtemp(path.join(os.tmpdir(), "atelier-storage-test-"));
  storage = createStorage(path.join(temporary, "application-data"));
});
afterEach(async () => {
  // Tests may delete only their own newly allocated temporary directory.
  const resolved = path.resolve(temporary);
  if (
    !resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) ||
    !path.basename(resolved).startsWith("atelier-storage-test-")
  )
    throw Error("Unsafe test cleanup target.");
  await rm(resolved, { recursive: true, force: true });
});

describe("Windows desktop document storage", () => {
  it("persists a public GitHub profile and source preference without saving other fields", async () => {
    expect(await storage.request("loadGitHubPreferences")).toBeNull();
    const preferences = { profile: "fictional-candidate", preferMcp: true };
    await storage.request("saveGitHubPreferences", {
      preferences: { ...preferences, token: "test-only-field" },
    });
    const reopened = createStorage(path.join(temporary, "application-data"));
    expect(await reopened.request("loadGitHubPreferences")).toEqual(
      preferences,
    );
    expect(
      JSON.parse(
        await readFile(
          path.join(storage.root, "github-preferences.json"),
          "utf8",
        ),
      ),
    ).toEqual(preferences);
    await expect(
      storage.request("saveGitHubPreferences", {
        preferences: {
          profile: "https://example.test/private?token=example",
          preferMcp: true,
        },
      }),
    ).rejects.toThrow("Invalid GitHub integration preferences");
    await reopened.request("clearLocalData");
    expect(await storage.request("loadGitHubPreferences")).toBeNull();
  });

  it("starts empty, stores independent documents, and reopens the last saved one", async () => {
    expect(await storage.request("loadActive")).toBeNull();
    expect(await storage.request("listDocuments")).toEqual([]);
    const first = document();
    const second = document("resume-two", "A separate tailored variant");
    await storage.request("saveDocument", { document: first });
    await storage.request("saveDocument", { document: second });
    expect(await storage.request("loadActive")).toEqual(second);
    expect(await storage.request("listDocuments")).toEqual(
      expect.arrayContaining([first, second]),
    );
    expect(
      JSON.parse(
        await readFile(
          path.join(storage.root, "documents", `${first.id}.json`),
          "utf8",
        ),
      ),
    ).toEqual(first);
  });

  it("serializes overlapping saves so the latest document is durable without leftover temporary files", async () => {
    const versions = Array.from({ length: 20 }, (_, i) =>
      document("same-resume", `Draft ${i}`),
    );
    await Promise.all(
      versions.map((doc) => storage.request("saveDocument", { document: doc })),
    );
    expect(await storage.request("loadActive")).toEqual(versions.at(-1));
    expect(await storage.request("listDocuments")).toEqual([versions.at(-1)]);
    expect(await readdir(path.join(storage.root, "documents"))).toEqual([
      "same-resume.json",
    ]);
    expect(
      (await readdir(storage.root)).filter((name) => name.endsWith(".tmp")),
    ).toEqual([]);
  });

  it("preserves named versions independently and filters them by document", async () => {
    const original = document();
    const checkpoint = {
      id: "version-one",
      documentId: original.id,
      name: "Before tailoring",
      createdAt: "2026-11-19T10:00:00.000Z",
      document: original,
    };
    const unrelated = {
      ...checkpoint,
      id: "version-other",
      documentId: "different-resume",
      document: document("different-resume"),
    };
    await storage.request("saveSnapshot", { snapshot: checkpoint });
    await storage.request("saveSnapshot", { snapshot: unrelated });
    await storage.request("saveDocument", {
      document: document(original.id, "Changed later"),
    });
    expect(await storage.request("listSnapshots", { id: original.id })).toEqual(
      [checkpoint],
    );
    expect(
      await storage.request("listSnapshots", { id: "unknown-resume" }),
    ).toEqual([]);
    expect(
      ((await storage.request("loadActive")) as ReturnType<typeof document>)
        .metadata.title,
    ).toBe("Changed later");
  });

  it("stores photo bytes separately from documents and retrieves missing assets as null", async () => {
    const asset = { id: "photo-one", mime: "image/png", data: PNG };
    expect(await storage.request("getAsset", { id: asset.id })).toBeNull();
    await storage.request("putAsset", { asset });
    expect(await storage.request("getAsset", { id: asset.id })).toEqual(asset);
    const doc = document();
    doc.assets = [{ id: asset.id, name: "example.png", mime: "image/png" }];
    doc.header.photoAssetId = asset.id;
    await storage.request("saveDocument", { document: doc });
    const onDisk = await readFile(
      path.join(storage.root, "documents", `${doc.id}.json`),
      "utf8",
    );
    expect(onDisk).not.toContain(PNG);
    expect(await storage.request("getAsset", { id: asset.id })).toEqual(asset);
  });

  it("rejects traversal IDs and tampered active pointers without reading sibling files", async () => {
    for (const id of [
      "../outside",
      "..\\outside",
      "nested/id",
      "nested\\id",
      "C:\\outside",
      "bad:name",
      'quote"id',
    ]) {
      await expect(storage.request("getAsset", { id })).rejects.toThrow();
      await expect(
        storage.request("saveDocument", { document: document(id) }),
      ).rejects.toThrow();
      await expect(storage.request("listSnapshots", { id })).rejects.toThrow();
    }
    await mkdir(storage.root, { recursive: true });
    await writeFile(
      path.join(storage.root, "active.json"),
      JSON.stringify({ id: "../outside" }),
    );
    expect(await storage.request("loadActive")).toBeNull();
    await expect(
      storage.request("arbitrary-operation", { path: "../outside" }),
    ).rejects.toThrow("Unsupported workspace operation");
  });

  it("clears only application-owned records while preserving sibling data and unrelated files", async () => {
    const sibling = path.join(temporary, "application-data", "settings.txt");
    const external = path.join(temporary, "unrelated-file.json");
    const ownUnrelated = path.join(storage.root, "keep.txt");
    await storage.request("saveDocument", { document: document() });
    await storage.request("putAsset", {
      asset: { id: "photo-one", mime: "image/png", data: PNG },
    });
    await storage.request("saveSnapshot", {
      snapshot: {
        id: "snapshot-one",
        documentId: "resume-one",
        name: "Version",
        document: document(),
      },
    });
    await writeFile(sibling, "application setting");
    await writeFile(external, "unrelated sibling data");
    await writeFile(ownUnrelated, "not a managed record");
    await storage.request("clearLocalData");
    expect(await storage.request("loadActive")).toBeNull();
    expect(await storage.request("listDocuments")).toEqual([]);
    expect(
      await storage.request("listSnapshots", { id: "resume-one" }),
    ).toEqual([]);
    expect(await storage.request("getAsset", { id: "photo-one" })).toBeNull();
    expect(await readFile(sibling, "utf8")).toBe("application setting");
    expect(await readFile(external, "utf8")).toBe("unrelated sibling data");
    expect(await readFile(ownUnrelated, "utf8")).toBe("not a managed record");
  });

  it.each([
    { id: "photo", mime: "image/svg+xml", data: PNG },
    { id: "../outside", mime: "image/png", data: PNG },
    { id: "photo", mime: "image/png", data: 123 },
    { id: "photo", mime: "image/png", data: "data:image/png;base64," + PNG },
    { id: "photo", mime: "image/png", data: "not base64!" },
    { id: "photo", mime: "image/png", data: "" },
    { id: "photo", mime: "image/png", data: "A" },
    { id: "photo", mime: "image/png", data: "YWJj" },
    { id: "photo", mime: "image/jpeg", data: PNG },
  ])("rejects invalid native photo payload %#", async (asset) => {
    await expect(storage.request("putAsset", { asset })).rejects.toThrow(/photo/i);
  });

  it("rejects oversized photo data and invalid document/snapshot envelopes", async () => {
    await expect(
      storage.request("putAsset", {
        asset: { id: "photo", mime: "image/png", data: "A".repeat(8_500_001) },
      }),
    ).rejects.toThrow("Invalid photo asset");
    await expect(
      storage.request("saveDocument", {
        document: { ...document(), schemaVersion: 999 },
      }),
    ).rejects.toThrow("Invalid resume document");
    await expect(
      storage.request("saveSnapshot", {
        snapshot: {
          id: "valid",
          documentId: "../outside",
          name: "Unsafe",
          document: document(),
        },
      }),
    ).rejects.toThrow("Invalid named version");
  });
});
