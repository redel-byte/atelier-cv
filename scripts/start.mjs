import { createRequire } from "node:module";
for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
process.env.HOSTNAME ??= "127.0.0.1";
process.env.NODE_ENV = "production";
const require = createRequire(import.meta.url);
require("../.next/standalone/server.js");
