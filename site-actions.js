// Registers AdditiveAtlas's regulatory lookup actions with the Open Agentic Web browser runtime.
import { App } from "./js/app.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getAtlasRegistryAction());
    actions.register(SiteActions.lookupAdditiveAction());
    actions.register(SiteActions.compareJurisdictionsAction());
    actions.register(SiteActions.screenIngredientAdditivesAction());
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
}

export const registerActions = SiteActions.registerActions;
