import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Emits a small self-contained server, which keeps the Docker image lean.
  output: "standalone",
};

export default nextConfig;
