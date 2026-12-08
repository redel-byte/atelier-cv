const fs = require("node:fs/promises");
const path = require("node:path");

// electron-builder intentionally filters node_modules from generic resource
// globs. The traced Next server needs its own real, relocatable dependencies.
module.exports = async function afterPack(context) {
  const editor = path.join(context.appOutDir, "resources", "editor");
  const source = path.resolve(__dirname, "../.next/standalone/node_modules");
  await fs.cp(source, path.join(editor, "node_modules"), {
    recursive: true,
    dereference: true,
  });
  await Promise.all([
    fs.access(path.join(editor, "node_modules/next/package.json")),
    fs.access(path.join(editor, "fixtures/example_resume.tex")),
    fs.access(
      path.join(context.appOutDir, "resources/worker/atelier-worker.exe"),
    ),
  ]);
  const fixtures = await fs.readdir(path.join(editor, "fixtures"));
  if (fixtures.some((name) => name !== "example_resume.tex"))
    throw Error(
      "A private or unexpected fixture was found in the desktop package.",
    );
  console.log(
    "Verified packaged Next dependencies, frozen worker and fictional-only starter.",
  );
};
