import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";

// Next traces server code; static resources and the fictional runtime seed must
// accompany it for both npm start and the self-hosted container image.
const output = path.resolve(".next/standalone");
await mkdir(path.join(output, "fixtures"), { recursive: true });
// A previous build may have included the owner's original starter. It is a
// private regression fixture and never belongs in a redistributable package.
await rm(path.join(output, "fixtures/default_resume.tex"), { force: true });
await Promise.all([
  cp("public", path.join(output, "public"), { recursive: true }),
  cp(".next/static", path.join(output, ".next/static"), { recursive: true }),
  cp(
    "fixtures/example_resume.tex",
    path.join(output, "fixtures/example_resume.tex"),
  ),
]);
console.log(
  "Packaged standalone server, local fonts, PDF worker and starter fixture.",
);
