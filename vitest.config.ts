import "dotenv/config";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests get their own database next to the real one, so they never touch your projects.
const url = new URL(process.env.DATABASE_URL ?? "postgresql://roleprobe:roleprobe@localhost:5432/roleprobe");
url.pathname += "_test";
process.env.DATABASE_URL = url.href;

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: { DATABASE_URL: url.href },
    globalSetup: "tests/helpers/database.ts",
  },
});
