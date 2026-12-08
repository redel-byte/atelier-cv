import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseSeed } from "@/lib/seed";
import Studio from "@/components/Studio";
export const dynamic = "force-dynamic";
export default async function Home() {
  const source = await readFile(
    path.join(process.cwd(), "fixtures/example_resume.tex"),
    "utf8",
  );
  const seed = parseSeed(source);
  seed.id = "example-resume";
  seed.metadata.title = `${seed.header.name.text} — CV exemple`;
  return <Studio seed={seed} />;
}
