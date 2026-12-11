import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  extensionIdFromKey,
  KNOWN_TEST_PRICE,
  runChecks,
  tomlString,
} from "../../scripts/deployCheck";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const toml = read("../../wrangler.toml");
const manifest = JSON.parse(read("../../../extension/manifest.json")) as { key?: string };

const good = `
routes = [
  { pattern = "api.tlda.app", custom_domain = true },
  { pattern = "tlda.app", custom_domain = true },
]
database_id = "abc-123"
ALLOW_DEV_AUTH = "false"
EXTENSION_ID = "${extensionIdFromKey(manifest.key ?? "")}"
STRIPE_PRICE_PASS = "price_live_1"
`;
const checks = (t: string, m: { key?: unknown } = manifest) => runChecks(t, m).map((p) => p.check);

describe("deploy:check", () => {
  it("passes a fully configured production config", () => {
    expect(checks(good)).toEqual([]);
  });
  it("flags a missing api or apex custom-domain route", () => {
    expect(checks(good.replace('  { pattern = "tlda.app", custom_domain = true },\n', ""))).toEqual(
      ["routes"],
    );
    expect(checks(good.replace("api.tlda.app", "x.example"))).toEqual(["routes"]);
  });
  it("flags the database_id placeholder", () => {
    expect(checks(good.replace("abc-123", "REPLACE_AFTER_wrangler_d1_create"))).toContain(
      "database_id",
    );
  });
  it("flags the known test price", () => {
    expect(checks(good.replace("price_live_1", KNOWN_TEST_PRICE))).toContain("STRIPE_PRICE_PASS");
  });
  it("flags ALLOW_DEV_AUTH other than false", () => {
    expect(checks(good.replace('"false"', '"true"'))).toContain("ALLOW_DEV_AUTH");
  });
  it("flags missing EXTENSION_ID and missing manifest key", () => {
    expect(checks(good.replace(/EXTENSION_ID.*\n/, ""))).toContain("EXTENSION_ID");
    expect(checks(good, {})).toContain("manifest.key");
  });
  it("flags an EXTENSION_ID that does not match the key", () => {
    expect(checks(good.replace(/EXTENSION_ID = "[a-p]{32}"/, 'EXTENSION_ID = "z"'))).toContain(
      "EXTENSION_ID",
    );
    const other = good.replace(/EXTENSION_ID = "[a-p]{32}"/, `EXTENSION_ID = "${"a".repeat(32)}"`);
    expect(checks(other)).toContain("EXTENSION_ID");
  });
  it("ignores commented lines", () => {
    expect(tomlString('# ALLOW_DEV_AUTH = "false"', "ALLOW_DEV_AUTH")).toBeUndefined();
  });
});

describe("committed config", () => {
  it("manifest key derives the EXTENSION_ID in wrangler.toml", () => {
    expect(manifest.key).toBeTruthy();
    expect(extensionIdFromKey(manifest.key as string)).toBe(tomlString(toml, "EXTENSION_ID"));
  });
  it("only the pre-deploy placeholders fail today", () => {
    expect(checks(toml).sort()).toEqual(["STRIPE_PRICE_PASS", "database_id"]);
  });
});
