import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { CRAWL, FitSkillsSchema, SKILLS_VERSION, type CrawlMessage } from "@tlda/shared";
import {
  afterCrawlTag,
  crawlCompany,
  handleCrawlBatch,
  queueTagRound,
  runTagRound,
  setTagBudget,
  tagReport,
  tagRowCap,
  type Board,
  type CompanyRow,
  type CrawlDeps,
} from "../../src/crawl";
import { createTestDb, fakeQueue, testEnv } from "../helpers/db";
import { all, detailUrl, insertCompany, listUrl, mockAts, newRun, one } from "./helpers";

const { db, dispose } = createTestDb();
afterAll(() => dispose());

const SINCE = "2026-12-10T00:00:00.000Z";
const NOW = new Date("2026-12-17T10:00:00.000Z");
const DAY = "2026-12-17";
const LEVER: Board = { provider: "lever", token: "levco" };
const ASHBY: Board = { provider: "ashby", token: "ashco" };
const GH: Board = { provider: "greenhouse", token: "ghco" };

beforeEach(async () => {
  await db.exec("PRAGMA foreign_keys = OFF");
  for (const t of ["posting_events", "postings", "crawl_runs", "companies", "meta"])
    await db.exec(`DELETE FROM ${t}`);
  await db.exec("PRAGMA foreign_keys = ON");
  await setTagBudget(db, DAY, CRAWL.tagRowsPerDay, SINCE);
});

/* ───────── invented posting text (written for these tests, not copied from any board) ───────── */

const ENG_TEXT =
  "About us\nWe make widgets for teams.\nRequirements:\n- 5+ years of experience writing Python\n- Strong TypeScript\nNice to have:\n- Kubernetes";
const DATA_TEXT = "Requirements:\n- 3 years of experience with SQL\n- PostgreSQL or MySQL";

const leverJob = (id: string, title: string, text: string, extra: object = {}) => ({
  id,
  text: title,
  categories: { location: "Remote - US", team: "Eng" },
  createdAt: 1_790_000_000_000,
  hostedUrl: `https://jobs.lever.co/levco/${id}`,
  workplaceType: "remote",
  descriptionPlain: text,
  additionalPlain: "",
  lists: [],
  ...extra,
});
const ashbyJob = (id: string, title: string, text: string) => ({
  id,
  title,
  department: "Eng",
  location: "Remote",
  employmentType: "FullTime",
  publishedAt: "2026-12-01T00:00:00Z",
  isListed: true,
  jobUrl: `https://jobs.ashbyhq.com/ashco/${id}`,
  descriptionPlain: text,
});
const ghJob = (id: number, title: string) => ({
  id,
  title,
  absolute_url: `https://boards.greenhouse.io/ghco/jobs/${id}`,
  location: { name: "Remote" },
  first_published: "2026-12-01T00:00:00Z",
});
const ghHtml = (text: string) =>
  `&lt;h3&gt;Requirements&lt;/h3&gt;&lt;ul&gt;${text
    .split("\n")
    .map((l) => `&lt;li&gt;${l}&lt;/li&gt;`)
    .join("")}&lt;/ul&gt;`;

const depsFor = (
  fetch: CrawlDeps["fetch"],
  sent: CrawlMessage[] = [],
  over: Partial<CrawlDeps> = {},
): CrawlDeps => ({
  db,
  fetch,
  now: () => NOW,
  enqueue: async (m) => sent.push(m),
  ...over,
});

async function crawl(deps: CrawlDeps, c: CompanyRow, runId: number) {
  return crawlCompany(deps, c, runId, { finalAttempt: true });
}
const row = (title: string) =>
  one<{ skills: string | null; skills_version: number | null; closed_at: string | null }>(
    db,
    "SELECT skills, skills_version, closed_at FROM postings WHERE title = ?",
    title,
  );
const tagMeta = async () =>
  JSON.parse(
    (await one<{ value: string }>(db, "SELECT value FROM meta WHERE key = 'tag_budget'"))!.value,
  );

