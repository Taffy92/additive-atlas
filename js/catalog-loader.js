/**
 * Loads AdditiveAtlas's public regulatory catalog and cryptographically verifies its
 * SHA-256 digest against data/catalog.sha256.json (fail-closed on 1-byte tampering).
 */
import { sha256Hex } from "./atlas-engine.js";

let cached = null;

export async function loadVerifiedCatalog(baseUrl = new URL("../", import.meta.url).href, fetchFn = globalThis.fetch) {
  if (cached) return cached;

  const catalogUrl = new URL("data/catalog.json", baseUrl).href;
  const pinUrl = new URL("data/catalog.sha256.json", baseUrl).href;

  const [catRes, pinRes] = await Promise.all([
    fetchFn(catalogUrl, { headers: { Accept: "application/json" } }),
    fetchFn(pinUrl, { headers: { Accept: "application/json" } }),
  ]);

  if (!catRes.ok) throw new Error(`Failed to fetch catalog.json (HTTP ${catRes.status})`);
  if (!pinRes.ok) throw new Error(`Failed to fetch catalog.sha256.json (HTTP ${pinRes.status})`);

  const rawCatalog = await catRes.text();
  const pin = await pinRes.json();
  const computedSha256 = await sha256Hex(rawCatalog);

  const verified = computedSha256 === pin.sha256;
  if (!verified) {
    throw new Error(
      `SHA-256 integrity mismatch for catalog.json (expected ${pin.sha256}, got ${computedSha256}). Refusing untrusted catalog.`
    );
  }

  const catalog = JSON.parse(rawCatalog);
  cached = {
    catalog,
    pin,
    computedSha256,
    verified: true,
    catalogUrl,
    pinUrl,
  };
  return cached;
}
