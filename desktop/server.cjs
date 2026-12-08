// This runs in Electron's Node utility process; Node.js is bundled with the app.
const path = require("node:path");
const directory = process.env.ATELIER_SERVER_DIR;
if (!directory) throw Error("The desktop server directory is missing.");
process.chdir(directory);
process.env.NODE_ENV = "production";
process.parentPort?.on("message", (event) => {
  const message = event.data;
  if (message?.type !== "ai-config" || typeof message.requestId !== "string")
    return;
  const config = message.config;
  if (
    !config ||
    ["AI_BASE_URL", "AI_MODEL", "AI_API_KEY", "AI_PROVIDER"].some(
      (key) => typeof config[key] !== "string",
    )
  )
    return;
  for (const key of ["AI_BASE_URL", "AI_MODEL", "AI_API_KEY", "AI_PROVIDER"])
    process.env[key] = config[key];
  process.parentPort.postMessage({
    type: "ai-config-applied",
    requestId: message.requestId,
  });
});
require(path.join(directory, "server.js"));
