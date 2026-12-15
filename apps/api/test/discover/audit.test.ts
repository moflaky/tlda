import { describe, expect, it, vi } from "vitest";
// @ts-expect-error plain JS module of the manual discovery tool, no type declarations
import * as audit from "../../../../scripts/discover/audit-lib.mjs";
// @ts-expect-error same
import { politeGet } from "../../../../scripts/discover/lib.mjs";

const { assess, boardUrl, hostsIn, language, readBoard, registrable } = audit;

const neon = {
  slug: "neon",
  name: "Neon",
  domain: "neon.tech",
  ats: "lever",
  board_token: "neon",
};
const lever = (description: string, extra = {}) => ({
  text: "Engineer",
  description,
  lists: [],
  additional: "",
  hostedUrl: "https://jobs.lever.co/neon/1",
  categories: { location: "Remoto" },
  ...extra,
});
const PT =
  "<p>A Neon é uma fintech para você que não quer mais um banco. Nós cuidamos dos seus dados com uma equipe. Veja neon.com.br</p>";
const EN =
  "<p>Neon is the serverless Postgres company and we are hiring. You will work with the team that builds this for developers. <a href='https://neon.tech/careers'>Careers</a></p>";

describe("board audit", () => {
  it("waits for the rate limiter before every try, retries included", async () => {
    const busy = () => new Response("", { status: 429, headers: { "retry-after": "0.01" } });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(new Response("[]"));
    vi.stubGlobal("fetch", fetchMock);
    const gate = vi.fn().mockResolvedValue(undefined);
    expect(await politeGet("https://board.test", { gate })).toEqual({ status: 200, text: "[]" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(gate).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it("builds one public endpoint per provider", () => {
    expect(boardUrl(neon)).toBe("https://api.lever.co/v0/postings/neon?mode=json");
    expect(boardUrl({ ats: "ashby", board_token: "A b" })).toBe(
      "https://api.ashbyhq.com/posting-api/job-board/A%20b",
    );
    expect(boardUrl({ ats: "greenhouse", board_token: "x" })).toContain(
      "/boards/x/jobs?content=true",
    );
  });

  it("scores a namesake board at zero and the right board high", () => {
    const wrong = assess(neon, readBoard("lever", [lever(PT), lever(PT)]));
    expect(wrong).toMatchObject({ score: 0, domain_share: 0, rivals: [["neon.com.br", 2]] });
    expect(wrong.languages[0][0]).toBe("pt");
    const right = assess(neon, readBoard("lever", [lever(EN), lever(EN)]));
    expect(right).toMatchObject({ score: 60, domain_share: 1, rivals: [] });
  });

  it("does not take a matching name as proof", () => {
    const text = "Neon is hiring and you will work with the team for our customers.";
    expect(assess(neon, readBoard("lever", [lever(text)])).score).toBeLessThan(60);
  });

  it("counts postings linked on the company's own domain", () => {
    const jobs = readBoard("greenhouse", {
      jobs: [
        {
          title: "Engineer",
          company_name: "Acme, Inc.",
          absolute_url: "https://careers.acme.com/jobs/1",
          location: { name: "New York" },
          content: "&lt;p&gt;Acme &amp;amp; friends&lt;/p&gt;",
        },
      ],
    });
    expect(jobs[0]).toMatchObject({ text: "Acme & friends", org: "Acme, Inc." });
    const c = {
      slug: "acme",
      name: "Acme",
      domain: "acme.com",
      ats: "greenhouse",
      board_token: "acme",
    };
    expect(assess(c, jobs)).toMatchObject({ score: 100, link_share: 1, board_name: "Acme, Inc." });
  });

  it("handles empty boards and bad responses", () => {
    expect(assess(neon, readBoard("ashby", { jobs: [] }))).toMatchObject({ score: 0, postings: 0 });
    expect(() => readBoard("lever", { ok: false })).toThrow("unexpected response shape");
    expect(() => readBoard("greenhouse", { jobs: "x" })).toThrow("unexpected response shape");
  });

  it("finds hosts in links, e-mail addresses and plain text", () => {
    expect([
      ...hostsIn("see https://jobs.acme.co.uk/x, mail hr@beta.com or visit gamma.io."),
    ]).toEqual(["acme.co.uk", "beta.com", "gamma.io"]);
    expect(registrable("www.neon.com.br")).toBe("neon.com.br");
    expect(registrable("careers.acme.com")).toBe("acme.com");
  });

  it("guesses the language only from enough text", () => {
    expect(language("Engineer")).toBeNull();
    expect(language("you will work with the team and our customers")).toBe("en");
  });
});
