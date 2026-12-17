import { describe, expect, it } from "vitest";
import {
  changeHash,
  diffBoard,
  hashFields,
  pendingDetailCandidates,
  type ExistingPosting,
  type FetchedJob,
  type PostingFields,
} from "../../src/crawl";
import { NO_SALARY } from "../../src/crawl";
import { normalizeLocation, normalizeTitle } from "@tlda/shared";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();

function job(over: Partial<FetchedJob> & { id: string }): FetchedJob {
  return {
    title: "Software Engineer",
    department: "Engineering",
    locationRaw: "San Francisco, CA",
    employmentType: "Full-time",
    url: `https://x.test/${over.id}`,
    postedAt: null,
    remoteHint: null,
    salary: null,
    salaryText: null,
    ...over,
  };
}

/** A stored row consistent with `job(...)`, so an identical fetch is "unchanged". */
function rowFor(j: FetchedJob, over: Partial<ExistingPosting> = {}): ExistingPosting {
  const f: Pick<PostingFields, "title" | "department" | "location_raw" | "employment_type"> = {
    title: j.title,
    department: j.department,
    location_raw: j.locationRaw,
    employment_type: j.employmentType,
  };
  const base: ExistingPosting = {
    id: Number(j.id.replace(/\D/g, "")) || 1,
    ats_job_id: j.id,
    title: j.title,
    title_norm: normalizeTitle(j.title),
    department: j.department,
    location_raw: j.locationRaw,
    location_norm: j.locationRaw ? normalizeLocation(j.locationRaw).norm : null,
    employment_type: j.employmentType,
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    salary_period: null,
    salary_source: "none",
    detail_status: "done", // its description was read at insert
    change_hash: "",
    missing_since: null,
    closed_at: null,
    first_seen_at: ago(30),
  };
  base.change_hash = changeHash({
    ...f,
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    salary_period: null,
  });
  return { ...base, ...over };
}

const diff = (
  existing: ExistingPosting[],
  fetched: FetchedJob[],
  extra: { baselineCrawl?: boolean; details?: Map<string, never> } = {},
) =>
  diffBoard({
    existing,
    fetched,
    now: NOW,
    baselineCrawl: extra.baselineCrawl ?? false,
    ats: "lever",
  });

