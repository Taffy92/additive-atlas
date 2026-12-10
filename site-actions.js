// Registers AdditiveAtlas's regulatory lookup actions with the Open Agentic Web browser runtime.
import { App } from "./js/app.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getAtlasRegistryAction());
    actions.register(SiteActions.lookupAdditiveAction());
    actions.register(SiteActions.compareJurisdictionsAction());
    actions.register(SiteActions.screenIngredientAdditivesAction());
    actions.register(SiteActions.saveAdditiveToBriefAction());
    actions.register(SiteActions.sealRegulatoryCertificateAction());
  }

  static getAtlasRegistryAction() {
    return {
      name: "get_atlas_registry",
      description:
        "Read AdditiveAtlas's SHA-256 verified catalog metadata, total regulated additives, EU/US divergence count, supported jurisdictions, and linked partner site URLs.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getRegistry(),
    };
  }

  static lookupAdditiveAction() {
    return {
      name: "lookup_additive",
      description:
        "Look up a food additive by E-number (e.g. E171, E127, E129, E924, E250, E951) or chemical/common name across EU/EFSA, U.S./FDA, California AB 418/Prop 65, and WHO/JECFA with primary citations.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", minLength: 1, maxLength: 80, description: "E-number or additive name." },
        },
      },
      execute: (args) => App.page.lookupAdditive(args.query),
    };
  }

  static compareJurisdictionsAction() {
    return {
      name: "compare_jurisdictions",
      description:
        "List additives filtered by regulatory risk tier (ALL, HIGH, MODERATE, LOW) and whether EU vs. U.S. regulatory status diverges (e.g. banned in EU/CA but federally permitted in U.S.).",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          onlyDivergent: { type: "boolean", description: "If true, return only additives with EU/US or California divergence." },
          riskTier: { type: "string", enum: ["ALL", "HIGH", "MODERATE", "LOW"], description: "Risk tier filter." },
        },
      },
      execute: (args) => App.page.compareJurisdictions(args || {}),
    };
  }

  static screenIngredientAdditivesAction() {
    return {
      name: "screen_ingredient_additives",
      description:
        "Deterministically screen a raw food ingredient list against all 28 SHA-256 pinned additives in AdditiveAtlas, returning verbatim matches, highest risk tier, EU/US divergences, and citations.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["ingredientsText"],
        properties: {
          ingredientsText: { type: "string", minLength: 3, maxLength: 4000, description: "Raw ingredients text." },
        },
      },
      execute: (args) => App.page.screenIngredientAdditives(args.ingredientsText),
    };
  }

  static saveAdditiveToBriefAction() {
    return {
      name: "save_additive_to_brief",
      description:
        "Add or remove a cataloged E-number additive (e.g. E171, E924, E129) in the visitor's browser-local regulatory citation brief. Reversible write that increments briefVersion.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["code", "action"],
        properties: {
          code: { type: "string", minLength: 3, maxLength: 10, description: "E-number code such as E171 or E924." },
          action: { type: "string", enum: ["add", "remove"] },
        },
      },
      execute: (args) => App.page.saveAdditiveToBrief(args),
    };
  }

  static sealRegulatoryCertificateAction() {
    return {
      name: "seal_regulatory_certificate",
      description:
        "Seal a SHA-256 anchored regulatory citation certificate for the current additive brief. First call website_get_atlas_registry in the same turn to obtain briefVersion. The browser asks the visitor to confirm before sealing.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["title", "expectedVersion"],
        properties: {
          title: { type: "string", minLength: 2, maxLength: 80, description: "Short certificate title." },
          expectedVersion: { type: "integer", minimum: 1, description: "Current briefVersion from website_get_atlas_registry." },
        },
      },
      execute: (args) => App.page.sealRegulatoryCertificate(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
