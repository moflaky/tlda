import { describe, expect, it } from "vitest";
import { CRAWL } from "@tlda/shared";
import {
  ashbyPay,
  detailEndpoint,
  fetchBoardList,
  fetchGreenhouseDetail,
  greenhousePay,
  htmlToText,
  leverPay,
  listEndpoint,
  textPay,
} from "../../src/crawl";
import { ASHBY, GH, LEVER, detailUrl, fixture, listUrl, mockAts } from "./helpers";

describe("endpoints", () => {
  it("uses the lightest public list endpoint per ATS", () => {
    expect(listUrl(GH)).toBe("https://boards-api.greenhouse.io/v1/boards/stripe/jobs");
    expect(listUrl(GH)).not.toContain("content=true");
    expect(listUrl(LEVER)).toBe("https://api.lever.co/v0/postings/outreach?mode=json");
    expect(listUrl(ASHBY)).toBe(
      "https://api.ashbyhq.com/posting-api/job-board/ramp?includeCompensation=true",
    );
    expect(detailEndpoint("stripe", "123")).toBe(
      "https://boards-api.greenhouse.io/v1/boards/stripe/jobs/123?pay_transparency=true",
    );
  });

  it("ATS_BASE_URL_OVERRIDE prefixes each provider, for lists and details", () => {
    expect(listEndpoint(LEVER, "http://localhost:9999/")).toBe(
      "http://localhost:9999/lever/v0/postings/outreach?mode=json",
    );
    expect(detailEndpoint("stripe", "1", "http://localhost:9999")).toBe(
      "http://localhost:9999/greenhouse/v1/boards/stripe/jobs/1?pay_transparency=true",
    );
  });
});

describe("fetchBoardList: parsing the recorded boards", () => {
  it("Greenhouse: ids, titles, locations, dates; no pay in the list", async () => {
    const body = fixture("greenhouse-stripe");
    const r = await fetchBoardList(GH, { fetch: mockAts({ [listUrl(GH)]: body }).fetch });
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.jobs).toHaveLength(body.jobs.length);
    expect(r.jobs[0]).toMatchObject({
      id: String(body.jobs[0].id),
      title: body.jobs[0].title,
      locationRaw: body.jobs[0].location.name,
      department: null,
      salary: undefined,
      url: body.jobs[0].absolute_url,
    });
    expect(r.jobs[0]!.postedAt).toBe(new Date(body.jobs[0].first_published).toISOString());
    expect(r.bytes).toBeGreaterThan(1000);
    expect(r.parseMs).toBeGreaterThanOrEqual(0);
  });

  it("Lever: team/commitment/location, createdAt as ISO, structured pay when given", async () => {
    const body = fixture("lever-outreach");
    const r = await fetchBoardList(LEVER, { fetch: mockAts({ [listUrl(LEVER)]: body }).fetch });
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.jobs).toHaveLength(body.length);
    const withPay = r.jobs.find((j) => j.salary)!;
    expect(withPay.salary).toMatchObject({ source: "structured", currency: "USD", period: "year" });
    const raw = body.find((j: { id: string }) => j.id === withPay.id);
    expect(withPay.salary!.min).toBe(raw.salaryRange.min * 100);
    expect(r.jobs[0]!.postedAt).toBe(new Date(body[0].createdAt).toISOString());
    expect(r.jobs[0]!.employmentType).toBe(body[0].categories.commitment);
    expect(r.jobs[0]!.remoteHint).toBe(body[0].workplaceType === "remote" ? true : null);
  });

  it("Lever: a posting with no structured pay carries its text for the parser", async () => {
    const body = fixture("lever-palantir");
    const r = await fetchBoardList(
      { provider: "lever", token: "palantir" },
      { fetch: mockAts({ [listUrl({ provider: "lever", token: "palantir" })]: body }).fetch },
    );
    if (r.status !== "ok") throw new Error(r.status);
    const j = r.jobs.find((x) => x.salaryText?.includes("$135,000 - $200,000/year"))!;
    expect(j.salary).toBeNull();
    expect(textPay(j.salaryText)).toMatchObject({
      min: 13_500_000,
      max: 20_000_000,
      currency: "USD",
      period: "year",
      source: "parsed",
    });
  });

  it("Ashby: department, employment type, structured pay; unlisted jobs are skipped", async () => {
    const body = fixture("ashby-ramp");
    body.jobs.push({ ...body.jobs[0], id: "unlisted-1", isListed: false });
    const r = await fetchBoardList(ASHBY, { fetch: mockAts({ [listUrl(ASHBY)]: body }).fetch });
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.jobs).toHaveLength(body.jobs.length - 1);
    expect(r.jobs.find((j) => j.id === "unlisted-1")).toBeUndefined();
    expect(r.jobs[0]).toMatchObject({
      title: body.jobs[0].title.trim(),
      department: body.jobs[0].department,
      employmentType: body.jobs[0].employmentType,
      salary: {
        source: "structured",
        currency: "USD",
        period: "year",
        min: 21_140_000,
        max: 29_060_000,
      },
    });
  });
});