describe("diff table", () => {
  it("new id, no match: insert + opened event", () => {
    const d = diff([], [job({ id: "a1" })]);
    expect(d.inserts).toHaveLength(1);
    expect(d.inserts[0]).toMatchObject({
      ats_job_id: "a1",
      first_seen_at: NOW.toISOString(),
      baseline: 0,
      repost_of_id: null,
      title_norm: "software engineer",
      location_norm: "san francisco, ca",
      remote: 0,
    });
    expect(d.events).toEqual([{ job: "a1", kind: "opened", at: NOW.toISOString(), detail: null }]);
    expect(d.stats).toMatchObject({ opened: 1, seen: 1 });
    expect(d.openCount).toBe(1);
  });

  it("baseline is set only on the company's first successful crawl, with no opened event", () => {
    const first = diff([], [job({ id: "a1" })], { baselineCrawl: true });
    expect(first.inserts[0]!.baseline).toBe(1);
    expect(first.events).toEqual([]);
    const later = diff([], [job({ id: "a1" })], { baselineCrawl: false });
    expect(later.inserts[0]!.baseline).toBe(0);
  });

  it("new id matching a posting closed <= 90 days ago: repost link + reposted event", () => {
    const old = job({ id: "old1" });
    const prev = rowFor(old, { id: 7, closed_at: ago(10), missing_since: ago(10) });
    const d = diff([prev], [job({ id: "new1", title: "Sr. Software Engineer (R999)" })]);
    // title differs ("sr" expands, code stripped) -> "senior software engineer": not the same key
    expect(d.inserts[0]!.repost_of_id).toBeNull();

    const d2 = diff([prev], [job({ id: "new1", title: "Software Engineer - R12345" })]);
    expect(d2.inserts[0]!.repost_of_id).toBe(7);
    expect(d2.events).toEqual([
      {
        job: "new1",
        kind: "reposted",
        at: NOW.toISOString(),
        detail: JSON.stringify({ previous_id: 7, days_since_close: 10 }),
      },
    ]);
    expect(d2.stats.reposted).toBe(1);
  });

  it("links the most recently closed match", () => {
    const j = job({ id: "x" });
    const older = rowFor(j, { id: 1, ats_job_id: "o1", closed_at: ago(40) });
    const newer = rowFor(j, { id: 2, ats_job_id: "o2", closed_at: ago(5) });
    const d = diff([older, newer], [job({ id: "n1" })]);
    expect(d.inserts[0]!.repost_of_id).toBe(2);
  });

  it("no repost after the 90-day window", () => {
    const prev = rowFor(job({ id: "old1" }), { id: 7, closed_at: ago(91) });
    const d = diff([prev], [job({ id: "new1" })]);
    expect(d.inserts[0]!.repost_of_id).toBeNull();
    expect(d.events[0]!.kind).toBe("opened");
  });

  it("repost within the window at exactly 90 days", () => {
    const prev = rowFor(job({ id: "old1" }), { id: 7, closed_at: ago(90) });
    expect(diff([prev], [job({ id: "new1" })]).inserts[0]!.repost_of_id).toBe(7);
  });

  it("a different location is not a repost", () => {
    const prev = rowFor(job({ id: "old1" }), { id: 7, closed_at: ago(3) });
    const d = diff([prev], [job({ id: "new1", locationRaw: "New York, NY" })]);
    expect(d.inserts[0]!.repost_of_id).toBeNull();
  });

  it("new id matching an OPEN posting: opened, no link (several openings are normal)", () => {
    const open = rowFor(job({ id: "a1" }), { id: 1 });
    const d = diff([open], [job({ id: "a1" }), job({ id: "a2" })]);
    expect(d.inserts).toHaveLength(1);
    expect(d.inserts[0]!.repost_of_id).toBeNull();
    expect(d.events).toEqual([{ job: "a2", kind: "opened", at: NOW.toISOString(), detail: null }]);
  });

  it("known id, tracked fields changed: update + edited event with old -> new", () => {
    const before = job({ id: "a1" });
    const open = rowFor(before, { id: 1 });
    const after = job({ id: "a1", title: "Staff Software Engineer", locationRaw: "Remote - US" });
    const d = diff([open], [after]);
    expect(d.updates).toHaveLength(1);
    expect(d.updates[0]).toMatchObject({ id: 1, title: "Staff Software Engineer", remote: 1 });
    expect(d.updates[0]!.change_hash).not.toBe(open.change_hash);
    const detail = JSON.parse(d.events[0]!.detail!);
    expect(d.events[0]!.kind).toBe("edited");
    expect(detail.fields).toEqual(["title", "location"]);
    expect(detail.changes.title).toEqual(["Software Engineer", "Staff Software Engineer"]);
    expect(detail.changes.location).toEqual(["San Francisco, CA", "Remote - US"]);
  });

  it("edited detail lists names only for employment type, values for salary", () => {
    const before = job({ id: "a1" });
    const open = rowFor(before, { id: 1 });
    const after = job({
      id: "a1",
      employmentType: "Contract",
      salary: {
        min: 10_000_000,
        max: 12_000_000,
        currency: "USD",
        period: "year",
        source: "structured",
      },
    });
    const d = diff([open], [after]);
    const detail = JSON.parse(d.events[0]!.detail!);
    expect(detail.fields).toEqual(["employment_type", "salary"]);
    expect(detail.changes.employment_type).toBeUndefined();
    expect(detail.changes.salary[1]).toEqual({
      min: 10_000_000,
      max: 12_000_000,
      currency: "USD",
      period: "year",
    });
    expect(d.updates[0]).toMatchObject({ salary_min: 10_000_000, salary_source: "structured" });
  });

  it("known id, unchanged: no write, no event", () => {
    const j = job({ id: "a1" });
    const d = diff([rowFor(j, { id: 1 })], [j]);
    expect(d.inserts).toEqual([]);
    expect(d.updates).toEqual([]);
    expect(d.events).toEqual([]);
    expect(d.markMissing.length + d.clearMissing.length + d.closes.length + d.reopens.length).toBe(
      0,
    );
    expect(d.openCount).toBe(1);
  });

  it("changes to the url or the posted date alone are not edits", () => {
    const j = job({ id: "a1" });
    const d = diff(
      [rowFor(j, { id: 1 })],
      [{ ...j, url: "https://other.test/a1", postedAt: ago(1) }],
    );
    expect(d.updates).toEqual([]);
    expect(d.events).toEqual([]);
  });

  it("open id seen again after one miss: missing_since cleared, no event", () => {
    const j = job({ id: "a1" });
    const d = diff([rowFor(j, { id: 1, missing_since: ago(1) })], [j]);
    expect(d.clearMissing).toEqual([1]);
    expect(d.events).toEqual([]);
    expect(d.openCount).toBe(1);
  });

  it("open id absent, first miss: missing_since set, still open", () => {
    const d = diff([rowFor(job({ id: "a1" }), { id: 1 })], []);
    expect(d.markMissing).toEqual([1]);
    expect(d.closes).toEqual([]);
    expect(d.events).toEqual([]);
    expect(d.openCount).toBe(1);
  });

  it("open id absent, second consecutive miss: closed at missing_since + closed event", () => {
    const since = ago(1);
    const d = diff([rowFor(job({ id: "a1" }), { id: 1, missing_since: since })], []);
    expect(d.closes).toEqual([1]);
    expect(d.events).toEqual([{ job: "a1", kind: "closed", at: since, detail: null }]);
    expect(d.stats.closed).toBe(1);
    expect(d.openCount).toBe(0);
  });

  it("closed id reappears: reopened event, reopen write", () => {
    const j = job({ id: "a1" });
    const d = diff([rowFor(j, { id: 1, closed_at: ago(5) })], [j]);
    expect(d.reopens).toEqual([1]);
    expect(d.events).toEqual([
      { job: "a1", kind: "reopened", at: NOW.toISOString(), detail: null },
    ]);
    expect(d.inserts).toEqual([]);
    expect(d.openCount).toBe(1);
  });

  it("a reopened id is not used as a repost source for another new id", () => {
    const j = job({ id: "a1" });
    const d = diff([rowFor(j, { id: 1, closed_at: ago(5) })], [j, job({ id: "b2" })]);
    expect(d.inserts[0]!.repost_of_id).toBeNull();
  });

  it("an already-closed posting that stays absent is left alone", () => {
    const d = diff([rowFor(job({ id: "a1" }), { id: 1, closed_at: ago(5) })], []);
    expect(d.closes).toEqual([]);
    expect(d.markMissing).toEqual([]);
    expect(d.events).toEqual([]);
  });

  it("duplicate ids in one list are inserted once", () => {
    const d = diff([], [job({ id: "a1" }), job({ id: "a1", title: "Other" })]);
    expect(d.inserts).toHaveLength(1);
    expect(d.stats.seen).toBe(1);
  });
});

