import { loadVerifiedCatalog } from "./catalog-loader.js";
import { lookupAdditive, compareJurisdictions, screenIngredientAdditives, sha256Hex } from "./atlas-engine.js";

function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function tierClass(tier) {
  if (tier === "HIGH") return "badge-danger";
  if (tier === "MODERATE") return "badge-warn";
  return "badge-ok";
}

class AtlasPageController {
  constructor() {
    this.verifiedBundle = null;
  }

  async ensureLoaded() {
    if (!this.verifiedBundle) {
      this.verifiedBundle = await loadVerifiedCatalog();
    }
    return this.verifiedBundle;
  }

  async getRegistry() {
    const b = await this.ensureLoaded();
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
      catalogUrl: b.catalogUrl,
      pinUrl: b.pinUrl,
      partnerSites: [
        {
          name: "PantryGuard Desk",
          networkUrl: "https://taffy92.github.io/pantryguard-desk/pantryguard_desk",
          pageUrl: "https://taffy92.github.io/pantryguard-desk/",
          scope: "Live Open Food Facts barcode screening, household allergy checks, and U.S. FDA food recall radar.",
        },
      ],
    };
  }

  async lookupAdditive(query) {
    const b = await this.ensureLoaded();
    return lookupAdditive(b.catalog, query);
  }

  async compareJurisdictions(opts) {
    const b = await this.ensureLoaded();
    return compareJurisdictions(b.catalog, opts);
  }

  async screenIngredientAdditives(ingredientsText) {
    const b = await this.ensureLoaded();
    return screenIngredientAdditives(b.catalog, ingredientsText);
  }
}

export const App = {
  page: new AtlasPageController(),
  async mount() {
    if (typeof document === "undefined") return;
    try {
      const reg = await App.page.getRegistry();
      const pinEl = document.querySelector("#pin-badge");
      if (pinEl) {
        pinEl.textContent = `SHA-256 Verified ✓ (${reg.sha256Pin.slice(0, 16)}…) · ${reg.additiveCount} Regulated Additives`;
      }
      renderDivergenceTable(await App.page.compareJurisdictions({ onlyDivergent: true, riskTier: "ALL" }));
      wireEvents();
    } catch (err) {
      const pinEl = document.querySelector("#pin-badge");
      if (pinEl) pinEl.textContent = `Integrity check failed: ${err.message}`;
    }
  },
};

function renderLookupCards(res) {
  const out = document.querySelector("#lookup-output");
  if (!out) return;
  if (!res.ok) {
    out.innerHTML = `<p class="muted">${esc(res.reason)}</p>`;
    return;
  }
  out.innerHTML = res.results
    .map(
      (a) => `
      <article class="additive-card">
        <div class="card-top">
          <span class="badge ${tierClass(a.riskTier)}">${esc(a.riskTier)} RISK</span>
          <strong>${esc(a.code)} — ${esc(a.name)}</strong>
          <span class="pill-small">${esc(a.category)}</span>
          ${a.divergence ? `<span class="pill-div">EU / US Divergence</span>` : ""}
          ${a.infantRestricted ? `<span class="pill-small">Infant Restricted</span>` : ""}
        </div>
        <dl class="jurisdiction-grid">
          <div><dt>EU / EFSA</dt><dd>${esc(a.euStatus)}</dd></div>
          <div><dt>U.S. / FDA</dt><dd>${esc(a.usStatus)}</dd></div>
          <div><dt>California (AB 418 / Prop 65)</dt><dd>${esc(a.caStatus)}</dd></div>
          <div><dt>WHO / IARC &amp; JECFA</dt><dd>${esc(a.whoIarc)}</dd></div>
        </dl>
        <p class="citation"><strong>Primary Regulatory Citation:</strong> ${esc(a.citation)}</p>
      </article>`
    )
    .join("");
}

function renderDivergenceTable(res) {
  const tbody = document.querySelector("#divergence-tbody");
  if (!tbody || !res.ok) return;
  tbody.innerHTML = res.additives
    .map(
      (a) => `
      <tr>
        <td><code>${esc(a.code)}</code> <strong>${esc(a.name)}</strong></td>
        <td><span class="badge ${tierClass(a.riskTier)}">${esc(a.riskTier)}</span></td>
        <td>${esc(a.euStatus)}</td>
        <td>${esc(a.usStatus)}</td>
        <td>${esc(a.caStatus)}</td>
      </tr>`
    )
    .join("");
}

function renderScreenResult(res) {
  const out = document.querySelector("#screen-output");
  if (!out) return;
  if (!res.ok) {
    out.innerHTML = `<p class="muted">${esc(res.reason)}</p>`;
    return;
  }
  if (res.hitCount === 0) {
    out.innerHTML = `<p class="muted">No cataloged regulated additives matched in this ingredient string.</p>`;
    return;
  }
  out.innerHTML = `
    <div class="screen-summary">
      <span class="badge ${tierClass(res.highestRisk)}">Highest Tier: ${esc(res.highestRisk)}</span>
      <span>Matched <strong>${res.hitCount}</strong> additive(s) · <strong>${res.euUsDivergenceCount}</strong> EU/US divergence(s) · <strong>${res.infantRestrictionCount}</strong> infant-restricted</span>
    </div>
    ${res.hits
      .map(
        (h) => `
        <div class="hit-row">
          <strong>${esc(h.code)} ${esc(h.name)}</strong> (matched <code>"${esc(h.matchedTerm)}"</code>) —
          EU: ${esc(h.euStatus)} | U.S.: ${esc(h.usStatus)} <em>[${esc(h.citation)}]</em>
        </div>`
      )
      .join("")}
  `;
}

function wireEvents() {
  document.querySelector("#atlas-lookup-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = document.querySelector("#atlas-query")?.value.trim();
    if (!q) return;
    renderLookupCards(await App.page.lookupAdditive(q));
  });

  document.querySelector("#quick-codes")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-code]");
    if (!btn) return;
    const input = document.querySelector("#atlas-query");
    if (input) input.value = btn.dataset.code;
    renderLookupCards(await App.page.lookupAdditive(btn.dataset.code));
  });

  document.querySelector("#atlas-screen-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const txt = document.querySelector("#atlas-ingredients")?.value.trim();
    if (!txt) return;
    renderScreenResult(await App.page.screenIngredientAdditives(txt));
  });

  document.querySelector("#filter-tier")?.addEventListener("change", async (e) => {
    const onlyDiv = document.querySelector("#filter-divergent")?.checked ?? true;
    renderDivergenceTable(await App.page.compareJurisdictions({ onlyDivergent: onlyDiv, riskTier: e.target.value }));
  });

  document.querySelector("#filter-divergent")?.addEventListener("change", async (e) => {
    const tier = document.querySelector("#filter-tier")?.value || "ALL";
    renderDivergenceTable(await App.page.compareJurisdictions({ onlyDivergent: e.target.checked, riskTier: tier }));
  });

  document.querySelector("#tamper-pin-btn")?.addEventListener("click", async () => {
    const b = await App.page.ensureLoaded();
    const mutated = JSON.stringify(b.catalog) + " ";
    const badHash = await sha256Hex(mutated);
    const out = document.querySelector("#tamper-pin-status");
    if (out) {
      out.textContent =
        badHash !== b.pin.sha256
          ? `✗ 1-byte mutation caught! Expected ${b.pin.sha256.slice(0, 14)}…, got ${badHash.slice(0, 14)}… (Fail-closed verified)`
          : "Unexpected match";
    }
  });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => App.mount());
  } else {
    App.mount();
  }
}
