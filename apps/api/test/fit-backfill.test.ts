import { describe, expect, it } from "vitest";
import { CRAWL, SKILLS_VERSION } from "@tlda/shared";
import { fetchBoardList } from "../src/crawl/ats";
import { skillsJson } from "../src/crawl/tag";
import {
  boardUrl,
  chunk,
  getBoard,
  groupByBoard,
  pendingSql,
  runBackfill,
  textsFromBoard,
  updateStatement,
  type PendingRow,
} from "../scripts/fitBackfill-core";

// All posting text below is invented for these tests.
const TEXT =
  "Requirements:\n- 5+ years of experience writing Python\n- Strong TypeScript\nNice to have:\n- Kubernetes";
const row = (id: number, ats: PendingRow["ats"], token: string, job: string): PendingRow => ({
  id,
  ats_job_id: job,
  title: "Software Engineer",
  ats,
  board_token: token,
});
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const sleep = async () => undefined;

describe("grouping and paging", () => {
  it("groups pending rows by board in first-seen order", () => {
    const g = groupByBoard([
      row(1, "lever", "a", "x"),
      row(2, "greenhouse", "a", "y"),
      row(3, "lever", "a", "z"),
    ]);
    expect(g.map((b) => [b.ats, b.token, b.rows.map((r) => r.id)])).toEqual([
      ["lever", "a", [1, 3]],
      ["greenhouse", "a", [2]],
    ]);
  });

  it("reads open, qualifying, untagged-or-old rows with a keyset page", () => {
    const sql = pendingSql(40, 100);
    expect(sql).toContain("closed_at IS NULL");
    expect(sql).toContain("p.role IN (");
    expect(sql).toContain(`skills_version < ${SKILLS_VERSION}`);
    expect(sql).toContain("p.id > 40");
    expect(sql).toContain("LIMIT 100");
    expect(sql).not.toMatch(/UPDATE|DELETE|INSERT/i);
  });
});