describe("live swaps (repost at disappearance)", () => {
  const old = job({ id: "old1" });
  it("same crawl: the old id vanishes and a new id appears -> reposted, old closed now", () => {
    const row = rowFor(old, { id: 7 });
    const d = diff([row], [job({ id: "new1" })]);
    expect(d.inserts[0]!.repost_of_id).toBe(7);
    expect(d.closes).toEqual([7]);
    expect(d.markMissing).toEqual([]);
    expect(d.events).toEqual([
      { job: "old1", kind: "closed", at: NOW.toISOString(), detail: null },
      {
        job: "new1",
        kind: "reposted",
        at: NOW.toISOString(),
        detail: JSON.stringify({ previous_id: 7, days_since_close: 0 }),
      },
    ]);
    expect(d.openCount).toBe(1);
    expect(d.stats).toMatchObject({ closed: 1, reposted: 1, opened: 1 });
  });

  it("already missing once: closed at its missing_since, days counted from then", () => {
    const row = rowFor(old, { id: 7, missing_since: ago(2) });
    const d = diff([row], [job({ id: "new1" })]);
    expect(d.closes).toEqual([7]);
    expect(d.events[0]).toEqual({ job: "old1", kind: "closed", at: ago(2), detail: null });
    expect(JSON.parse(d.events[1]!.detail!)).toEqual({ previous_id: 7, days_since_close: 2 });
  });

  it("a new id matching a posting that is still present stays opened, no link", () => {
    const d = diff([rowFor(old, { id: 7 })], [old, job({ id: "new1" })]);
    expect(d.inserts[0]!.repost_of_id).toBeNull();
    expect(d.closes).toEqual([]);
    expect(d.events).toEqual([
      { job: "new1", kind: "opened", at: NOW.toISOString(), detail: null },
    ]);
  });

  it("two openings with the same title, one still present: only the absent one is paired", () => {
    const a = rowFor(job({ id: "a" }), { id: 1 });
    const b = rowFor(job({ id: "b" }), { id: 2 });
    const d = diff([a, b], [job({ id: "b" }), job({ id: "new1" })]);
    expect(d.inserts[0]!.repost_of_id).toBe(1);
    expect(d.closes).toEqual([1]);
  });

  it("pairs one to one, most recently first-seen old posting first", () => {
    const a = rowFor(job({ id: "a" }), { id: 1, first_seen_at: ago(50) });
    const b = rowFor(job({ id: "b" }), { id: 2, first_seen_at: ago(5) });
    const d = diff([a, b], [job({ id: "n1" }), job({ id: "n2" }), job({ id: "n3" })]);
    expect(d.inserts.map((i) => i.repost_of_id)).toEqual([2, 1, null]);
    expect(d.closes.sort()).toEqual([1, 2]);
    expect(d.events.filter((e) => e.kind === "opened").map((e) => e.job)).toEqual(["n3"]);
  });

  it("a different location does not pair; the old posting just goes missing", () => {
    const d = diff([rowFor(old, { id: 7 })], [job({ id: "new1", locationRaw: "Austin, TX" })]);
    expect(d.inserts[0]!.repost_of_id).toBeNull();
    expect(d.markMissing).toEqual([7]);
  });

  it("prefers a live swap over an already-closed match", () => {
    const closed = rowFor(job({ id: "c" }), { id: 3, closed_at: ago(5) });
    const d = diff([closed, rowFor(old, { id: 7 })], [job({ id: "new1" })]);
    expect(d.inserts[0]!.repost_of_id).toBe(7);
  });
});