describe("tag rounds: expected tags per provider", () => {
  it("Lever: reads the description and every list section, tags only tagged roles", async () => {
    const jobs = [
      leverJob("a1", "Senior Software Engineer", ENG_TEXT),
      leverJob("a2", "Data Engineer", "About the role", {
        lists: [
          {
            text: "Requirements",
            content: "<li>3 years of experience with SQL</li><li>Python</li>",
          },
        ],
        additionalPlain: "Equal opportunity employer.",
      }),
      leverJob("a3", "Account Executive", ENG_TEXT),
    ];
    const ats = mockAts({ [listUrl(LEVER)]: jobs });
    const sent: CrawlMessage[] = [];
    const deps = depsFor(ats.fetch, sent);
    const c = await insertCompany(db, LEVER);
    await crawl(deps, c, await newRun(db));
    expect(sent).toEqual([{ companyId: c.id, runId: 1, tag: 1 }]); // queued after the crawl

    const r = await runTagRound(deps, c, 1, 1);
    expect(r).toMatchObject({ tagged: 2, failed: 0, skippedLarge: 0, queued: false });

    const eng = await row("Senior Software Engineer");
    expect(eng!.skills_version).toBe(SKILLS_VERSION);
    const s = FitSkillsSchema.parse(JSON.parse(eng!.skills!));
    expect(s.r).toEqual(expect.arrayContaining(["python", "typescript"]));
    expect(s.n).toContain("kubernetes");
    expect(s.y).toBe(5);
    expect(Object.keys(JSON.parse(eng!.skills!))).toEqual(["r", "o", "n", "y"]); // compact keys

    const data = FitSkillsSchema.parse(JSON.parse((await row("Data Engineer"))!.skills!));
    expect(data.r).toEqual(expect.arrayContaining(["sql", "python"])); // from the list section
    expect(data.y).toBe(3);

    expect((await row("Account Executive"))!.skills).toBeNull(); // role not tagged
  });

  it("Ashby: reads descriptionPlain", async () => {
    const ats = mockAts({
      [listUrl(ASHBY)]: { jobs: [ashbyJob("b1", "Backend Software Engineer", ENG_TEXT)] },
    });
    const deps = depsFor(ats.fetch);
    const c = await insertCompany(db, ASHBY);
    await crawl(deps, c, await newRun(db));
    const r = await runTagRound(deps, c, 1, 1);
    expect(r.tagged).toBe(1);
    const s = FitSkillsSchema.parse(JSON.parse((await row("Backend Software Engineer"))!.skills!));
    expect(s.r).toEqual(expect.arrayContaining(["python", "typescript"]));
  });

  it("Greenhouse: one detail call per posting, 6 a round, chained", async () => {
    const jobs = Array.from({ length: 8 }, (_, i) => ghJob(100 + i, `Software Engineer ${i}`));
    const routes: Record<string, unknown> = { [listUrl(GH)]: { jobs } };
    for (const j of jobs)
      routes[detailUrl(GH.token, j.id)] = { id: j.id, title: j.title, content: ghHtml(ENG_TEXT) };
    const ats = mockAts(routes);
    const sent: CrawlMessage[] = [];
    const deps = depsFor(ats.fetch, sent);
    const c = await insertCompany(db, GH);
    await crawl(deps, c, await newRun(db));
    sent.length = 0;
    ats.calls.length = 0;

    const r1 = await runTagRound(deps, c, 1, 1);
    expect(r1).toMatchObject({ tagged: CRAWL.tagGreenhousePerRound, queued: true });
    expect(ats.calls).toHaveLength(CRAWL.tagGreenhousePerRound); // the list is not fetched again
    expect(sent).toEqual([{ companyId: c.id, runId: 1, tag: 2 }]);
    const r2 = await runTagRound(deps, c, 1, 2);
    expect(r2).toMatchObject({ tagged: 2, queued: false });
    const s = FitSkillsSchema.parse(JSON.parse((await row("Software Engineer 0"))!.skills!));
    expect(s.r).toEqual(expect.arrayContaining(["python", "typescript"]));
    expect(await all(db, "SELECT id FROM postings WHERE skills IS NULL")).toHaveLength(0);
  });

  it("the queue consumer runs a tag message", async () => {
    const ats = mockAts({ [listUrl(LEVER)]: [leverJob("a1", "Software Engineer", ENG_TEXT)] });
    const c = await insertCompany(db, LEVER);
    const q = fakeQueue();
    const opts = { fetch: ats.fetch, now: () => NOW };
    const mk = (body: CrawlMessage) => ({
      body,
      attempts: 1,
      ack: () => undefined,
      retry: () => undefined,
    });
    await handleCrawlBatch(
      { messages: [mk({ companyId: c.id, runId: await newRun(db) })] } as never,
      testEnv(db, { CRAWL_QUEUE: q.queue }),
      opts,
    );
    expect(q.sent).toEqual([{ companyId: c.id, runId: 1, tag: 1 }]);
    await handleCrawlBatch(
      { messages: [mk(q.sent[0]!)] } as never,
      testEnv(db, { CRAWL_QUEUE: q.queue }),
      opts,
    );
    expect((await row("Software Engineer"))!.skills_version).toBe(SKILLS_VERSION);
  });
});

