import { createDemoProject } from "./demo-project.ts";

const id = await createDemoProject("Demo HR API (ready to scan)");
console.log(`Open http://localhost:3000/projects/${id} and choose "Run scan".`);
