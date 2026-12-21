import { describe, expect, it } from "vitest";
import { SKILLS, SKILLS_VERSION, SKILL_GROUPS, SkillSlug, skillBySlug, type Skill } from "../src";

/** Escape a literal alias for use inside a RegExp. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/** Whole-token alias match, per the rules in src/skills.ts. */
function aliasPattern(alias: string): RegExp {
  return new RegExp(`(?<![\\w+#&.-])${escapeRegExp(alias)}(?![\\w+#&-])`, "i");
}

/** Slugs whose alias matches the text, applying each skill's sentence-level context rule. */
function skillsIn(text: string): Set<string> {
  const found = new Set<string>();
  const sentences = text.split(/(?<=[.!?;])\s+|\n+/);
  for (const skill of SKILLS) {
    for (const alias of skill.aliases) {
      const pattern = aliasPattern(alias);
      for (const sentence of sentences) {
        if (!pattern.test(sentence)) continue;
        if (!skill.context || skill.context.require.some((re) => re.test(sentence))) {
          found.add(skill.slug);
        }
      }
    }
  }
  return found;
}

/** Positive sample for every alias of a non-ambiguous skill. */
function sampleFor(alias: string): string {
  return `Experience with ${alias} on our team.`;
}

/** Positive samples for ambiguous skills, written so the context rule is satisfied. */
const AMBIGUOUS_POSITIVE: Record<string, string> = {
  c: "Firmware work in embedded C on ARM microcontrollers.",
  go: "Backend services are written in Go and deployed on Kubernetes.",
  r: "Analysis in R with the tidyverse and ggplot2.",
  rust: "Services in Rust using the tokio runtime.",
  swift: "Ship Swift apps with SwiftUI and Xcode.",
  spring: "Spring Boot services on the Java platform.",
  express: "Express.js APIs running on Node.js.",
  rest: "Design RESTful APIs for the mobile client.",
  rails: "Ruby on Rails services with ActiveRecord.",
  spark: "PySpark jobs on Databricks clusters.",
};

/** Sentences that use the word without meaning the skill. Each must yield no match. */
const NEGATIVE: Record<string, string[]> = {
  go: ["Let's go over the roadmap with the team.", "Our go-to-market plan ships in Q3."],
  r: ["Series R funding closed in March.", "The R&D budget is set each year."],
  c: ["Plan C is the fallback for the launch."],
  rust: ["Rust belt towns have limited hiring.", "Work in Rust Belt towns with us."],
  swift: ["We need a swift response to customer feedback."],
  spring: ["Spring hiring events start in April.", "Spring is a good time to plan."],
  express: ["Express your ideas in a short memo.", "Express delivery is available on all orders."],
  rest: ["Take a rest day after the sprint.", "The rest of the team joins Monday."],
  rails: ["Guard rails keep the model in check."],
  spark: ["Spark joy by tidying the office."],
};

const AMBIGUOUS_SLUGS = SKILLS.filter((skill) => skill.context).map((skill) => skill.slug);

