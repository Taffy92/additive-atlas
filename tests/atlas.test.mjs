import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { sha256Hex, lookupAdditive, compareJurisdictions, screenIngredientAdditives } from "../js/atlas-engine.js";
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
