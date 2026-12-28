/** A problem the safety rules caught. The message is safe to show the user. */
export class SafetyError extends Error {}

export interface AllowedHost {
  host: string;
  port: string;
  /** Whether this host may resolve to a private or loopback address. */
  allowPrivate: boolean;
}

/**
 * Reads a list like "api.example.com:443,localhost:4000+private".
 * The port is required, and "+private" is an explicit opt-in, so a public
 * name that suddenly points inside your network is refused.
 */
export function parseAllowlist(text: string): AllowedHost[] {
  return text
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const match = /^([a-z0-9.-]+|\[[0-9a-f:.]+\]):(\d{1,5})(\+private)?$/i.exec(entry);
      if (!match?.[1] || !match[2]) throw new Error(`Invalid SCAN_ALLOWED_HOSTS entry: ${entry}`);
      return { host: match[1].toLowerCase(), port: match[2], allowPrivate: match[3] !== undefined };
    });
}

/** Returns the matching entry, or throws if this URL may not be scanned. */
export function requireAllowed(url: URL, allowlist: AllowedHost[]): AllowedHost {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SafetyError("Only http and https URLs can be scanned.");
  }
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  const entry = allowlist.find((allowed) => allowed.host === url.hostname && allowed.port === port);
  if (!entry) {
    throw new SafetyError(`${url.hostname}:${port} is not on the scan allowlist (SCAN_ALLOWED_HOSTS).`);
  }
  return entry;
}