describe("SKILLS_VERSION and vocabulary shape", () => {
  it("is version 1", () => {
    expect(SKILLS_VERSION).toBe(1);
  });

  it("has about 100 skills", () => {
    expect(SKILLS.length).toBeGreaterThanOrEqual(95);
    expect(SKILLS.length).toBeLessThanOrEqual(110);
  });

  it("gives every skill a lowercase ASCII slug, a label, a known group and at least one alias", () => {
    for (const skill of SKILLS) {
      expect(skill.slug).toMatch(/^[a-z0-9]+$/);
      expect(skill.label.length).toBeGreaterThan(0);
      expect(SKILL_GROUPS).toContain(skill.group);
      expect(skill.aliases.length).toBeGreaterThan(0);
    }
  });

  it("has unique slugs", () => {
    const slugs = SKILLS.map((skill) => skill.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("does not reuse an alias across skills (case-insensitively), so no posting counts twice", () => {
    const owner = new Map<string, string>();
    for (const skill of SKILLS) {
      for (const alias of skill.aliases) {
        const key = alias.toLowerCase();
        expect(owner.get(key), `alias "${alias}"`).toBeUndefined();
        owner.set(key, skill.slug);
      }
    }
  });

  it("covers every starting group from R1", () => {
    const groups = new Set(SKILLS.map((skill) => skill.group));
    for (const group of ["languages", "frameworks", "data", "cloud-ops", "api", "ml-ai"]) {
      expect(groups.has(group as Skill["group"])).toBe(true);
    }
  });

  it("keeps C# separate from .NET, and .NET covers ASP.NET", () => {
    expect(skillBySlug("csharp")?.label).toBe("C#");
    expect(skillBySlug("dotnet")?.aliases).toContain("ASP.NET");
    expect(skillBySlug("dotnet")?.aliases).not.toContain("C#");
    expect(skillsIn("We ship ASP.NET Core services.")).toEqual(new Set(["dotnet"]));
  });
});

describe("skillBySlug and SkillSlug", () => {
  it("returns the skill for a known slug", () => {
    expect(skillBySlug("nextjs")?.label).toBe("Next.js");
  });

  it("returns undefined for an unknown slug", () => {
    expect(skillBySlug("cobol")).toBeUndefined();
    expect(skillBySlug("constructor")).toBeUndefined();
  });

  it("accepts a known slug and rejects an unknown one in the Zod enum", () => {
    expect(SkillSlug.parse("csharp")).toBe("csharp");
    expect(SkillSlug.safeParse("c#").success).toBe(false);
    expect(SkillSlug.safeParse("cobol").success).toBe(false);
  });

  it("enum values match the SKILLS slugs exactly", () => {
    expect([...SkillSlug.options].sort()).toEqual(SKILLS.map((skill) => skill.slug).sort());
  });
});

describe("positive alias tests", () => {
  const plain = SKILLS.filter((skill) => !skill.context);

  it.each(plain.flatMap((skill) => skill.aliases.map((alias) => [skill.slug, alias] as const)))(
    "%s matches its alias %j",
    (slug, alias) => {
      expect(skillsIn(sampleFor(alias))).toContain(slug);
    },
  );

  it.each(AMBIGUOUS_SLUGS.map((slug) => [slug] as const))(
    "%s matches its context sample",
    (slug) => {
      expect(AMBIGUOUS_POSITIVE[slug], `missing positive sample for ${slug}`).toBeDefined();
      expect(skillsIn(AMBIGUOUS_POSITIVE[slug]!)).toContain(slug);
    },
  );

  it("matches Go with a programming context in another sentence's style", () => {
    expect(skillsIn("Python and Go services run on AWS.")).toContain("go");
  });

  it("matches R in a list with other statistics languages", () => {
    expect(skillsIn("We use Python or R for the models.")).toContain("r");
  });
});

describe("ambiguous words need their context rule", () => {
  it("has a negative sample for every skill with a context rule", () => {
    for (const slug of AMBIGUOUS_SLUGS) {
      expect(NEGATIVE[slug], `missing negative samples for ${slug}`).toBeDefined();
    }
  });

  it.each(
    Object.entries(NEGATIVE).flatMap(([slug, sentences]) =>
      sentences.map((s) => [slug, s] as const),
    ),
  )("%s does not match in %j", (slug, sentence) => {
    expect(skillsIn(sentence)).not.toContain(slug);
  });
});

describe("whole-token matching", () => {
  it("does not match a skill inside a longer word or a hyphenated or symbol-joined token", () => {
    expect(skillsIn("Use JSON and Javascripts.")).toEqual(new Set());
    expect(skillsIn("Our T-SQL reports feed the dashboards.")).toEqual(new Set(["sqlserver"]));
    expect(skillsIn("We use C++ daily.")).toEqual(new Set(["cpp"]));
  });
});