describe("fetchBoardList: failure modes", () => {
  const ok = { jobs: [{ id: 1, title: "Eng", location: { name: "SF, CA" } }] };

  it("404 -> missing", async () => {
    const r = await fetchBoardList(GH, { fetch: mockAts({}).fetch });
    expect(r).toEqual({ status: "missing" });
  });

  it.each([429, 500, 502, 503])("%i -> retryable error", async (status) => {
    const r = await fetchBoardList(GH, { fetch: mockAts({ [listUrl(GH)]: status }).fetch });
    expect(r).toEqual({ status: "error", retryable: true, httpStatus: status });
  });

  it("403 -> error, not retryable", async () => {
    const r = await fetchBoardList(GH, { fetch: mockAts({ [listUrl(GH)]: 403 }).fetch });
    expect(r).toEqual({ status: "error", retryable: false, httpStatus: 403 });
  });

  it("a network error or timeout -> retryable error", async () => {
    const r = await fetchBoardList(GH, {
      fetch: mockAts({ [listUrl(GH)]: new Error("timeout") }).fetch,
    });
    expect(r).toMatchObject({ status: "error", retryable: true });
  });

  it("invalid JSON is retryable; a wrong shape is not", async () => {
    const bad = mockAts({ [listUrl(GH)]: () => new Response("<html>", { status: 200 }) });
    expect(await fetchBoardList(GH, { fetch: bad.fetch })).toMatchObject({
      status: "error",
      retryable: true,
    });
    const shape = mockAts({ [listUrl(GH)]: { nope: true } });
    expect(await fetchBoardList(GH, { fetch: shape.fetch })).toMatchObject({
      status: "error",
      retryable: false,
    });
  });

  it("a body over maxBytes is too_large and is not parsed", async () => {
    const r = await fetchBoardList(GH, {
      fetch: mockAts({ [listUrl(GH)]: ok }).fetch,
      maxBytes: 20,
    });
    expect(r).toMatchObject({ status: "too_large" });
  });

  it("a board with more postings than maxJobs is too_large after parsing", async () => {
    const body = fixture("greenhouse-stripe");
    const r = await fetchBoardList(GH, {
      fetch: mockAts({ [listUrl(GH)]: body }).fetch,
      maxJobs: body.jobs.length - 1,
    });
    expect(r.status).toBe("too_large");
    const ok = await fetchBoardList(GH, {
      fetch: mockAts({ [listUrl(GH)]: body }).fetch,
      maxJobs: body.jobs.length,
    });
    expect(ok.status).toBe("ok");
  });

  it("a declared content-length far over the cap is too_large without reading the body", async () => {
    let read = false;
    const fetch = async () => {
      const res = new Response("{}", { headers: { "content-length": "99999999" } });
      const text = res.text.bind(res);
      res.text = async () => ((read = true), text());
      return res;
    };
    const r = await fetchBoardList(GH, { fetch, maxBytes: 1000 });
    expect(r).toMatchObject({ status: "too_large", bytes: 99_999_999 });
    expect(read).toBe(false);
  });

  it("the default cap is maxBoardBytesGreenhouse for Greenhouse and maxBoardBytes for Lever and Ashby", async () => {
    const gh = { jobs: [], pad: "x".repeat(CRAWL.maxBoardBytesGreenhouse) };
    expect((await fetchBoardList(GH, { fetch: mockAts({ [listUrl(GH)]: gh }).fetch })).status).toBe(
      "too_large",
    );
    // the same size is fine for Ashby, whose lists parse about 4x cheaper per MB
    const ashby = { jobs: [], pad: "x".repeat(CRAWL.maxBoardBytesGreenhouse) };
    expect(
      (await fetchBoardList(ASHBY, { fetch: mockAts({ [listUrl(ASHBY)]: ashby }).fetch })).status,
    ).toBe("ok");
    const huge = { jobs: [], pad: "x".repeat(CRAWL.maxBoardBytes) };
    expect(
      (await fetchBoardList(ASHBY, { fetch: mockAts({ [listUrl(ASHBY)]: huge }).fetch })).status,
    ).toBe("too_large");
  });

  describe("chunks", () => {
    const body = fixture("lever-palantir") as { id: string }[]; // 40 postings
    const sorted = body.map((j) => j.id).sort();
    const ctx = (chunkJobs: number) => ({
      fetch: mockAts({ [listUrl(LEVER)]: body }).fetch,
      chunkJobs,
    });

    it("a board that fits in one chunk is returned whole, in the vendor's order, with next = null", async () => {
      const r = await fetchBoardList(LEVER, ctx(100));
      if (r.status !== "ok") throw new Error("not ok");
      expect(r.jobs.map((j) => j.id)).toEqual(body.map((j) => j.id));
      expect(r.next).toBeNull();
      expect(r.allIds).toEqual(sorted);
    });

    it("walks the sorted ids with an id cursor; every chunk sees the whole id set", async () => {
      const seen: string[] = [];
      let after: string | undefined;
      for (let i = 0; i < 10; i++) {
        const r = await fetchBoardList(LEVER, ctx(15), { after });
        if (r.status !== "ok") throw new Error("not ok");
        expect(r.allIds).toEqual(sorted);
        seen.push(...r.jobs.map((j) => j.id));
        if (r.next === null) break;
        expect(r.next).toBe(r.jobs[r.jobs.length - 1]!.id);
        after = r.next;
      }
      expect(seen).toEqual(sorted); // disjoint, complete, in id order
    });

    it("exactly chunkJobs postings left is the last chunk, and a cursor past the end is an empty last chunk", async () => {
      const r = await fetchBoardList(LEVER, ctx(10), { after: sorted[29] });
      if (r.status !== "ok") throw new Error("not ok");
      expect(r.jobs).toHaveLength(10);
      expect(r.next).toBeNull();
      const end = await fetchBoardList(LEVER, ctx(10), { after: "zzzz" });
      if (end.status !== "ok") throw new Error("not ok");
      expect(end.jobs).toEqual([]);
      expect(end.next).toBeNull();
      expect(end.allIds).toEqual(sorted);
    });

    it("duplicates and unusable entries are not ids; the ceiling is maxBoardJobs", async () => {
      const dup = [body[0], body[0], { ...body[1], text: "" }, ...body.slice(2)];
      const r = await fetchBoardList(LEVER, {
        fetch: mockAts({ [listUrl(LEVER)]: dup }).fetch,
        chunkJobs: 100,
      });
      if (r.status !== "ok") throw new Error("not ok");
      expect(r.allIds).toHaveLength(39); // 40 entries: one duplicate, one without a title
      expect(CRAWL.maxBoardJobs).toBeGreaterThan(CRAWL.chunkJobs * 4);
      const over = await fetchBoardList(LEVER, { ...ctx(10), maxJobs: 39 });
      expect(over.status).toBe("too_large");
    });
  });

  it("sends the generic user agent and nothing personal", async () => {
    const m = mockAts({ [listUrl(GH)]: ok });
    await fetchBoardList(GH, { fetch: m.fetch });
    expect(m.calls[0]!.headers["user-agent"]).toBe(CRAWL.userAgent);
    expect(JSON.stringify(m.calls[0]!.headers)).not.toMatch(/@|cookie|authorization/i);
  });

  it("passes the timeout signal factory to every fetch", async () => {
    const seen: (AbortSignal | undefined)[] = [];
    const fetch = async (_u: string, init?: RequestInit) => {
      seen.push(init?.signal ?? undefined);
      return new Response(JSON.stringify(ok));
    };
    await fetchBoardList(GH, { fetch, signal: () => AbortSignal.timeout(CRAWL.fetchTimeoutMs) });
    expect(seen[0]).toBeInstanceOf(AbortSignal);
  });
});

