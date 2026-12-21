// The country of an internet address, from a file that comes with the app (public domain, CC0). The
// address is looked up here and never sent to another service, saved or logged. The file ages: update
// the @ip-location-db package with the other packages.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { BlockList, isIP } from "node:net";
import { Reader } from "mmdb-lib";

const FILE = "@ip-location-db/geo-whois-asn-country-mmdb/geo-whois-asn-country.mmdb";
let reader;

// Addresses inside a home, an office or a data centre. They are in no country, but the file has
// answers for some of them.
const inside = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
])
  inside.addSubnet(network, bits, "ipv4");
for (const [network, bits] of [
  ["::", 127],
  ["fc00::", 7],
  ["fe80::", 10],
])
  inside.addSubnet(network, bits, "ipv6");

/** "JO", or null when it is not known. */
export function countryOf(address) {
  // An IPv4 address can arrive inside an IPv6 one
  const ip = String(address ?? "").replace(/^::ffff:(?=\d+\.)/i, "");
  const version = isIP(ip);
  if (!version || inside.check(ip, `ipv${version}`)) return null;
  try {
    reader ??= new Reader(readFileSync(createRequire(import.meta.url).resolve(FILE)));
    const code = reader.get(ip)?.country_code;
    return /^[A-Z]{2}$/.test(code ?? "") ? code : null;
  } catch (error) {
    console.error("The country of an address could not be read:", error.message);
    return null;
  }
}
