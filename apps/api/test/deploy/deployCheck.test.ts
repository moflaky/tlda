import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runChecks, tomlString } from "../../scripts/deployCheck";

const toml = readFileSync(new URL("../../wrangler.toml", import.meta.url), "utf8");

const good = `
routes = [
  { pattern = "tlda.app", custom_domain = true },
]
database_id = "abc-123"
`;
const checks = (t: string) => runChecks(t).map((p) => p.check);

describe("deploy:check", () => {
  it("passes a fully configured production config", () => {
    expect(checks(good)).toEqual([]);
  });
  it("flags a missing apex custom-domain route", () => {
    expect(checks(good.replace("tlda.app", "x.example"))).toEqual(["routes"]);
  });
  it("flags the database_id placeholder", () => {
    expect(checks(good.replace("abc-123", "REPLACE_AFTER_wrangler_d1_create"))).toContain(
      "database_id",
    );
  });
  it("flags dev-only vars in wrangler.toml", () => {
    expect(checks(`${good}\nALLOW_DEV_CLOCK = "true"`)).toEqual(["ALLOW_DEV_CLOCK"]);
    expect(checks(`${good}\nFAKE_NOW = "2027-01-01T00:00:00Z"`)).toEqual(["FAKE_NOW"]);
  });
  it("ignores commented lines", () => {
    expect(tomlString('# ALLOW_DEV_CLOCK = "true"', "ALLOW_DEV_CLOCK")).toBeUndefined();
  });
});

describe("committed config", () => {
  it("only the pre-deploy database_id placeholder fails today", () => {
    expect(checks(toml)).toEqual(["database_id"]);
  });
});