describe("structured pay mapping", () => {
  it("Greenhouse pay_input_ranges: cents, currency, period from the range title", () => {
    expect(
      greenhousePay([
        {
          min_cents: 16_800_000,
          max_cents: 20_300_000,
          currency_type: "USD",
          title: "USA Annual Base Pay Hiring Range",
        },
      ]),
    ).toEqual({
      min: 16_800_000,
      max: 20_300_000,
      currency: "USD",
      period: "year",
      source: "structured",
    });
    // monthly MXN: 147,000 - 183,000 per month -> annualized x12, period kept
    expect(
      greenhousePay([
        {
          min_cents: 14_700_000,
          max_cents: 18_300_000,
          currency_type: "MXN",
          title: "Mexico Monthly Pay Range",
        },
      ]),
    ).toEqual({
      min: 176_400_000,
      max: 219_600_000,
      currency: "MXN",
      period: "month",
      source: "structured",
    });
    expect(
      greenhousePay([
        { min_cents: 5_500, max_cents: 6_500, currency_type: "USD", title: "Hourly Pay Range" },
      ]),
    ).toMatchObject({ min: 5_500 * 2080, max: 6_500 * 2080, period: "hour" });
  });

  it("Greenhouse: first valid range wins; junk and empty give null", () => {
    expect(greenhousePay([])).toBeNull();
    expect(greenhousePay(null)).toBeNull();
    expect(
      greenhousePay([{ min_cents: 1, max_cents: 2, currency_type: "USD", title: "x" }, "junk"]),
    ).toBeNull();
    expect(
      greenhousePay([
        { min_cents: null, max_cents: null, currency_type: "USD", title: "x" },
        { min_cents: 10_000_000, max_cents: 12_000_000, currency_type: "usd", title: "Annual" },
      ]),
    ).toMatchObject({ min: 10_000_000, currency: "USD" });
  });

  it("Lever salaryRange: major units to cents, interval to period", () => {
    expect(
      leverPay({ min: 80000, max: 160000, currency: "USD", interval: "per-year-salary" }),
    ).toEqual({
      min: 8_000_000,
      max: 16_000_000,
      currency: "USD",
      period: "year",
      source: "structured",
    });
    expect(
      leverPay({ min: 40, max: 55, currency: "USD", interval: "per-hour-wage" }),
    ).toMatchObject({
      period: "hour",
      min: 4_000 * 2080,
    });
    expect(
      leverPay({ min: 8000, max: 9000, currency: "GBP", interval: "per-month-salary" }),
    ).toMatchObject({
      period: "month",
      min: 800_000 * 12,
    });
    expect(leverPay({ min: 10, max: 20, currency: "USD", interval: "one-time-bonus" })).toBeNull();
    expect(leverPay({ min: 10, max: 20, currency: "USD", interval: "per-week-salary" })).toBeNull();
    expect(leverPay(undefined)).toBeNull();
  });

  it("Ashby compensation: the Salary component, interval to period", () => {
    const comp = (interval: string, min: number | null, max: number | null, type = "Salary") => ({
      summaryComponents: [
        {
          compensationType: "EquityPercentage",
          interval: "NONE",
          currencyCode: null,
          minValue: null,
          maxValue: null,
        },
        { compensationType: type, interval, currencyCode: "USD", minValue: min, maxValue: max },
      ],
    });
    expect(ashbyPay(comp("1 YEAR", 211400, 290600))).toEqual({
      min: 21_140_000,
      max: 29_060_000,
      currency: "USD",
      period: "year",
      source: "structured",
    });
    expect(ashbyPay(comp("1 HOUR", 50, 70))).toMatchObject({ period: "hour", min: 5_000 * 2080 });
    expect(ashbyPay(comp("1 YEAR", 150000, null))).toMatchObject({
      min: 15_000_000,
      max: 15_000_000,
    });
    expect(ashbyPay(comp("NONE", 1, 2))).toBeNull();
    expect(ashbyPay(comp("1 YEAR", 1, 2, "Bonus"))).toBeNull();
    expect(ashbyPay(null)).toBeNull();
    // falls back to the first tier's components
    expect(
      ashbyPay({
        compensationTiers: [
          {
            components: [
              {
                compensationType: "Salary",
                interval: "1 YEAR",
                currencyCode: "USD",
                minValue: 100000,
                maxValue: 120000,
              },
            ],
          },
        ],
      }),
    ).toMatchObject({ min: 10_000_000 });
  });

  it("every recorded Ramp posting with compensation maps to a plausible yearly range", async () => {
    const body = fixture("ashby-ramp");
    const r = await fetchBoardList(ASHBY, { fetch: mockAts({ [listUrl(ASHBY)]: body }).fetch });
    if (r.status !== "ok") throw new Error(r.status);
    const paid = r.jobs.filter((j) => j.salary);
    expect(paid.length).toBeGreaterThan(3);
    for (const j of paid) {
      expect(j.salary!.min).toBeLessThanOrEqual(j.salary!.max!);
      expect(Number.isInteger(j.salary!.min)).toBe(true);
    }
  });

  it("Notion publishes an empty compensation object: no pay, not an error", async () => {
    const board = { provider: "ashby" as const, token: "notion" };
    const body = fixture("ashby-notion");
    const r = await fetchBoardList(board, { fetch: mockAts({ [listUrl(board)]: body }).fetch });
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.jobs).toHaveLength(body.jobs.length);
    expect(r.jobs.every((j) => j.salary === null)).toBe(true);
  });
});

