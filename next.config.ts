import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Emits a small self-contained server, which keeps the Docker image lean.
  output: "standalone",
  // Stops `next dev` from adding an AGENTS.md file to the repo.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
