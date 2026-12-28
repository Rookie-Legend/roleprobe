import { execFileSync } from "node:child_process";

/** Creates the test database if needed and brings its tables up to date, once per test run. */
export default function setup(): void {
  execFileSync("npx", ["prisma", "migrate", "deploy"], { env: process.env, stdio: ["ignore", "ignore", "inherit"] });
}
