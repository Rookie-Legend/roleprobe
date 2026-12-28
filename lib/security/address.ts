import { lookup } from "node:dns/promises";
import { BlockList, isIPv6 } from "node:net";
import { SafetyError, type AllowedHost } from "./allowlist";

type Family = "ipv4" | "ipv6";

function blockList(ranges: [address: string, prefix: number, family: Family][]): BlockList {
  const list = new BlockList();
  for (const [address, prefix, family] of ranges) list.addSubnet(address, prefix, family);
  return list;
}

/** Never contacted, whatever the allowlist says. */
const forbidden = blockList([
  ["169.254.0.0", 16, "ipv4"], // link-local, including cloud metadata at 169.254.169.254
  ["100.100.100.200", 32, "ipv4"], // Alibaba Cloud metadata
  ["168.63.129.16", 32, "ipv4"], // Azure platform address
  ["192.0.0.0", 24, "ipv4"], // reserved, including Oracle Cloud metadata
  ["0.0.0.0", 8, "ipv4"],
  ["224.0.0.0", 3, "ipv4"], // multicast, reserved and broadcast
  ["fd00:ec2::", 32, "ipv6"], // AWS metadata over IPv6
  ["fe80::", 10, "ipv6"], // link-local
  ["ff00::", 8, "ipv6"], // multicast
  ["::", 128, "ipv6"],
  // These ranges carry an IPv4 address inside, which could hide one of the above.
  ["64:ff9b::", 96, "ipv6"],
  ["64:ff9b:1::", 48, "ipv6"],
  ["2001::", 32, "ipv6"],
  ["2002::", 16, "ipv6"],
]);

/** Contacted only when the allowlist entry says "+private". */
const internal = blockList([
  ["127.0.0.0", 8, "ipv4"],
  ["10.0.0.0", 8, "ipv4"],
  ["172.16.0.0", 12, "ipv4"],
  ["192.168.0.0", 16, "ipv4"],
  ["100.64.0.0", 10, "ipv4"], // carrier-grade NAT
  ["198.18.0.0", 15, "ipv4"], // benchmarking
  ["::1", 128, "ipv6"],
  ["fc00::", 7, "ipv6"],
]);

export function classifyAddress(address: string): "forbidden" | "private" | "public" {
  // "::ffff:127.0.0.1" is IPv4 written as IPv6. URL and DNS code may use hex or dotted form,
  // so let URL normalise it to hex first.
  let ip = address;
  if (isIPv6(address)) {
    const mapped = /^\[::ffff:([0-9a-f]+):([0-9a-f]+)\]$/.exec(new URL(`http://[${address}]`).hostname);
    if (mapped?.[1] && mapped[2]) {
      const high = parseInt(mapped[1], 16);
      const low = parseInt(mapped[2], 16);
      ip = [high >> 8, high & 255, low >> 8, low & 255].join(".");
    }
  }
  const family: Family = isIPv6(ip) ? "ipv6" : "ipv4";
  if (forbidden.check(ip, family)) return "forbidden";
  return internal.check(ip, family) ? "private" : "public";
}

export type Resolve = (hostname: string) => Promise<string[]>;

const resolveWithDns: Resolve = async (hostname) =>
  (await lookup(hostname, { all: true, order: "ipv4first" })).map(({ address }) => address);

/**
 * Resolves a host and returns the exact IP address to connect to.
 * The caller must connect to this address, not look the name up again: a hostile
 * DNS server could answer differently the second time (DNS rebinding).
 */
export async function resolveSafely(allowed: AllowedHost, resolve: Resolve = resolveWithDns): Promise<string> {
  const addresses = await resolve(allowed.host.replace(/^\[|\]$/g, ""));
  for (const address of addresses) {
    const kind = classifyAddress(address);
    if (kind === "forbidden") {
      throw new SafetyError(`${allowed.host} resolves to ${address}, which is never scanned.`);
    }
    if (kind === "private" && !allowed.allowPrivate) {
      throw new SafetyError(`${allowed.host} resolves to the private address ${address}. Add "+private" to its allowlist entry if that is intended.`);
    }
  }
  const [first] = addresses;
  if (!first) throw new SafetyError(`${allowed.host} did not resolve to an address.`);
  return first;
}
