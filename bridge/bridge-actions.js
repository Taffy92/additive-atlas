// Public read-only actions shared by AdditiveAtlas with EVERY Open Agentic Website
// via its cross-origin Action Bridge (callerOrigins: ["*"]).
// Loads and verifies data/catalog.json against data/catalog.sha256.json (fail-closed).
import { loadVerifiedCatalog } from "../js/catalog-loader.js";
import { lookupAdditive, compareJurisdictions, screenIngredientAdditives } from "../js/atlas-engine.js";

const SITE_BASE = new URL("../", import.meta.url).href;

class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "get_atlas_registry",
      description:
        "Read AdditiveAtlas's SHA-256 verified catalog metadata, total additives, EU/US divergence count, jurisdictions, and partner links.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => {
        const b = await loadVerifiedCatalog(SITE_BASE);
        return {
          ok: true,
          service: "AdditiveAtlas",
          schema: b.catalog.schema,
          updated: b.catalog.updated,
          additiveCount: b.catalog.additives.length,
          divergentCount: b.catalog.additives.filter((a) => a.divergence).length,
          jurisdictions: b.catalog.jurisdictions,
          sha256Pin: b.computedSha256,
          pinVerified: b.verified,
        };
      },
    });

    actions.register({
      name: "lookup_additive",
      description:
        "Look up a food additive by E-number (e.g. E171, E127, E129, E924) or common name across EU/EFSA, U.S./FDA, California AB 418, and WHO/JECFA.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", minLength: 1, maxLength: 80, description: "E-number or additive name." },
        },
      },
      execute: async (args) => {
        const b = await loadVerifiedCatalog(SITE_BASE);
        return lookupAdditive(b.catalog, args.query);
      },
    });

    actions.register({
      name: "compare_jurisdictions",
      description:
        "List additives where EU/EFSA, U.S./FDA, and California regulatory statuses diverge, optionally filtered by risk tier.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          onlyDivergent: { type: "boolean" },
          riskTier: { type: "string", enum: ["ALL", "HIGH", "MODERATE", "LOW"] },
        },
      },
      execute: async (args) => {
        const b = await loadVerifiedCatalog(SITE_BASE);
        return compareJurisdictions(b.catalog, args || {});
      },
    });

    actions.register({
      name: "screen_ingredient_additives",
      description:
        "Screen a raw ingredient string against all 28 SHA-256 pinned regulated additives in AdditiveAtlas.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["ingredientsText"],
        properties: {
          ingredientsText: { type: "string", minLength: 3, maxLength: 4000 },
        },
      },
      execute: async (args) => {
        const b = await loadVerifiedCatalog(SITE_BASE);
        return screenIngredientAdditives(b.catalog, args.ingredientsText);
      },
    });
  }
}

export const registerActions = BridgeActions.registerActions;
