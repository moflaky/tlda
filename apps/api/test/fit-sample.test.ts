import { describe, expect, it } from "vitest";
import { CRAWL, type AtsProvider } from "@tlda/shared";
import {
  PROVIDERS,
  ROLES,
  endpointFor,
  fetchPosting,
  getJson,
  leverText,
  planSample,
  runSample,
  stripHtml,
  type Candidate,
  type FetchDeps,
  type SampleFile,
} from "../scripts/fit-sample-core";

// All text below is invented for these tests.
const LONG = "We build invented widgets for invented people. ".repeat(10);
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

function pool(perStratum: number): Candidate[] {
  const out: Candidate[] = [];
  let id = 1;
  for (const provider of PROVIDERS)
    for (const role of ROLES)
      for (let i = 0; i < perStratum; i++)
        out.push({ id: id++, provider, token: "acme", jobId: `j${id}`, role, title: `T${id}` });
  return out;
}

describe("planSample", () => {
  it("draws 30 + 100, spread over every provider and role, no duplicates", () => {
    const plan = planSample(pool(10), 7);
    const tune = plan.slots.filter((s) => s.set === "tune");
    const hold = plan.slots.filter((s) => s.set === "holdout");
    expect([tune.length, hold.length]).toEqual([30, 100]);
    expect(new Set(plan.slots.map((s) => s.candidate.id)).size).toBe(130);
    for (const set of [tune, hold]) {
      for (const p of PROVIDERS) expect(set.some((s) => s.candidate.provider === p)).toBe(true);
      for (const r of ROLES) expect(set.some((s) => s.candidate.role === r)).toBe(true);
    }
    // within one of each other overall (130 over 18 strata = 7 or 8)
    const counts = new Map<string, number>();
    for (const s of plan.slots) counts.set(s.stratum, (counts.get(s.stratum) ?? 0) + 1);
    expect(Math.max(...counts.values()) - Math.min(...counts.values())).toBeLessThanOrEqual(1);
  });

  it("is reproducible from the seed, and differs for another seed", () => {
    const ids = (seed: number) => planSample(pool(10), seed).slots.map((s) => s.candidate.id);
    expect(ids(3)).toEqual(ids(3));
    expect(ids(3)).not.toEqual(ids(4));
  });

  it("an empty stratum drops out; unknown roles and providers are ignored", () => {
    const cands = pool(10).filter((c) => !(c.provider === "lever" && c.role === "mobile"));
    cands.push({ id: 9999, provider: "lever", token: "a", jobId: "x", role: "sales", title: "x" });
    const plan = planSample(cands, 1);
    expect(plan.slots).toHaveLength(130);
    expect(plan.slots.some((s) => s.candidate.role === "sales")).toBe(false);
    expect(plan.slots.some((s) => s.stratum === "lever|mobile")).toBe(false);
  });
});

describe("endpoints", () => {
  const c = (provider: AtsProvider): Candidate => ({
    id: 1,
    provider,
    token: "acme",
    jobId: "42",
    role: "software",
    title: "T",
  });
  it("uses the public single-posting endpoints and honours a base-url override", () => {
    expect(endpointFor(c("greenhouse"))).toBe(
      "https://boards-api.greenhouse.io/v1/boards/acme/jobs/42",
    );
    expect(endpointFor(c("lever"))).toBe("https://api.lever.co/v0/postings/acme/42");
    expect(endpointFor(c("ashby"))).toBe("https://api.ashbyhq.com/posting-api/job-board/acme");
    expect(endpointFor(c("lever"), "http://localhost:9/")).toBe(
      "http://localhost:9/lever/v0/postings/acme/42",
    );
  });
});

describe("text extraction", () => {
  it("strips Greenhouse's escaped HTML and keeps headings on their own lines", () => {
    const html =
      "&lt;h2&gt;What you&#39;ll do&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;Build things&lt;/li&gt;&lt;/ul&gt;";
    expect(stripHtml(html)).toBe("What you'll do\nBuild things");
  });
  it("joins Lever description, lists and closing text", () => {
    const t = leverText({
      descriptionPlain: "Intro",
      lists: [{ text: "Requirements", content: "<li>One</li><li>Two</li>" }],
      additionalPlain: "Bye",
    });
    expect(t).toBe("Intro\n\nRequirements\nOne\nTwo\n\nBye");
  });
});

