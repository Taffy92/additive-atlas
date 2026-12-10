import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { sha256Hex, lookupAdditive, compareJurisdictions, screenIngredientAdditives } from "../js/atlas-engine.js";
import { App } from "../js/app.js";
import { loadVerifiedCatalog } from "../js/catalog-loader.js";
import { registerActions as registerSiteActions } from "../site-actions.js";
import { registerActions as registerBridgeActions } from "../bridge/bridge-actions.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

test("catalog.json matches published SHA-256 pin byte-for-byte", async () => {
  const raw = fs.readFileSync(path.join(ROOT, "data", "catalog.json"), "utf8");
  const pin = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "catalog.sha256.json"), "utf8"));
  const computed = await sha256Hex(raw);
  assert.equal(computed, pin.sha256);

  // 1-byte tamper must fail
  const tampered = await sha256Hex(raw + " ");
  assert.notEqual(tampered, pin.sha256);
});

test("same-origin catalog verification labels the digest scope and rejects mismatched content", async () => {
  const catalog = fs.readFileSync(path.join(ROOT, "data", "catalog.json"), "utf8");
  const digest = fs.readFileSync(path.join(ROOT, "data", "catalog.sha256.json"), "utf8");
  const fetchFixture = (changed) => async (url) => new Response(url.endsWith(".sha256.json") ? digest : catalog + (changed ? " " : ""));
  const bundle = await loadVerifiedCatalog("https://catalog.test/", fetchFixture(false));
  assert.equal(bundle.verificationScope, "SAME_ORIGIN_DIGEST");
  assert.equal(bundle.computedSha256, bundle.pin.sha256);
  assert.equal(bundle.catalog.updated, bundle.pin.updated);
  await assert.rejects(loadVerifiedCatalog("https://changed.test/", fetchFixture(true)), /integrity mismatch/);
});

test("lookupAdditive and compareJurisdictions return grounded multi-jurisdiction records", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "catalog.json"), "utf8"));
  const e171 = lookupAdditive(catalog, "E171");
  assert.equal(e171.ok, true);
  assert.equal(e171.results[0].code, "E171");
  assert.match(e171.results[0].euStatus, /BANNED/i);

  const highDiv = compareJurisdictions(catalog, { onlyDivergent: true, riskTier: "HIGH" });
  assert.equal(highDiv.ok, true);
  assert.ok(highDiv.count >= 5);
});

test("screenIngredientAdditives detects multiple additives and computes highest risk tier", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "catalog.json"), "utf8"));
  const res = screenIngredientAdditives(catalog, "Sugar, bromated flour, titanium dioxide, Red 40, aspartame");
  assert.equal(res.ok, true);
  assert.equal(res.highestRisk, "HIGH");
  assert.ok(res.hitCount >= 4);
  assert.ok(res.euUsDivergenceCount >= 3);
});

test("exact E-number variants take precedence over aliases without merging distinct codes", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "catalog.json"), "utf8"));
  for (const term of ["E171", "E 171", "E-171", "E 250"]) {
    assert.equal(lookupAdditive(catalog, term).ok, true);
    assert.equal(screenIngredientAdditives(catalog, term).hitCount, 1);
  }
  for (const term of ["caramel color (E150a)", "sulfite ammonia caramel (E150a)", "E223", "sodium metabisulfite (E223)", "carrageenan (E407a)", "E171a", "feature171"]) {
    assert.equal(lookupAdditive(catalog, term).ok, false);
    assert.equal(screenIngredientAdditives(catalog, term).hitCount, 0);
  }
  const mixed = screenIngredientAdditives(catalog, "E-171 and aspartame, E 150d");
  assert.deepEqual(new Set(mixed.hits.map(item => item.code)), new Set(["E171", "E951", "E150d"]));
});

test("site-actions exposes 6 actions (including confirmed irreversible seal) and bridge exposes 4 public reads", () => {
  const siteDefs = [];
  registerSiteActions({ register: (d) => siteDefs.push(d) });
  assert.equal(siteDefs.length, 6);
  assert.equal(siteDefs.find((d) => d.name === "seal_regulatory_certificate")?.effect, "irreversible");

  const bridgeDefs = [];
  registerBridgeActions({ register: (d) => bridgeDefs.push(d) });
  assert.equal(bridgeDefs.length, 4);
  for (const def of bridgeDefs) {
    assert.equal(def.effect, "read");
    assert.equal(def.availability, "bridge");
    assert.deepEqual(def.callerOrigins, ["*"]);
  }
});

test("regulatory brief enforces optimistic version precondition and seals SHA-256 certificate", async () => {
  const raw = fs.readFileSync(path.join(ROOT, "data", "catalog.json"), "utf8");
  const pin = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "catalog.sha256.json"), "utf8"));
  App.page.verifiedBundle = {
    catalog: JSON.parse(raw),
    pin,
    computedSha256: await sha256Hex(raw),
    verified: true,
    catalogUrl: "data/catalog.json",
    pinUrl: "data/catalog.sha256.json",
  };
  App.page.briefCodes = [];
  App.page.briefVersion = 1;
  App.page.certificates = [];

  const add1 = await App.page.saveAdditiveToBrief({ code: "E171", action: "add" });
  assert.equal(add1.ok, true);
  assert.equal(add1.briefVersion, 2);

  // Stale expectedVersion must be refused
  const stale = await App.page.sealRegulatoryCertificate({ title: "Stale Cert", expectedVersion: 1 });
  assert.equal(stale.ok, false);
  assert.match(stale.reason, /mismatch/i);

  // Fresh version succeeds with SHA-256 anchored certificate
  const sealed = await App.page.sealRegulatoryCertificate({ title: "EU vs US Brief", expectedVersion: App.page.briefVersion });
  assert.equal(sealed.ok, true);
  assert.equal(sealed.count, 1);
  assert.equal(sealed.catalogSha256, pin.sha256);
  assert.equal(sealed.certificateSha256.length, 64);

  // Confirm site.js wires custom confirmation dialog for irreversible seal action
  const siteSrc = fs.readFileSync(path.join(ROOT, "site.js"), "utf8");
  assert.ok(siteSrc.includes("seal_regulatory_certificate"));
  assert.ok(siteSrc.includes("onActionConfirm"));
});
