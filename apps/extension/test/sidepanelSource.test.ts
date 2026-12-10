import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files: string[] = [];
const walk = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|css)$/.test(f)) files.push(p);
  }
};
walk(join(process.cwd(), "src", "sidepanel"));
walk(join(process.cwd(), "src", "state"));

describe("side panel sources", () => {
  it("have no raw colours (Google's G uses the named --brand-google-* tokens)", () => {
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, f).not.toMatch(/\brgba?\(/);
    }
  });

  it("the Google colours are defined once, in styles.css", () => {
    const css = readFileSync(join(process.cwd(), "src", "styles.css"), "utf8");
    for (const c of ["red", "blue", "yellow", "green"]) {
      expect(css.match(new RegExp(`--brand-google-${c}:`, "g"))).toHaveLength(1);
    }
  });

  it("never asks 'Is this job real?' or calls a job fake", () => {
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/Is this job real/);
      expect(src, f).not.toMatch(/\bfake\b/i);
    }
  });

  it("render neither summary nor verdictDetail", () => {
    for (const f of files.filter((f) => /\.tsx$/.test(f))) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/match\??\.verdictDetail|\.summary\b/);
    }
  });
});
