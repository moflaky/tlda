import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { matchPosting, type FitEntry, type SkillSlug } from "@tlda/shared";
import { FitResultCard } from "../src/components/fit/FitResultCard";

const GOOD_NEWS = "You cover every skill we spotted it asking for.";

function card(s: Partial<FitEntry["s"]>, mine: SkillSlug[]): string {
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

  it("says so in one line when nothing is missing, outside the definition list", () => {
    const out = card({ r: ["react"] }, ["react"]);
    expect(out).not.toContain("Also asks for");
    expect(out.indexOf(GOOD_NEWS)).toBeGreaterThan(out.indexOf("</dl>"));
  });

  it("counts one skill from an either-or group as covered, without claiming the others", () => {
    const out = card({ o: [["react", "vue"]] }, ["react"]);
    expect(out).toContain(GOOD_NEWS);
    expect(out).not.toMatch(/you have every/i);
  });
});
