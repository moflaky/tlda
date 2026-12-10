import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkProdBuild, PROD_API_BASE } from "../scripts/checkProdBuild.mjs";
import { extensionIdFromKey } from "../scripts/extensionId.mjs";
import manifest from "../manifest.json";

function fakeDist(js: string, key: string | null = "k") {
  const d = mkdtempSync(join(tmpdir(), "tlda-dist-"));
  mkdirSync(join(d, "assets"));
  writeFileSync(join(d, "assets/a.js"), js);
  writeFileSync(
    join(d, "manifest.json"),
    JSON.stringify({ key, host_permissions: ["http://localhost:8787/*"] }),
  );
  return d;
}

describe("checkProdBuild", () => {
  it("accepts a bundle that points at the prod API", () => {
    expect(checkProdBuild(fakeDist(`fetch("${PROD_API_BASE}/health")`))).toEqual([]);
  });
  it("rejects a localhost URL, a missing prod base and a missing key", () => {
    expect(
      checkProdBuild(fakeDist(`x("${PROD_API_BASE}");y("http://localhost:8787/v1")`)).length,
    ).toBe(1);
    expect(checkProdBuild(fakeDist(`nothing`)).length).toBe(1);
    expect(checkProdBuild(fakeDist(`"${PROD_API_BASE}"`, null))).toEqual([
      "dist/manifest.json has no key",
    ]);
  });
});

describe("extension key", () => {
  it("is present and derives a valid extension id", () => {
    expect(extensionIdFromKey((manifest as { key: string }).key)).toMatch(/^[a-p]{32}$/);
  });
});
