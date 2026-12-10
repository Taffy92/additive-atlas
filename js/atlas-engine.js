/**
 * Pure, zero-DOM Regulatory Additive Oracle Engine for AdditiveAtlas.
 * Runs identically in the browser page, the cross-origin Action Bridge iframe,
 * and Node.js automated test suites.
 */

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const E_NUMBER = /(?<![\p{L}\p{N}_])e[ \t-]*(\d{3,4}[a-z]?)(?![\p{L}\p{N}_])/giu;

function explicitCodes(text) {
  return new Map([...text.matchAll(E_NUMBER)].map(([term, number]) => [`e${number.toLowerCase()}`, term]));
}

export function lookupAdditive(catalog, query) {
  const cleaned = String(query || "").trim().toLowerCase();
  if (!cleaned) {
    return { ok: false, reason: "Provide an E-number (e.g. E171, E129, E924) or additive name." };
  }
  const codes = explicitCodes(cleaned);
  const matches = (catalog?.additives || []).filter((item) => {
    if (codes.size) return codes.has(item.code.toLowerCase());
    if (item.name.toLowerCase().includes(cleaned)) return true;
    return (item.aliases || []).some((a) => a.toLowerCase() === cleaned || a.toLowerCase().includes(cleaned));
  });
  if (matches.length === 0) {
    return {
      ok: false,
      query,
      reason: `No regulatory entry found in AdditiveAtlas for "${query}". Try an E-number (E171, E127, E129, E924, E250, E951) or common name.`,
    };
  }
  return {
    ok: true,
    query,
    count: matches.length,
    results: matches,
    catalogUpdated: catalog.updated,
  };
}

export function compareJurisdictions(catalog, { onlyDivergent = true, riskTier = "ALL" } = {}) {
  const tier = String(riskTier || "ALL").toUpperCase();
  const rows = (catalog?.additives || []).filter((item) => {
    if (onlyDivergent && !item.divergence) return false;
    if (tier !== "ALL" && item.riskTier !== tier) return false;
    return true;
  });
  return {
    ok: true,
    filter: { onlyDivergent, riskTier: tier },
    count: rows.length,
    additives: rows.map((a) => ({
      code: a.code,
      name: a.name,
      riskTier: a.riskTier,
      euStatus: a.euStatus,
      usStatus: a.usStatus,
      caStatus: a.caStatus,
      infantRestricted: a.infantRestricted,
      citation: a.citation,
    })),
    catalogUpdated: catalog.updated,
  };
}

export function screenIngredientAdditives(catalog, ingredientsText) {
  const text = String(ingredientsText || "").trim();
  if (!text) {
    return { ok: false, reason: "Provide an ingredient string to screen for regulated additives." };
  }
  const fragments = text.split(/[,;\n]|\band\b/i).map(content => ({ content, codes: explicitCodes(content) }));
  const hits = [];
  for (const item of catalog?.additives || []) {
    const code = item.code.toLowerCase();
    const exact = fragments.find(({ codes }) => codes.has(code));
    const matchedAlias = exact?.codes.get(code) || (item.aliases || []).find(alias => {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`\\b${escaped}\\b`, "i");
      return fragments.some(({ content, codes }) => codes.size === 0 && re.test(content));
    });
    if (matchedAlias) {
      hits.push({
        code: item.code,
        name: item.name,
        category: item.category,
        riskTier: item.riskTier,
        matchedTerm: matchedAlias,
        euStatus: item.euStatus,
        usStatus: item.usStatus,
        caStatus: item.caStatus,
        whoIarc: item.whoIarc,
        infantRestricted: item.infantRestricted,
        divergence: item.divergence,
        citation: item.citation,
      });
    }
  }
  const highestRisk = hits.some((h) => h.riskTier === "HIGH")
    ? "HIGH"
    : hits.some((h) => h.riskTier === "MODERATE")
    ? "MODERATE"
    : hits.length > 0
    ? "LOW"
    : "NONE_DETECTED";

  return {
    ok: true,
    highestRisk,
    hitCount: hits.length,
    euUsDivergenceCount: hits.filter((h) => h.divergence).length,
    infantRestrictionCount: hits.filter((h) => h.infantRestricted).length,
    hits,
    catalogUpdated: catalog.updated,
    disclaimer: "Public regulatory reference compiled from EFSA, FDA 21 CFR, CA AB 418/AB 2316, and WHO/JECFA. Not medical or legal advice.",
  };
}