describe("what is pending", () => {
  it("an unchanged posting writes no row: no round is queued and a round changes nothing", async () => {
    const ats = mockAts({ [listUrl(LEVER)]: [leverJob("a1", "Software Engineer", ENG_TEXT)] });
    const sent: CrawlMessage[] = [];
    const deps = depsFor(ats.fetch, sent);
    const c = await insertCompany(db, LEVER);
    await crawl(deps, c, await newRun(db));
    await runTagRound(deps, c, 1, 1);
    const before = await all(db, "SELECT * FROM postings");
    const statsBefore = await all(db, "SELECT * FROM meta ORDER BY key");

    sent.length = 0;
    await crawl(deps, c, await newRun(db)); // same list again
    expect(sent).toEqual([]); // nothing pending
    const r = await runTagRound(deps, c, 1, 1);
    expect(r).toMatchObject({ tagged: 0, failed: 0, queued: false });
    expect(await all(db, "SELECT * FROM postings")).toEqual(before);
    expect(await all(db, "SELECT * FROM meta ORDER BY key")).toEqual(statsBefore);
  });

  it("a changed title or location marks the posting stale and the next round tags it again", async () => {
    const list = [leverJob("a1", "Software Engineer", ENG_TEXT)];
    const ats = mockAts({ [listUrl(LEVER)]: list });
    const sent: CrawlMessage[] = [];
    const deps = depsFor(ats.fetch, sent);
    const c = await insertCompany(db, LEVER);
    await crawl(deps, c, await newRun(db));
    await runTagRound(deps, c, 1, 1);

    ats.routes[listUrl(LEVER)] = [
      leverJob("a1", "Software Engineer", DATA_TEXT, {
        categories: { location: "Berlin", team: "Eng" },
      }),
    ];
    sent.length = 0;
    await crawl(deps, c, await newRun(db));
    expect((await row("Software Engineer"))!.skills_version).toBe(0); // stale, old tags kept
    expect(sent).toEqual([{ companyId: c.id, runId: 2, tag: 1 }]);
    await runTagRound(deps, c, 2, 1);
    const after = await row("Software Engineer");
    expect(after!.skills_version).toBe(SKILLS_VERSION);
    expect(JSON.parse(after!.skills!).r).toEqual(expect.arrayContaining(["sql"]));
  });

  it("tags a posting whose skills_version is below SKILLS_VERSION, but not older untagged postings", async () => {
    const ats = mockAts({
      [listUrl(LEVER)]: [
        leverJob("a1", "Software Engineer", ENG_TEXT),
        leverJob("a2", "Platform Engineer", ENG_TEXT),
      ],
    });
    const deps = depsFor(ats.fetch);
    const c = await insertCompany(db, LEVER);
    await crawl(deps, c, await newRun(db));
    // a2 was seen before tagging began and never tagged: left to the local backfill.
    await db.exec(
      "UPDATE postings SET first_seen_at = '2026-11-01T00:00:00.000Z' WHERE title = 'Platform Engineer'",
    );
    // a1 carries tags from an older vocabulary.
    await db.exec(
      'UPDATE postings SET skills = \'{"r":[],"o":[],"n":[],"y":null}\', skills_version = 0 WHERE title = \'Software Engineer\'',
    );
    const r = await runTagRound(deps, c, 1, 1);
    expect(r.tagged).toBe(1);
    expect((await row("Software Engineer"))!.skills_version).toBe(SKILLS_VERSION);
    expect((await row("Platform Engineer"))!.skills).toBeNull();
  });
});

