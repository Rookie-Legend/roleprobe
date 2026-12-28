import { z } from "zod";
import { getDb } from "@/lib/db";
import { parseEnv } from "@/lib/env";
import { encryptToken, loadKey } from "@/lib/security/token-crypto";

const text = z.string().trim().min(1).max(100);

const token = z
  .string()
  .trim()
  .transform((value) => value.replace(/^Bearer\s+/i, ""))
  // Visible characters only, so a token can never add another header to a request.
  .refine((value) => /^[\x21-\x7e]{1,8192}$/.test(value), "The token contains spaces or unusual characters.");

export const identitySchema = z.strictObject({
  name: text,
  role: text,
  token,
  expiredToken: token.optional(),
  resources: z.array(z.strictObject({ type: text, id: text })).max(100).default([]),
});

/** Saves a test user with its tokens encrypted. Never returns the tokens. */
export async function createIdentity(projectId: string, input: z.output<typeof identitySchema>): Promise<string> {
  const key = loadKey(parseEnv(process.env).TOKEN_KEY_FILE);
  const identity = await getDb().identity.create({
    data: {
      projectId,
      name: input.name,
      role: input.role,
      encryptedToken: encryptToken(input.token, key),
      encryptedExpiredToken: input.expiredToken ? encryptToken(input.expiredToken, key) : null,
      ownedResources: {
        createMany: {
          data: input.resources.map(({ type, id }) => ({ resourceType: type, resourceId: id })),
          skipDuplicates: true,
        },
      },
    },
    select: { id: true },
  });
  return identity.id;
}
