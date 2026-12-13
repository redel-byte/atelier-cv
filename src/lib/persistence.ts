import { openDB } from "idb";
import type { ResumeDocument, AssetPayload } from "./schema";

const db = () =>
  openDB("atelier-cv", 1, {
    upgrade(d) {
      d.createObjectStore("documents", { keyPath: "id" });
      d.createObjectStore("assets", { keyPath: "id" });
      d.createObjectStore("snapshots", { keyPath: "id" });
      d.createObjectStore("settings");
    },
  });
const desktop = () =>
  typeof window !== "undefined" ? window.atelierDesktop : undefined;
export type Snapshot = {
  id: string;
  documentId: string;
  name: string;
  createdAt: string;
  document: ResumeDocument;
};
export type GitHubPreferences = { profile: string; preferMcp: boolean };

export async function loadGitHubPreferences(): Promise<GitHubPreferences | null> {
  const bridge = desktop();
  const saved = bridge
    ? await bridge.storage("loadGitHubPreferences")
    : await (await db()).get("settings", "github-preferences");
  return (saved as GitHubPreferences | undefined) ?? null;
}

export async function saveGitHubPreferences(preferences: GitHubPreferences) {
  const bridge = desktop();
  if (bridge) {
    await bridge.storage("saveGitHubPreferences", { preferences });
    return;
  }
  await (await db()).put("settings", preferences, "github-preferences");
}
export async function saveDocument(document: ResumeDocument) {
  if (desktop()) {
    await desktop()!.storage("saveDocument", { document });
    return;
  }
  const d = await db();
  const tx = d.transaction(["documents", "settings"], "readwrite");
  await tx.objectStore("documents").put(document);
  await tx.objectStore("settings").put(document.id, "active");
  await tx.done;
}
export async function loadActive() {
  if (desktop())
    return (await desktop()!.storage("loadActive")) as
      ResumeDocument | undefined;
  const d = await db();
  const id = await d.get("settings", "active");
  return id
    ? (d.get("documents", id) as Promise<ResumeDocument | undefined>)
    : undefined;
}
export async function listDocuments(): Promise<ResumeDocument[]> {
  if (desktop())
    return (
      (await desktop()!.storage("listDocuments")) as ResumeDocument[]
    ).sort((a, b) => b.metadata.updatedAt.localeCompare(a.metadata.updatedAt));
  return (await (await db()).getAll("documents")).sort(
    (a: ResumeDocument, b: ResumeDocument) =>
      b.metadata.updatedAt.localeCompare(a.metadata.updatedAt),
  );
}
export async function putAsset(asset: AssetPayload) {
  if (desktop()) {
    await desktop()!.storage("putAsset", { asset });
    return;
  }
  await (await db()).put("assets", asset);
}
export async function getAsset(id: string): Promise<AssetPayload | undefined> {
  if (desktop())
    return (await desktop()!.storage("getAsset", { id })) as
      AssetPayload | undefined;
  return (await db()).get("assets", id);
}
export async function documentAssets(
  doc: ResumeDocument,
): Promise<AssetPayload[]> {
  const all = await Promise.all(doc.assets.map((a) => getAsset(a.id)));
  return all.filter((a): a is AssetPayload => !!a);
}
export async function saveSnapshot(snapshot: Snapshot) {
  if (desktop()) {
    await desktop()!.storage("saveSnapshot", { snapshot });
    return;
  }
  await (await db()).put("snapshots", snapshot);
}
export async function listSnapshots(id: string): Promise<Snapshot[]> {
  if (desktop())
    return (
      (await desktop()!.storage("listSnapshots", { id })) as Snapshot[]
    ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (await (await db()).getAll("snapshots"))
    .filter((s: Snapshot) => s.documentId === id)
    .sort((a: Snapshot, b: Snapshot) => b.createdAt.localeCompare(a.createdAt));
}
export async function clearLocalData() {
  if (desktop()) {
    await desktop()!.storage("clearLocalData");
    return;
  }
  const d = await db();
  const tx = d.transaction(
    ["documents", "assets", "snapshots", "settings"],
    "readwrite",
  );
  await Promise.all(
    ["documents", "assets", "snapshots", "settings"].map((n) =>
      tx.objectStore(n).clear(),
    ),
  );
  await tx.done;
}