describe("fetchPosting", () => {
  const base = { id: 5, token: "acme", role: "software", title: "Fallback" } as const;
  const deps = (handler: (url: string) => Response): FetchDeps => ({
    fetch: async (url) => handler(url),
    sleep: async () => {},
  });

  it("Greenhouse: title and stripped content", async () => {
    const f = await fetchPosting(
      { ...base, provider: "greenhouse", jobId: "1" },
      deps(() => json({ title: "Engineer", content: `&lt;p&gt;${LONG}&lt;/p&gt;` })),
    );
    expect(f).toEqual<SampleFile>({
      id: 5,
      provider: "greenhouse",
      title: "Engineer",
      text: LONG.trim(),
    });
  });

  it("Lever: reads descriptionPlain and lists", async () => {
    const f = await fetchPosting(
      { ...base, provider: "lever", jobId: "abc" },
      deps(() => json({ text: "Dev", descriptionPlain: LONG, lists: [] })),
    );
    expect(f.title).toBe("Dev");
    expect(f.text).toBe(LONG.trim());
  });

  it("Ashby: one board fetch serves every posting of that board", async () => {
    let calls = 0;
    const d = deps(() => {
      calls++;
      return json({
        jobs: [
          { id: "a", title: "A", descriptionPlain: LONG },
          { id: "b", title: "B", descriptionHtml: `<p>${LONG}</p>` },
        ],
      });
    });
    const cache = new Map();
    const a = await fetchPosting({ ...base, provider: "ashby", jobId: "a" }, d, cache);
    const b = await fetchPosting({ ...base, provider: "ashby", jobId: "b" }, d, cache);
    expect([a.title, b.title, calls]).toEqual(["A", "B", 1]);
    await expect(
      fetchPosting({ ...base, provider: "ashby", jobId: "zzz" }, d, cache),
    ).rejects.toThrow(/not on the board/);
  });

  it("rejects an empty description", async () => {
    await expect(
      fetchPosting(
        { ...base, provider: "lever", jobId: "x" },
        deps(() => json({ text: "Dev", descriptionPlain: "short" })),
      ),
    ).rejects.toThrow(/empty or too short/);
  });
});

describe("getJson back-off", () => {
  it("retries 429 and 5xx with growing waits, honours Retry-After, sends the generic User-Agent", async () => {
    const waits: number[] = [];
    const seen: HeadersInit[] = [];
    const replies = [
      json({}, 429, { "retry-after": "3" }),
      json({}, 503),
      json({}, 500),
      json({ ok: 1 }),
    ];
    const out = await getJson("https://x.test/a", {
      fetch: async (_u, init) => {
        seen.push(init?.headers ?? {});
        return replies.shift()!;
      },
      sleep: async (ms) => void waits.push(ms),
      maxAttempts: 4,
    });
    expect(out).toEqual({ ok: 1 });
    expect(waits).toEqual([3000, 2000, 4000]);
    expect((seen[0] as Record<string, string>)["user-agent"]).toBe(CRAWL.userAgent);
  });

  it("gives up after the attempts, and never retries a 404", async () => {
    let n = 0;
    await expect(
      getJson("https://x.test/a", {
        fetch: async () => (n++, json({}, 503)),
        sleep: async () => {},
      }),
    ).rejects.toThrow("HTTP 503");
    expect(n).toBe(4);
    n = 0;
    await expect(
      getJson("https://x.test/a", {
        fetch: async () => (n++, json({}, 404)),
        sleep: async () => {},
      }),
    ).rejects.toThrow("HTTP 404");
    expect(n).toBe(1);
  });
});

describe("runSample", () => {
  it("fills all 130 slots, at most 4 in flight, replacing a failed posting from its stratum", async () => {
    const plan = planSample(pool(10), 2);
    const failId = plan.slots.find((s) => s.candidate.provider === "greenhouse")!.candidate.id;
    let inFlight = 0;
    let peak = 0;
    const saved: string[] = [];
    const result = await runSample(
      plan,
      {
        fetch: async (url) => {
          inFlight++;
          peak = Math.max(peak, inFlight);
          await new Promise((r) => setTimeout(r, 1));
          inFlight--;
          const jobId = /\/(?:jobs|postings\/acme)\/(j\d+)/.exec(url)?.[1];
          if (url.includes("greenhouse") && jobId === `j${failId + 1}`) return json({}, 404);
          if (url.includes("ashby"))
            return json({
              jobs: pool(10)
                .filter((c) => c.provider === "ashby")
                .map((c) => ({ id: c.jobId, title: c.title, descriptionPlain: LONG })),
            });
          return json({ title: "T", content: LONG, descriptionPlain: LONG, text: "T" });
        },
        sleep: async () => {},
      },
      (set, f) => void saved.push(`${set}/${f.provider}-${f.id}`),
    );
    expect(peak).toBeLessThanOrEqual(4);
    expect(result.unfilled).toBe(0);
    expect(result.done).toHaveLength(130);
    expect(new Set(saved).size).toBe(130);
    expect(result.failures.map((f) => f.id)).toContain(failId);
    expect(saved.filter((s) => s.startsWith("tune/"))).toHaveLength(30);
  });
});
