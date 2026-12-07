import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { computeGhostRisk, type JobInput } from "@tlda/shared";
import { countReposts, hamming, jobHash, rememberJob, simhash64 } from "../../src/jobs";
import { setClock } from "../../src/lib/clock";
import { createTestDb } from "../helpers/db";
import { REAL_POST, REAL_POST_PLUS_PARAGRAPH, UNRELATED_POST } from "./fixtures";

let db: D1Database;
let dispose: () => Promise<void>;
beforeEach(() => {
  ({ db, dispose } = createTestDb());
  setClock("2026-12-01T00:00:00Z");
});
afterEach(async () => {
  setClock();
  await dispose();
});

const job = (over: Partial<JobInput> = {}): JobInput => ({
  url: "https://boards.example.com/northwind/1",
  source: "greenhouse",
  title: "Senior Backend Engineer",
  company: "Northwind Freight, Inc.",
  text: REAL_POST,
  meta: {},
  ...over,
});

const reposts = async (j: JobInput) => countReposts(db, (await rememberJob(db, j)).jobHash);

describe("rememberJob", () => {
  it("upserts jobs and records one sighting; idempotent for the same url", async () => {
    await rememberJob(db, job({ meta: { postedAt: "2026-11-20" } }), { job: { usState: "OH" } });
    await rememberJob(db, job({ meta: { postedAt: "2026-11-20" } }));
    const j = await db.prepare("SELECT * FROM jobs").first<Record<string, unknown>>();
    expect(j).toMatchObject({
      job_hash: await jobHash(REAL_POST),
      company_key: "northwind freight",
      title_norm: "senior backend engineer",
      simhash: simhash64(REAL_POST),
      us_state: "OH",
      decode_count: 2,
    });
    const n = await db.prepare("SELECT COUNT(*) AS n FROM job_sightings").first<{ n: number }>();
    expect(n?.n).toBe(1);
  });
});

describe("countReposts", () => {
  it("same URL re-decoded -> 0", async () => {
    await reposts(job());
    expect(await reposts(job())).toBe(0);
  });

  it("same post at a new URL -> 1", async () => {
    await reposts(job());
    expect(await reposts(job({ url: "https://boards.example.com/northwind/2" }))).toBe(1);
  });

  it("near-duplicate (one paragraph changed) at a new URL -> 1", async () => {
    await reposts(job());
    const dup = job({
      url: "https://boards.example.com/northwind/9",
      text: REAL_POST_PLUS_PARAGRAPH,
    });
    expect(hamming(simhash64(REAL_POST), simhash64(dup.text))).toBeLessThanOrEqual(6);
    expect(await reposts(dup)).toBe(1);
  });

  it("counts across the cluster: original, near-duplicate, then exact repost -> 2", async () => {
    await reposts(job());
    await reposts(job({ url: "https://x.example.com/3", text: REAL_POST_PLUS_PARAGRAPH }));
    expect(await reposts(job({ url: "https://x.example.com/2" }))).toBe(2);
  });

  it("a different role at the same company -> 0", async () => {
    await reposts(job());
    expect(
      await reposts(
        job({ url: "https://x.example.com/h", title: "Dental Hygienist", text: UNRELATED_POST }),
      ),
    ).toBe(0);
  });

  it("same title, same company, unrelated text -> not near-duplicates -> 0", async () => {
    await reposts(job());
    expect(await reposts(job({ url: "https://x.example.com/u", text: UNRELATED_POST }))).toBe(0);
  });

  it("same title at a different company -> 0", async () => {
    await reposts(job());
    expect(
      await reposts(
        job({
          url: "https://x.example.com/o",
          company: "Other Co",
          text: REAL_POST_PLUS_PARAGRAPH,
        }),
      ),
    ).toBe(0);
  });

  it("unknown job hash -> 0", async () => {
    expect(await countReposts(db, "nope")).toBe(0);
  });

  it("feeds computeGhostRisk and yields reposted_seen", async () => {
    await reposts(job());
    const n = await reposts(job({ url: "https://boards.example.com/northwind/2" }));
    const risk = computeGhostRisk({
      now: new Date("2026-12-01T00:00:00Z"),
      meta: {},
      analysis: {
        job: { title: "x", company: "Northwind Freight", location: null },
        salary: null,
        evergreen: false,
        usState: null,
      },
      careers: { status: "unknown" },
      repostsSeen: n,
      companyName: "Northwind Freight",
      companyStats: null,
    } as unknown as Parameters<typeof computeGhostRisk>[0]);
    expect(risk.signals.map((s) => s.key)).toContain("reposted_seen");
  });
});