describe("Greenhouse detail fetch", () => {
  const stripeDetails = fixture("greenhouse-stripe-details");
  const airbnbDetails = fixture("greenhouse-airbnb-details");

  it("reads structured pay_input_ranges from a recorded detail", async () => {
    const id = "8381807";
    const m = mockAts({ [detailUrl("airbnb", id)]: airbnbDetails[id] });
    const r = await fetchGreenhouseDetail("airbnb", id, { fetch: m.fetch });
    expect(r).toEqual({
      status: "ok",
      salary: {
        min: 16_800_000,
        max: 20_300_000,
        currency: "USD",
        period: "year",
        source: "structured",
      },
    });
  });

  it("falls back to the parser over the description text when there are no ranges", async () => {
    const content =
      "&lt;p&gt;Pay range: &lt;strong&gt;$150,000 &amp;ndash; $190,000&lt;/strong&gt; per year&lt;/p&gt;";
    const m = mockAts({ [detailUrl("acme", "1")]: { id: 1, pay_input_ranges: [], content } });
    const r = await fetchGreenhouseDetail("acme", "1", { fetch: m.fetch });
    expect(r).toEqual({
      status: "ok",
      salary: {
        min: 15_000_000,
        max: 19_000_000,
        currency: "USD",
        period: "year",
        source: "parsed",
      },
    });
  });

  it("a recorded detail with no pay anywhere is source none", async () => {
    const id = Object.keys(stripeDetails)[0]!;
    const m = mockAts({ [detailUrl("stripe", id)]: stripeDetails[id] });
    const r = await fetchGreenhouseDetail("stripe", id, { fetch: m.fetch });
    expect(r).toMatchObject({ status: "ok", salary: { source: "none", min: null } });
  });

  it("404 -> gone; 429/5xx -> retryable error; network -> retryable error", async () => {
    expect(await fetchGreenhouseDetail("a", "1", { fetch: mockAts({}).fetch })).toEqual({
      status: "gone",
    });
    expect(
      await fetchGreenhouseDetail("a", "1", {
        fetch: mockAts({ [detailUrl("a", "1")]: 429 }).fetch,
      }),
    ).toEqual({
      status: "error",
      retryable: true,
    });
    expect(
      await fetchGreenhouseDetail("a", "1", {
        fetch: mockAts({ [detailUrl("a", "1")]: 403 }).fetch,
      }),
    ).toEqual({
      status: "error",
      retryable: false,
    });
    expect(
      await fetchGreenhouseDetail("a", "1", {
        fetch: mockAts({ [detailUrl("a", "1")]: new Error("x") }).fetch,
      }),
    ).toEqual({ status: "error", retryable: true });
  });
});

describe("htmlToText", () => {
  it("decodes the double-escaped Greenhouse HTML to plain text", () => {
    expect(
      htmlToText(
        "&lt;p&gt;Fish &amp;amp; chips&lt;/p&gt;&lt;ul&gt;&lt;li&gt;a&lt;/li&gt;&lt;/ul&gt;",
      ),
    ).toBe("Fish & chips\n a".replace("\n a", "\na"));
    expect(htmlToText("<p>x&nbsp;&#36;5 &#x24;6</p>")).toBe("x $5 $6");
  });
});