describe("closed repost targets are one-to-one", () => {
  it("two new ids with the same role link to different closed postings, then to none", () => {
    const j = job({ id: "x" });
    const c1 = rowFor(j, { id: 1, ats_job_id: "c1", closed_at: ago(5) });
    const c2 = rowFor(j, { id: 2, ats_job_id: "c2", closed_at: ago(9) });
    const d = diff([c1, c2], [job({ id: "n1" }), job({ id: "n2" }), job({ id: "n3" })]);
    expect(d.inserts.map((i) => i.repost_of_id)).toEqual([1, 2, null]);
  });
});

describe("salary merge", () => {
  const sal = { min: 9_000_000, max: 11_000_000, currency: "USD", period: "year" as const };
  const stored = (over: Partial<ExistingPosting> = {}) => {
    const j = job({ id: "a1" });
    const r = rowFor(j, {
      id: 1,
      salary_min: sal.min,
      salary_max: sal.max,
      salary_currency: "USD",
      salary_period: "year",
      salary_source: "parsed",
      ...over,
    });
    r.change_hash = changeHash(r);
    return r;
  };

  it("a Greenhouse list (salary undefined) keeps stored pay and writes nothing", () => {
    const r = stored({ detail_status: "done" });
    const d = diffBoard({
      existing: [r],
      fetched: [job({ id: "a1", salary: undefined })],
      now: NOW,
      baselineCrawl: false,
      ats: "greenhouse",
    });
    expect(d.updates).toEqual([]);
  });

  it("a new Greenhouse posting is pending; with a detail result it is done and carries pay", () => {
    const pending = diffBoard({
      existing: [],
      fetched: [job({ id: "g1", salary: undefined })],
      now: NOW,
      baselineCrawl: false,
      ats: "greenhouse",
    });
    expect(pending.inserts[0]).toMatchObject({ detail_status: "pending", salary_source: "none" });

    const done = diffBoard({
      existing: [],
      fetched: [job({ id: "g1", salary: undefined })],
      details: new Map([["g1", { ...sal, source: "structured" as const }]]),
      now: NOW,
      baselineCrawl: false,
      ats: "greenhouse",
    });
    expect(done.inserts[0]).toMatchObject({
      detail_status: "done",
      salary_min: sal.min,
      salary_source: "structured",
    });
  });

  it("a pending stored posting is enriched silently: update, no edited event", () => {
    const r = stored({
      detail_status: "pending",
      salary_min: null,
      salary_max: null,
      salary_currency: null,
      salary_period: null,
      salary_source: "none",
    });
    r.change_hash = changeHash(r);
    const d = diffBoard({
      existing: [r],
      fetched: [job({ id: "a1", salary: undefined })],
      details: new Map([["a1", { ...sal, source: "structured" as const }]]),
      now: NOW,
      baselineCrawl: false,
      ats: "greenhouse",
    });
    expect(d.updates).toHaveLength(1);
    expect(d.updates[0]).toMatchObject({ detail_status: "done", salary_min: sal.min });
    expect(d.events).toEqual([]);
    expect(d.stats.enriched).toBe(1);
  });

  it("a detail 404 marks the posting n/a", () => {
    const r = stored({
      detail_status: "pending",
      salary_min: null,
      salary_max: null,
      salary_currency: null,
      salary_period: null,
      salary_source: "none",
    });
    r.change_hash = changeHash(r);
    const d = diffBoard({
      existing: [r],
      fetched: [job({ id: "a1", salary: undefined })],
      details: new Map([["a1", "n/a" as const]]),
      now: NOW,
      baselineCrawl: false,
      ats: "greenhouse",
    });
    expect(d.updates[0]).toMatchObject({ detail_status: "n/a" });
  });

  it("a pending posting without a detail result this run stays pending and unwritten", () => {
    const r = stored({
      detail_status: "pending",
      salary_min: null,
      salary_max: null,
      salary_currency: null,
      salary_period: null,
      salary_source: "none",
    });
    r.change_hash = changeHash(r);
    const d = diffBoard({
      existing: [r],
      fetched: [job({ id: "a1", salary: undefined })],
      now: NOW,
      baselineCrawl: false,
      ats: "greenhouse",
    });
    expect(d.updates).toEqual([]);
  });

  it("structured pay removed from the list clears a structured salary but not a parsed one", () => {
    const structured = stored({ salary_source: "structured" });
    const cleared = diff([structured], [job({ id: "a1", salary: null })]);
    expect(cleared.updates[0]).toMatchObject({ salary_min: null, salary_source: "none" });
    expect(JSON.parse(cleared.events[0]!.detail!).fields).toEqual(["salary"]);

    const parsed = stored({ salary_source: "parsed" });
    expect(diff([parsed], [job({ id: "a1", salary: null })]).updates).toEqual([]);
  });

  it("a new posting without structured pay is parsed from its text", () => {
    const d = diff(
      [],
      [job({ id: "n1", salary: null, salaryText: "Pay range: $100,000 - $120,000 per year" })],
    );
    expect(d.inserts[0]).toMatchObject({
      salary_min: 10_000_000,
      salary_max: 12_000_000,
      salary_source: "parsed",
    });
    const none = diff([], [job({ id: "n2", salary: null, salaryText: "Great perks" })]);
    expect(none.inserts[0]).toMatchObject({ salary_source: "none", salary_min: null });
  });

  const unpaid = (over: Partial<ExistingPosting> = {}) => {
    const r = stored({
      salary_source: "none",
      salary_min: null,
      salary_max: null,
      salary_currency: null,
      salary_period: null,
      ...over,
    });
    r.change_hash = changeHash(r);
    return r;
  };
  const paid = job({ id: "a1", salary: null, salaryText: "$100,000 - $120,000 per year" });

  it("reads the description once for rows stored before descriptions were read, without an edit", () => {
    const d = diff([unpaid({ detail_status: "n/a" })], [paid]);
    expect(d.updates[0]).toMatchObject({
      salary_min: 10_000_000,
      salary_source: "parsed",
      detail_status: "done",
    });
    expect(d.events).toEqual([]);
    expect(d.stats).toMatchObject({ enriched: 1, edited: 0 });
    // nothing found is recorded too, so it is read once and not on every crawl
    const none = diff([unpaid({ detail_status: "n/a" })], [{ ...paid, salaryText: "Great perks" }]);
    expect(none.updates[0]).toMatchObject({ salary_min: null, detail_status: "done" });
    expect(none.events).toEqual([]);
  });

  it("past the text budget a new posting is pending, and an older row is left alone", () => {
    const long = "x".repeat(60);
    const d = diffBoard({
      existing: [unpaid({ detail_status: "n/a" })],
      fetched: [
        job({ id: "n1", salary: null, salaryText: long }),
        job({ id: "n2", salary: null, salaryText: long }),
        paid,
      ],
      now: NOW,
      baselineCrawl: false,
      ats: "ashby",
      textChars: 100,
    });
    expect(d.inserts.map((i) => i.detail_status)).toEqual(["done", "pending"]);
    expect(d.updates.map((u) => u.detail_status)).toEqual(["done"]); // 60 + 28 characters still fit
    const tight = diffBoard({
      existing: [unpaid({ detail_status: "n/a" })],
      fetched: [job({ id: "n1", salary: null, salaryText: long }), paid],
      now: NOW,
      baselineCrawl: false,
      ats: "ashby",
      textChars: 70,
    });
    expect(tight.updates).toEqual([]);
  });

  it("a pay field filled in later is still an edit by the company", () => {
    const pay = {
      min: 1e7,
      max: 2e7,
      currency: "USD",
      period: "year",
      source: "structured",
    } as const;
    const d = diff([unpaid({ detail_status: "n/a" })], [job({ id: "a1", salary: pay })]);
    expect(d.events.map((e) => e.kind)).toEqual(["edited"]);
  });

  it("is not re-parsed once its description was read", () => {
    expect(diff([unpaid({ detail_status: "done" })], [paid]).updates).toEqual([]);
  });
});

