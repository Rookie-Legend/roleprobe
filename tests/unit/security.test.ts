import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { classifyAddress, resolveSafely } from "@/lib/security/address";
import { parseAllowlist, requireAllowed, SafetyError } from "@/lib/security/allowlist";
import { maskSecrets } from "@/lib/security/mask";
import { decryptToken, encryptToken, loadKey } from "@/lib/security/token-crypto";

describe("allowlist", () => {
  const list = parseAllowlist("demo-api:4000+private, api.example.com:443");

  it("accepts only an exact host and port", () => {
    expect(requireAllowed(new URL("http://demo-api:4000/x"), list).allowPrivate).toBe(true);
    expect(requireAllowed(new URL("https://API.example.com/x"), list).allowPrivate).toBe(false);
  });

  it.each([
    "http://demo-api:4001",
    "http://demo-api",
    "http://api.example.com", // port 80, not 443
    "https://api.example.com.evil.test",
    "https://evil.test/api.example.com",
    "https://api.example.com@evil.test",
    "ftp://demo-api:4000",
  ])("refuses %s", (url) => {
    expect(() => requireAllowed(new URL(url), list)).toThrow(SafetyError);
  });

  it.each(["demo-api", "*:80", "http://demo-api:80", "a:80+public"])("rejects the entry %s", (entry) => {
    expect(() => parseAllowlist(entry)).toThrow();
  });
});

describe("classifyAddress", () => {
  it.each([
    ["169.254.169.254", "forbidden"],
    ["::ffff:169.254.169.254", "forbidden"],
    ["::ffff:a9fe:a9fe", "forbidden"],
    ["64:ff9b::a9fe:a9fe", "forbidden"],
    ["fd00:ec2::254", "forbidden"],
    ["fe80::1", "forbidden"],
    ["100.100.100.200", "forbidden"],
    ["0.0.0.0", "forbidden"],
    ["::", "forbidden"],
    ["255.255.255.255", "forbidden"],
    ["127.0.0.1", "private"],
    ["::1", "private"],
    ["::ffff:127.0.0.1", "private"],
    ["10.1.2.3", "private"],
    ["172.31.0.1", "private"],
    ["172.32.0.1", "public"],
    ["192.168.1.1", "private"],
    ["fd12::1", "private"],
    ["93.184.215.14", "public"],
    ["2606:4700::1111", "public"],
  ])("%s is %s", (address, kind) => {
    expect(classifyAddress(address)).toBe(kind);
  });
});

describe("resolveSafely", () => {
  const publicHost = { host: "api.example.com", port: "443", allowPrivate: false };
  const privateHost = { ...publicHost, allowPrivate: true };

  it("returns the address it checked", async () => {
    expect(await resolveSafely(publicHost, async () => ["93.184.215.14"])).toBe("93.184.215.14");
    expect(await resolveSafely(privateHost, async () => ["10.0.0.5"])).toBe("10.0.0.5");
  });

  it("refuses a private address without the opt-in", async () => {
    await expect(resolveSafely(publicHost, async () => ["10.0.0.5"])).rejects.toThrow(SafetyError);
  });

  it("refuses a metadata address even with the opt-in, wherever it is in the list", async () => {
    await expect(resolveSafely(privateHost, async () => ["10.0.0.5", "169.254.169.254"])).rejects.toThrow(SafetyError);
  });
});

describe("token encryption", () => {
  const folder = mkdtempSync(join(tmpdir(), "roleprobe-"));
  afterAll(() => rmSync(folder, { recursive: true }));
  const path = join(folder, "nested", "token.key");
  const key = loadKey(path);

  it("creates a private key file once and then reuses it", () => {
    expect(loadKey(path)).toEqual(key);
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it("decrypts what it encrypted, and never encrypts the same way twice", () => {
    const first = encryptToken("secret-token", key);
    expect(first).not.toContain("secret-token");
    expect(first).not.toBe(encryptToken("secret-token", key));
    expect(decryptToken(first, key)).toBe("secret-token");
  });

  it("refuses changed data, the wrong key and a damaged key file", () => {
    const data = Buffer.from(encryptToken("secret-token", key), "base64");
    data[data.length - 1]! ^= 1;
    expect(() => decryptToken(data.toString("base64"), key)).toThrow();
    expect(() => decryptToken(encryptToken("x", key), Buffer.alloc(32))).toThrow();
    const damaged = join(folder, "damaged.key");
    writeFileSync(damaged, "short");
    expect(() => loadKey(damaged)).toThrow("damaged");
  });
});

it("masks known tokens and anything shaped like a JWT", () => {
  const text = "opaque-1 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIyIn0.abc-_1 eyJhbGciOiJub25lIn0.eyJzdWIiOiIyIn0. safe";
  expect(maskSecrets(text, ["opaque-1"])).toBe("[masked] [masked] [masked] safe");
});
