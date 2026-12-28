import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // `prisma generate` never connects, so it must work without a URL (CI, Docker build).
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
