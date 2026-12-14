import { readdirSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { afterAll, describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const outDir = fileURLToPath(new URL("../node_modules/.cache/copycheck/", import.meta.url));
afterAll(() => rmSync(outDir, { recursive: true, force: true }));

const BANNED = /\b(fake|real|ghost|scam)\b/i;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`],
  );
}

describe("built output", () => {
  it("never calls a posting fake, real, ghost or a scam, in any HTML, JS or CSS", async () => {
    await build({ root, logLevel: "silent", build: { outDir, emptyOutDir: true } });
    const built = files(outDir).filter((f) => /\.(html|js|css)$/.test(f));
    expect(built.length).toBeGreaterThan(5);
    const hits: string[] = [];
    for (const f of built) {
      const m = BANNED.exec(readFileSync(f, "utf8"));
      if (m) hits.push(`${f.slice(outDir.length)}: ${m[0]}`);
    }
    expect(hits).toEqual([]);
  }, 120_000);

  it("the bundle does not ship zod", async () => {
    const js = files(outDir).filter((f) => f.endsWith(".js"));
    const bad = js.filter((f) => /ZodError|\$ZodType|ZodObject/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
});