describe("pendingDetailCandidates", () => {
  const f = (id: string, postedAt: string | null) => job({ id, postedAt, salary: undefined });
  it("picks new ids and stored pending ones, newest first, up to the limit", () => {
    const stored = [
      rowFor(f("1", null), { id: 1, detail_status: "pending" }),
      rowFor(f("2", null), { id: 2, detail_status: "done" }),
      rowFor(f("3", null), { id: 3, detail_status: "pending", closed_at: ago(2) }),
    ];
    const fetched = [
      f("1", "2026-12-01T00:00:00Z"),
      f("2", "2026-12-09T00:00:00Z"),
      f("3", "2026-12-09T00:00:00Z"),
      f("4", "2026-12-08T00:00:00Z"),
      f("5", "2026-12-05T00:00:00Z"),
    ];
    expect(pendingDetailCandidates(stored, fetched, 10).map((j) => j.id)).toEqual(["4", "5", "1"]);
    expect(pendingDetailCandidates(stored, fetched, 2).map((j) => j.id)).toEqual(["4", "5"]);
    expect(pendingDetailCandidates(stored, fetched, 0)).toEqual([]);
  });
});

describe("hashing", () => {
  it("is stable, hex, and sensitive to every part", () => {
    const a = hashFields(["a", null, 1]);
    expect(a).toMatch(/^[0-9a-f]{28}$/);
    expect(hashFields(["a", null, 1])).toBe(a);
    expect(hashFields(["a", null, 2])).not.toBe(a);
    expect(hashFields(["a", "", 1])).not.toBe(a);
  });
  it("ignores everything that is not a tracked field", () => {
    const base = {
      title: "t",
      department: null,
      location_raw: null,
      employment_type: null,
      salary_min: null,
      salary_max: null,
      salary_currency: null,
      salary_period: null,
    };
    expect(changeHash({ ...base, title: "u" })).not.toBe(changeHash(base));
    expect(NO_SALARY.source).toBe("none");
  });
});
