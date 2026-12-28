export const MASK = "[masked]";

/** Anything shaped like a JWT, including unsigned ones with an empty last part. */
const JWT_PATTERN = /eyJ[\w-]+\.[\w-]+\.[\w-]*/g;

/** Removes known tokens, and anything that looks like a JWT, from text before it is saved or shown. */
export function maskSecrets(text: string, secrets: string[]): string {
  let masked = text;
  for (const secret of secrets) {
    if (secret) masked = masked.replaceAll(secret, MASK);
  }
  return masked.replace(JWT_PATTERN, MASK);
}