describe("failures", () => {
  it("a failed list fetch leaves old tags, closes nothing, and counts the failure", async () => {
    const ats = mockAts({ [listUrl(LEVER)]: [leverJob("a1", "Software Engineer", ENG_TEXT)] });
    const deps = depsFor(ats.fetch);
    const c = await insertCompany(db, LEVER);
    await crawl(deps, c, await newRun(db));
    await runTagRound(deps, c, 1, 1);
    await db.exec("UPDATE postings SET skills_version = 0"); // stale, with the old tags still there
    const old = await row("Software Engineer");

    ats.routes[listUrl(LEVER)] = 503;
    const r = await runTagRound(deps, c, 1, 1);
    expect(r).toMatchObject({ tagged: 0, failed: 1, queued: false });
    expect(await row("Software Engineer")).toEqual({ ...old, closed_at: null });
    // A whole failed crawl closes nothing either.
    await crawlCompany(deps, c, 1, { finalAttempt: true });
    expect((await row("Software Engineer"))!.closed_at).toBeNull();
    expect((await tagReport(db, DAY)).failed).toBe(1);
  });

  it("Greenhouse: a 429 on a detail call stops the round without chaining and leaves the rest alone", async () => {
    const jobs = [ghJob(1, "Software Engineer"), ghJob(2, "Data Engineer")];
    const routes: Record<string, unknown> = { [listUrl(GH)]: { jobs } };
    routes[detailUrl(GH.token, 1)] = 429;
    routes[detailUrl(GH.token, 2)] = 429;
    const ats = mockAts(routes);
    const sent: CrawlMessage[] = [];
    const deps = depsFor(ats.fetch, sent, { detailConcurrency: 1 });
    const c = await insertCompany(db, GH);
    await crawl(deps, c, await newRun(db));
    sent.length = 0;
    const r = await runTagRound(deps, c, 1, 1);
    expect(r).toMatchObject({ tagged: 0, queued: false });
    expect(r.failed).toBeGreaterThan(0);
    expect(sent).toEqual([]);
    expect(await all(db, "SELECT id FROM postings WHERE skills IS NOT NULL")).toHaveLength(0);
    expect(await all(db, "SELECT id FROM postings WHERE closed_at IS NOT NULL")).toHaveLength(0);
  });

  it("a crawl that changed the posting while the round ran wins: the stale result is dropped", async () => {
    const ats = mockAts({ [listUrl(LEVER)]: [leverJob("a1", "Software Engineer", ENG_TEXT)] });
    const deps = depsFor((input, init) => {
      // The posting is edited between the round reading it and writing.
      void db.exec("UPDATE postings SET change_hash = 'changed'");
      return ats.fetch(input, init);
    });
    const c = await insertCompany(db, LEVER);
    await crawl(depsFor(ats.fetch), c, await newRun(db));
    const r = await runTagRound(deps, c, 1, 1);
    expect(r.tagged).toBe(1);
    expect((await row("Software Engineer"))!.skills).toBeNull();
  });
});