describe("guarded UPDATE", () => {
  it("has exactly the guarded shape", () => {
    expect(updateStatement(7, '{"r":[]}')).toBe(
      `UPDATE postings SET skills='{"r":[]}', skills_version=${SKILLS_VERSION} WHERE id=7 AND (skills_version IS NULL OR skills_version < ${SKILLS_VERSION});`,
    );
  });

  it("doubles single quotes in the JSON", () => {
    const s = updateStatement(1, `{"r":["it's"]}`);
    expect(s).toContain(`'{"r":["it''s"]}'`);
    expect(s).not.toMatch(/[^']'it's/);
  });

  it("rejects a non-integer id", () => {
    expect(() => updateStatement(1.5, "{}")).toThrow();
    expect(() => updateStatement(Number("1; DROP"), "{}")).toThrow();
  });

  it("chunks statements", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

describe("text matches the Worker", () => {
  const lever = [
    {
      id: "l1",
      text: "Software Engineer",
      descriptionPlain: TEXT,
      lists: [{ text: "Extra", content: "<li>Rust</li><li>Go</li>" }],
      additionalPlain: "Benefits",
    },
  ];
  const ashby = {
    jobs: [{ id: "a1", title: "Software Engineer", descriptionPlain: TEXT, isListed: true }],
  };
  const gh = {
    jobs: [
      {
        id: 5,
        title: "Software Engineer",
        content: "&lt;p&gt;Strong TypeScript and Python&lt;/p&gt;",
      },
    ],
  };

  it.each([
    ["lever", lever, "l1"],
    ["ashby", ashby, "a1"],
  ] as const)("%s: same text as the Worker's list parser", async (ats, body, id) => {
    const res = await fetchBoardList(
      { provider: ats, token: "t" },
      { fetch: async () => json(body) },
    );
    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    const workerText = res.jobs.find((j) => j.id === id)!.tagText!();
    expect(textsFromBoard(ats, body).get(id)).toBe(workerText);
  });

  it("greenhouse: decodes the escaped content and tags it", () => {
    const t = textsFromBoard("greenhouse", gh).get("5");
    expect(t).toContain("Strong TypeScript and Python");
    expect(t).not.toContain("<p>");
  });

  it("caps the text at the Worker's 8,000 characters", () => {
    const filler = "x".repeat(CRAWL.tagTextChars);
    const late = textsFromBoard("ashby", {
      jobs: [{ id: "a1", title: "T", descriptionPlain: `${filler}\nRequirements:\n- Python` }],
    }).get("a1")!;
    const out = skillsJson(late, "Software Engineer");
    expect(out).toBe(skillsJson(late.slice(0, CRAWL.tagTextChars), "Software Engineer"));
    expect(out).not.toContain("python");
  });

  it("skips unlisted Ashby jobs", () => {
    expect(textsFromBoard("ashby", { jobs: [{ id: "u", isListed: false }] }).size).toBe(0);
  });
});

describe("runBackfill", () => {
  const body = (ids: string[]) => ({
    jobs: ids.map((id) => ({ id, title: "T", descriptionPlain: TEXT })),
  });

  it("one request per board, counts tagged and untagged", async () => {
    const urls: string[] = [];
    const groups = groupByBoard([
      row(1, "ashby", "a", "j1"),
      row(2, "ashby", "a", "j2"),
      row(3, "ashby", "a", "gone"),
      row(4, "ashby", "b", "k1"),
    ]);
    const r = await runBackfill(groups, 100, {
      sleep,
      fetch: async (u) => {
        urls.push(u);
        return json(u.includes("/a?") ? body(["j1", "j2"]) : body(["k1"]));
      },
    });
    expect(urls).toHaveLength(2);
    expect(urls[0]).toBe(boardUrl("ashby", "a"));
    expect(r).toMatchObject({ boards: 2, tagged: 3, untagged: 1, failedBoards: 0 });
    expect(r.statements).toHaveLength(3);
    expect(r.statements[0]).toMatch(/^UPDATE postings SET skills='/);
  });

  it("stops at the row cap", async () => {
    const rows = [1, 2, 3, 4, 5].map((i) => row(i, "ashby", "a", `j${i}`));
    const r = await runBackfill(groupByBoard(rows), 3, {
      sleep,
      fetch: async () => json(body(["j1", "j2", "j3", "j4", "j5"])),
    });
    expect(r.tagged).toBe(3);
    expect(r.statements.map((s) => /WHERE id=(\d+)/.exec(s)![1])).toEqual(["1", "2", "3"]);
  });

  it("never runs more than 4 board requests at once", async () => {
    let live = 0;
    let peak = 0;
    const groups = groupByBoard(
      Array.from({ length: 12 }, (_, i) => row(i + 1, "ashby", `b${i}`, "j")),
    );
    await runBackfill(groups, 100, {
      sleep,
      fetch: async () => {
        live++;
        peak = Math.max(peak, live);
        await new Promise((r) => setTimeout(r, 2));
        live--;
        return json(body(["j"]));
      },
    });
    expect(peak).toBeLessThanOrEqual(4);
  });

  it("leaves postings of an unfetchable board pending (no statements)", async () => {
    const r = await runBackfill(groupByBoard([row(1, "lever", "a", "x")]), 10, {
      sleep,
      fetch: async () => json({}, 404),
    });
    expect(r).toMatchObject({ failedBoards: 1, tagged: 0, statements: [] });
  });
});

describe("getBoard back-off", () => {
  it("retries 429 and 5xx with growing waits, then succeeds", async () => {
    const waits: number[] = [];
    const statuses = [429, 503];
    const fetchSeq = async () => {
      const s = statuses.shift();
      return s ? json({}, s) : json({ jobs: [] });
    };
    const out = await getBoard("ashby", "a", {
      fetch: fetchSeq,
      sleep: async (ms) => void waits.push(ms),
    });
    expect(out).toEqual({ jobs: [] });
    expect(waits).toEqual([1000, 2000]);
  });

  it("gives up after the retries and uses the generic User-Agent", async () => {
    let ua = "";
    const out = await getBoard("lever", "a", {
      retries: 1,
      sleep,
      fetch: async (_u, init) => {
        ua = new Headers(init?.headers).get("user-agent") ?? "";
        return json({}, 500);
      },
    });
    expect(out).toBeNull();
    expect(ua).toBe(CRAWL.userAgent);
  });
});
