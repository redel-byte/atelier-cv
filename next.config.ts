import type { NextConfig } from "next";
const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: [],
  turbopack: { root: process.cwd() },
  experimental: { proxyClientMaxBodySize: "18mb", cpus: 2 },
};
export default config;
