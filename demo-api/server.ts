import { createApp } from "./app.ts";
import { readMode, readSecret } from "./config.ts";

const mode = readMode();
const port = Number(process.env.DEMO_PORT ?? 4000);
const host = process.env.DEMO_HOST ?? "127.0.0.1";

const server = createApp(mode, readSecret());
server.listen(port, host, () => {
  console.log(`Demo HR API (${mode} mode) listening on ${host}:${port}`);
});

process.on("SIGTERM", () => server.close());
