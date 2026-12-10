/**
 * Compares the public catalog with the SHA-256 digest published alongside it.
 * The same-origin digest checks consistency. Publisher identity needs a separate trust source.
 */
import { sha256Hex } from "./atlas-engine.js";

const cache = new Map();

export async function loadVerifiedCatalog(baseUrl = new URL("../", import.meta.url).href, fetchFn = globalThis.fetch) {
  const catalogUrl = new URL("data/catalog.json", baseUrl).href;
  const pinUrl = new URL("data/catalog.sha256.json", baseUrl).href;
  if (cache.has(catalogUrl)) return cache.get(catalogUrl);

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
      `SHA-256 integrity mismatch for catalog.json (expected ${pin.sha256}, got ${computedSha256}). Refusing the inconsistent catalog.`
    );
  }

  const catalog = JSON.parse(rawCatalog);
  const verifiedCatalog = {
    catalog,
    pin,
    computedSha256,
    verified: true,
    verificationScope: "SAME_ORIGIN_DIGEST",
    catalogUrl,
    pinUrl,
  };
  cache.set(catalogUrl, verifiedCatalog);
  return verifiedCatalog;
}
