/**
 * `pnpm e2e:smoke`: after a deploy, check the live Worker answers. Read-only and free: it calls
 * the two public routes, with no sign-in and no model. Base URL: E2E_SMOKE_BASE_URL
 * (default https://api.tlda.app), e.g. E2E_SMOKE_BASE_URL=http://localhost:8787 for a local run.
 */
const base = (process.env.E2E_SMOKE_BASE_URL ?? "https://api.tlda.app").replace(/\/+$/, "");
const TIMEOUT_MS = 15_000;

const checks = [
  {
    path: "/v1/health",
    ok: (b) => b?.ok === true && typeof b.time === "string" && !Number.isNaN(Date.parse(b.time)),
    expect: "{ ok: true, time: <ISO date> }",
  },
  {
    path: "/v1/demo",
    // The static example decode (DecodeResult): a job, a ghost block, and no user state.
    ok: (b) => b && typeof b === "object" && "ghost" in b && "analysis" in b,
    expect: "a DecodeResult with ghost and analysis",
  },
];

let failed = 0;
for (const c of checks) {
  const url = `${base}${c.path}`;
  const started = Date.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = await res.json().catch(() => null);
    if (res.ok && c.ok(body)) {
      console.log(`ok    ${url} (${res.status}, ${Date.now() - started} ms)`);
    } else {
      failed++;
      console.error(`FAIL  ${url} -> ${res.status}; expected ${c.expect}`);
    }
  } catch (e) {
    failed++;
    console.error(`FAIL  ${url} -> ${e instanceof Error ? e.message : String(e)}`);
  }
}
if (failed) process.exit(1);
console.log(`smoke passed against ${base}`);
