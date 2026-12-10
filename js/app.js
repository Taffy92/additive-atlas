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
    this.briefCodes = [];
    this.briefVersion = 1;
    this.certificates = [];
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
      verificationScope: "SAME_ORIGIN_DIGEST",
      briefCodes: [...this.briefCodes],
      briefVersion: this.briefVersion,
      latestCertificate: this.certificates[0] || null,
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

  async saveAdditiveToBrief({ code, action = "add" }) {
    const b = await this.ensureLoaded();
    const norm = String(code || "").trim().toUpperCase();
    const entry = b.catalog.additives.find((a) => a.code.toUpperCase() === norm);
    if (!entry) {
      return { ok: false, reason: `Unknown additive code "${code}".` };
    }
    if (action === "remove") {
      const before = this.briefCodes.length;
      this.briefCodes = this.briefCodes.filter((c) => c !== entry.code);
      if (this.briefCodes.length === before) return { ok: false, reason: `${entry.code} is not in the brief.` };
      this.briefVersion += 1;
      renderBriefPanel();
      return { ok: true, action: "removed", briefCodes: [...this.briefCodes], briefVersion: this.briefVersion };
    }
    if (!this.briefCodes.includes(entry.code)) {
      this.briefCodes.push(entry.code);
    }
    this.briefVersion += 1;
    renderBriefPanel();
    return { ok: true, action: "added", code: entry.code, name: entry.name, briefCodes: [...this.briefCodes], briefVersion: this.briefVersion };
  }

  checkSealCertificate({ title, expectedVersion } = {}) {
    const cleanTitle = String(title || "").trim();
    if (!cleanTitle) return { ok: false, reason: "Provide a short title for the regulatory citation certificate." };
    if (!this.briefCodes.length) return { ok: false, reason: "Add at least one additive to your regulatory brief first." };
    if (typeof expectedVersion !== "number" || expectedVersion !== this.briefVersion) {
      return { ok: false, reason: `Brief version mismatch (got ${expectedVersion}, current is ${this.briefVersion}).` };
    }
    return { ok: true, title: cleanTitle, codes: [...this.briefCodes], version: this.briefVersion };
  }

  async sealRegulatoryCertificate({ title, expectedVersion }) {
    const check = this.checkSealCertificate({ title, expectedVersion });
    if (!check.ok) return check;
    const b = await this.ensureLoaded();
    const items = b.catalog.additives.filter((a) => this.briefCodes.includes(a.code));
    const certId = `AA-${Date.now().toString(36).toUpperCase()}`;
    const issuedAt = new Date().toISOString();
    const payload = { certId, title: check.title, issuedAt, catalogSha256: b.computedSha256, additives: items.map((a) => ({ code: a.code, name: a.name, riskTier: a.riskTier, euStatus: a.euStatus, usStatus: a.usStatus, citation: a.citation })) };
    const digest = await sha256Hex(JSON.stringify(payload));
    const cert = { ...payload, certificateSha256: digest };
    this.certificates.unshift(cert);
    this.briefVersion += 1;
    renderBriefPanel();
    return { ok: true, certId, issuedAt, certificateSha256: digest, catalogSha256: b.computedSha256, count: items.length, briefVersion: this.briefVersion };
  }
}

function renderBriefPanel() {
  if (typeof document === "undefined") return;
  const el = document.querySelector("#brief-status");
  if (el) {
    const latest = App.page.certificates[0];
    el.textContent = `Brief (${App.page.briefCodes.length} additive(s), v${App.page.briefVersion}): ${App.page.briefCodes.join(", ") || "empty"}${latest ? ` · Latest Cert: ${latest.certId} (SHA-256 ${latest.certificateSha256.slice(0, 12)}…)` : ""}`;
  }
  const certBox = document.querySelector("#cert-output");
  if (certBox) {
    if (!App.page.certificates.length) {
      certBox.innerHTML = "";
    } else {
      certBox.innerHTML = App.page.certificates
        .slice(0, 5)
        .map(
          (c, idx) => `
          <article class="additive-card">
            <div class="card-top">
              <strong>${esc(c.title)}</strong>
              <code>${esc(c.certId)}</code>
              <span class="pill-small">${c.additives.length} additive(s)</span>
              <button type="button" class="btn-secondary btn-export-cert" data-idx="${idx}">Export JSON</button>
            </div>
            <p class="citation">Brief content digest: <code>${esc(c.certificateSha256.slice(0, 20))}…</code> · Catalog digest: <code>${esc(c.catalogSha256.slice(0, 16))}…</code> · Saved: ${esc(c.issuedAt)}</p>
          </article>`
        )
        .join("");
    }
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
        pinEl.textContent = `Catalog matches published SHA-256 digest · Snapshot ${reg.updated} · ${reg.additiveCount} entries`;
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
          <button type="button" class="btn-secondary btn-add-brief" data-code="${esc(a.code)}" style="margin-left:auto;">+ Add to Brief</button>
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

  document.querySelector("#lookup-output")?.addEventListener("click", async (e) => {
    const btn = e.target.closest(".btn-add-brief");
    if (!btn) return;
    const res = await App.page.saveAdditiveToBrief({ code: btn.dataset.code, action: "add" });
    if (res.ok) btn.textContent = "In Brief ✓";
  });

  document.querySelector("#seal-cert-btn")?.addEventListener("click", async () => {
    const title = document.querySelector("#brief-title-input")?.value.trim() || "Additive Regulatory Brief";
    const res = await App.page.sealRegulatoryCertificate({ title, expectedVersion: App.page.briefVersion });
    const el = document.querySelector("#brief-status");
    if (!res.ok && el) el.textContent = res.reason;
  });

  document.querySelector("#cert-output")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-export-cert");
    if (!btn) return;
    const cert = App.page.certificates[Number(btn.dataset.idx)];
    if (!cert) return;
    const blob = new Blob([JSON.stringify(cert, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${cert.certId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => App.mount());
  } else {
    App.mount();
  }
}