describe("caps", () => {
  it("batch size: tagBatch postings a round, then the next round is queued", async () => {
    const jobs = Array.from({ length: 5 }, (_, i) =>
      leverJob(`a${i}`, `Software Engineer ${i}`, ENG_TEXT),
    );
    const ats = mockAts({ [listUrl(LEVER)]: jobs });
    const sent: CrawlMessage[] = [];
    const deps = depsFor(ats.fetch, sent, { tagBatch: 2 });
    const c = await insertCompany(db, LEVER);
    await crawl(deps, c, await newRun(db));
    sent.length = 0;
    const r = await runTagRound(deps, c, 1, 1);
    expect(r).toMatchObject({ tagged: 2, queued: true });
    expect(sent).toEqual([{ companyId: c.id, runId: 1, tag: 2 }]);
  });

  it("the daily row budget holds: a message that does not fit is not queued", async () => {
    const c = await insertCompany(db, LEVER);
    const sent: CrawlMessage[] = [];
    const deps = depsFor(mockAts().fetch, sent);
    await setTagBudget(db, DAY, 25, SINCE);
    expect(await queueTagRound(deps, c, 1, 1, 100)).toBe(true); // reserves 20 + 2
    expect(await queueTagRound(deps, c, 1, 2, 100)).toBe(false); // 44 > 25
    expect(await queueTagRound(deps, c, 1, 2, 2)).toBe(false); // 22 + 4 > 25
    expect(await queueTagRound(deps, c, 1, 2, 1)).toBe(true); // 22 + 3 = 25
    expect(sent).toHaveLength(2);
    expect((await tagMeta()).used).toBe(25);
    // A new day starts at 0; the same day keeps its use.
    await setTagBudget(db, DAY, 25, SINCE);
    expect((await tagMeta()).used).toBe(25);
    await setTagBudget(db, "2026-12-18", 25, SINCE);
    expect((await tagMeta()).used).toBe(0);
  });

  it("the daily message cap holds", async () => {
    const c = await insertCompany(db, LEVER);
    const deps = depsFor(mockAts().fetch);
    await db.exec(
      `UPDATE meta SET value = json_set(value, '$.msgs', ${CRAWL.tagMessagesPerDay - 1}) WHERE key = 'tag_budget'`,
    );
    expect(await queueTagRound(deps, c, 1, 1, 1)).toBe(true);
    expect(await queueTagRound(deps, c, 1, 2, 1)).toBe(false);
  });

  it("a chain stops after maxTagRounds", async () => {
    const c = await insertCompany(db, LEVER);
    expect(await queueTagRound(depsFor(mockAts().fetch), c, 1, CRAWL.maxTagRounds + 1, 5)).toBe(
      false,
    );
  });

  it("0 writes while a board waits for its first crawl: the cap is 0 and nothing is queued or counted", async () => {
    expect(tagRowCap(true)).toBe(0);
    expect(tagRowCap(false)).toBe(CRAWL.tagRowsPerDay);
    await setTagBudget(db, DAY, tagRowCap(true), SINCE);
    const ats = mockAts({ [listUrl(LEVER)]: [leverJob("a1", "Software Engineer", ENG_TEXT)] });
    const sent: CrawlMessage[] = [];
    const deps = depsFor(ats.fetch, sent);
    const c = await insertCompany(db, LEVER);
    await crawl(deps, c, await newRun(db));
    await afterCrawlTag(deps, c, 1, 1000);
    expect(sent).toEqual([]);
    expect(await all(db, "SELECT key FROM meta WHERE key LIKE 'tag_stats:%'")).toEqual([]);
  });
});

describe("large boards", () => {
  const big = () => [
    leverJob("a1", "Software Engineer", ENG_TEXT),
    leverJob("a2", "Filler Role", "x ".repeat(CRAWL.tagMaxListBytes)),
  ];

  it("the crawl does not queue a round for a board whose list is over the limit; it counts skipped_large", async () => {
    const ats = mockAts({ [listUrl(LEVER)]: big() });
    const sent: CrawlMessage[] = [];
    const deps = depsFor(ats.fetch, sent);
    const c = await insertCompany(db, LEVER);
    await crawl(deps, c, await newRun(db));
    expect(sent).toEqual([]);
    const rep = await tagReport(db, DAY);
    expect(rep).toMatchObject({ tagged: 0, skippedLarge: 1, pending: 1 });
    expect((await row("Software Engineer"))!.skills).toBeNull();
  });

  it("a round that finds the list over the limit writes no tags and counts the pending postings", async () => {
    const ats = mockAts({ [listUrl(LEVER)]: big() });
    const deps = depsFor(ats.fetch);
    const c = await insertCompany(db, LEVER);
    await crawl(deps, c, await newRun(db));
    const r = await runTagRound(deps, c, 1, 1);
    expect(r).toMatchObject({ tagged: 0, skippedLarge: 1, queued: false });
    expect((await row("Software Engineer"))!.skills).toBeNull();
  });
});

describe("the crawl report", () => {
  it("shows tagged, pending, failed and skipped_large for the day", async () => {
    const ats = mockAts({
      [listUrl(LEVER)]: [
        leverJob("a1", "Software Engineer", ENG_TEXT),
        leverJob("a2", "Data Engineer", DATA_TEXT),
      ],
    });
    const deps = depsFor(ats.fetch, [], { tagBatch: 1 });
    const c = await insertCompany(db, LEVER);
    await crawl(deps, c, await newRun(db));
    await runTagRound(deps, c, 1, 1);
    expect(await tagReport(db, DAY)).toEqual({ tagged: 1, failed: 0, skippedLarge: 0, pending: 1 });
  });
});
