import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,
  // better-sqlite3 ships a native addon (build/Release/better_sqlite3.node).
  // Keeping it external prevents Next/Turbopack from bundling it into the
  // serverless function, which would break the native binding at runtime.
  serverExternalPackages: ["better-sqlite3"],
};

export default nextConfig;
