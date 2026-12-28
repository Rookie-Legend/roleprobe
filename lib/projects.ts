import { z } from "zod";
import { getDb } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { parseOpenApi } from "@/lib/openapi/parse";

const baseUrlSchema = z
  .url({ protocol: /^https?$/, error: "Enter a base URL that starts with http:// or https://." })
  .refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password && !url.search && !url.hash;
  }, "The base URL cannot contain a login, a query or a fragment.")
  .transform((value) => value.replace(/\/+$/, ""));

export const projectSchema = z.strictObject({
  name: z.string().trim().min(1, "Enter a project name.").max(100),
  baseUrl: baseUrlSchema,
  spec: z.string().min(1, "Choose an OpenAPI file."),
});

/** Saves a project and its endpoints together. Throws OpenApiError if the file is unusable. */
export async function createProject(input: z.infer<typeof projectSchema>): Promise<string> {
  const { document, endpoints } = parseOpenApi(input.spec);
  const project = await getDb().project.create({
    data: {
      name: input.name,
      baseUrl: input.baseUrl,
      openApiSpec: document as Prisma.InputJsonObject,
      endpoints: {
        createMany: { data: endpoints.map(({ method, path, summary }) => ({ method, path, summary })) },
      },
    },
    select: { id: true },
  });
  return project.id;
}
