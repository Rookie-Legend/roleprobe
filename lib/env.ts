import { z } from "zod";
import { parseAllowlist } from "@/lib/security/allowlist";

const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** Hosts that may be scanned. The default is the demo API only. */
  SCAN_ALLOWED_HOSTS: z
    .string()
    .default("localhost:4000+private")
    .transform((value, context) => {
      try {
        return parseAllowlist(value);
      } catch {
        context.addIssue({ code: "custom", message: "Invalid list" });
        return z.NEVER;
      }
    }),
  /** Created on first use. Losing it makes saved tokens unreadable. */
  TOKEN_KEY_FILE: z.string().min(1).default(".data/token.key"),
});

export type Env = z.infer<typeof envSchema>;

/** Validates the environment. Errors name the variable but never print its value. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Missing or invalid environment variables: ${names.join(", ")}`);
  }
  return result.data;
}
