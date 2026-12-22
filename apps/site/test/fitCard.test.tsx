import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { matchPosting, type FitEntry, type SkillSlug } from "@tlda/shared";
import { FitResultCard } from "../src/components/fit/FitResultCard";

const GOOD_NEWS = "none missing";

function card(s: Partial<FitEntry["s"]>, mine: SkillSlug[], startOpen = true): string {
  const entry: FitEntry = {
    i: 1,
    t: "Engineer",
    c: 0,
    u: "https://boards.example.com/1",
    l: "Remote",
    r: true,
    k: "unstated",
    s: { r: [], o: [], n: [], y: null, ...s },
    p: null,
    pa: null,
    fs: "2026-12-01T00:00:00.000Z",
    rp: 0,
    fc: false,
  };
  return renderToStaticMarkup(
    <FitResultCard
      result={{ entry, match: matchPosting(entry, new Set(mine)) }}
      company={undefined}
      now={Date.parse("2026-12-21T00:00:00.000Z")}
      isNew={false}
      showCountryNote={false}
      mode="asks"
      startOpen={startOpen}
    />,
  );
}

describe("fit card, what else a posting asks for", () => {
  it("lists the skills that are missing", () => {
    const out = card({ r: ["react", "python"] }, ["react"]);
    expect(out).toContain("<dt>Also asks for</dt>");
    expect(out).toContain('<li class="skill">Python</li>');
    expect(out).not.toContain(GOOD_NEWS);
  });

  it("says in the row when nothing is missing", () => {
    const out = card({ r: ["react"] }, ["react"], false);
    expect(out).toContain("1 match, none missing");
    expect(out).not.toContain("Also asks for");
  });

  it("keeps the closed row short, and says what is missing and how much else is listed", () => {
    const out = card(
      { r: ["etl", "aws", "docker"], o: [["go", "nodejs", "kafka"]] },
      ["nodejs"],
      false,
    );
    expect(out).toContain('aria-expanded="false"');
    expect(out).toContain("Missing ETL, AWS, +1 more · 2 others listed");
    expect(out).not.toContain("<dt>");
  });

  it("shortens a long either-or list in the row", () => {
    const out = card({ r: ["react"], o: [["go", "rust", "java"]] }, ["react"], false);
    expect(out).toContain("Missing Go or 2 others");
  });

  it("lists the rest of a group you cover, and does not claim you cover everything", () => {
    const out = card({ o: [["go", "nodejs", "kafka"]] }, ["nodejs"]);
    expect(out).not.toContain("Also asks for");
    expect(out).toContain("<dt>Also listed</dt>");
    expect(out).toContain('<li class="skill">Go</li>');
    expect(out).toContain('<li class="skill">Kafka</li>');
    expect(out).not.toContain(GOOD_NEWS);
  });

  it("lists the nice-to-haves you lack, and keeps the ones you have under Yours", () => {
    const out = card({ r: ["react"], n: ["docker", "graphql"] }, ["react", "graphql"]);
    expect(out).toMatch(/<dt>Nice to have<\/dt>.*Docker/);
    expect(out.match(/GraphQL/g)).toHaveLength(1);
    expect(out).toContain(GOOD_NEWS);
  });
});
