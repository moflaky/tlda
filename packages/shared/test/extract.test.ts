import { describe, expect, it } from "vitest";
import { extractSkills, isTaggedRole, ROLE_FAMILIES } from "../src";

/** All test text below is invented for these tests. */

describe("headings decide required vs nice", () => {
  it("reads a plain requirements line", () => {
    const r = extractSkills(
      "Requirements: 4+ years writing Python. You have shipped services on AWS.",
      "",
    );
    expect(r.required).toEqual(["python", "aws"]);
    expect(r.years).toBe(4);
  });

  it("puts skills under a nice-to-have heading in nice", () => {
    const text = [
      "Requirements",
      "TypeScript and React",
      "Nice to have",
      "GraphQL, Terraform",
    ].join("\n");
    const r = extractSkills(text, "");
    expect(r.required).toEqual(["typescript", "react"]);
    expect(r.nice).toEqual(["graphql", "terraform"]);
  });

  it("switches back to required at a later requirements heading", () => {
    const text = ["Bonus:", "Docker", "Minimum qualifications:", "Kubernetes"].join("\n");
    const r = extractSkills(text, "");
    expect(r.nice).toEqual(["docker"]);
    expect(r.required).toEqual(["kubernetes"]);
  });

  it("treats skills in a responsibilities section as required", () => {
    const text = ["What you'll do", "Build services in Rust and ship them with Docker."].join("\n");
    expect(extractSkills(text, "").required).toEqual(["rust", "docker"]);
  });

  it("applies a nice cue inside one sentence", () => {
    const r = extractSkills("You know Python. Experience with Spark and Databricks is a plus.", "");
    expect(r.required).toEqual(["python"]);
    expect(r.nice).toEqual(["spark", "databricks"]);
  });

  it("keeps a nice line in a requirements list nice and the rest required", () => {
    const text = ["Requirements", "Docker", "Kubernetes (nice to have)", "Linux"].join("\n");
    const r = extractSkills(text, "");
    expect(r.required).toEqual(["docker", "linux"]);
    expect(r.nice).toEqual(["kubernetes"]);
  });

  it("makes the strongest class win when a skill appears twice", () => {
    const text = ["Requirements", "Python", "Nice to have", "Python, Go"].join("\n");
    const r = extractSkills(text, "");
    expect(r.required).toEqual(["python"]);
    expect(r.nice).toEqual(["go"]);
  });
});

describe("one-of lists", () => {
  it("turns an 'or' list into a group", () => {
    const r = extractSkills("You know at least one of Java, Kotlin or Scala.", "");
    expect(r.one_of).toEqual([["java", "kotlin", "scala"]]);
    expect(r.required).toEqual([]);
  });

  it("turns a 'such as' list into a group even with 'and'", () => {
    const r = extractSkills("Experience with a cloud such as AWS, Azure and GCP.", "");
    expect(r.one_of).toEqual([["aws", "azure", "gcp"]]);
  });

  it("keeps a plain 'and' list as separate required skills", () => {
    const r = extractSkills("Strong Python and SQL.", "");
    expect(r.required).toEqual(["python", "sql"]);
    expect(r.one_of).toEqual([]);
  });

  it("makes a one-of list under nice-to-have nice", () => {
    const text = ["Nice to have", "Java or Python"].join("\n");
    const r = extractSkills(text, "");
    expect(r.nice).toEqual(["java", "python"]);
    expect(r.one_of).toEqual([]);
  });

  it("removes a member that is also required elsewhere and drops a group left with one", () => {
    const r = extractSkills("Python required. Java, Python or Go.", "");
    expect(r.required).toEqual(["python"]);
    expect(r.one_of).toEqual([["java", "go"]]);
    const single = extractSkills("Python required. Python or Java.", "");
    expect(single.one_of).toEqual([]);
  });
});

describe("company stack blurbs", () => {
  it("drops skills that appear only in a stack blurb", () => {
    const text =
      "Our stack is Go, Kafka and PostgreSQL on Kubernetes. We are hiring a product designer who works with engineers.";
    expect(extractSkills(text, "Product Designer")).toEqual({
      required: [],
      one_of: [],
      nice: [],
      years: null,
    });
  });

  it("drops an 'About us' section", () => {
    const text = [
      "About us",
      "Skiff Labs uses Ruby and Redis everywhere.",
      "Requirements",
      "SQL",
    ].join("\n");
    expect(extractSkills(text, "").required).toEqual(["sql"]);
  });

  it("drops a labelled stack line without hiding the next paragraph", () => {
    const text = [
      "Technologies we use: Python, Snowflake, Terraform.",
      "You bring strong Docker skills.",
    ].join("\n");
    expect(extractSkills(text, "").required).toEqual(["docker"]);
  });

  it("labels a skill from the requirement when it also appears in a blurb", () => {
    const text = ["Our stack is Go and Redis.", "Requirements", "Experience with Go."].join("\n");
    expect(extractSkills(text, "").required).toEqual(["go"]);
  });

  it("does not count years of company history", () => {
    expect(extractSkills("Founded 12 years ago. 3+ years of Python.", "").years).toBe(3);
  });
});

describe("negation", () => {
  it("removes a skill that is not needed", () => {
    const r = extractSkills("You will work on our C# services. No Java experience is needed.", "");
    expect(r.required).toEqual(["csharp"]);
  });

  it("handles 'won't need to know'", () => {
    const r = extractSkills("You won't need to know Kubernetes. Docker is expected.", "");
    expect(r.required).toEqual(["docker"]);
  });

  it("handles 'is not required' after the skill", () => {
    const r = extractSkills("Redis knowledge is not required. Postgres is.", "");
    expect(r.required).toEqual(["postgresql"]);
  });
});

describe("title skills", () => {
  it("counts a title skill as required even when the body is silent", () => {
    const r = extractSkills(
      "Systems programming and five years of experience.",
      "Senior Rust Engineer",
    );
    expect(r.required).toEqual(["rust"]);
    expect(r.years).toBe(5);
  });

  it("does not drop a title skill because the body negates it", () => {
    const r = extractSkills("No Python needed.", "Python Developer");
    expect(r.required).toEqual(["python"]);
  });

  it("does not take the ambiguous word Go from a title without context", () => {
    expect(extractSkills("", "Go-to-market Lead").required).toEqual([]);
    expect(extractSkills("", "Go Engineer").required).toEqual(["go"]);
  });
});

describe("ambiguous words", () => {
  it("ignores plain-English uses of go, rest, R and spring", () => {
    const text =
      "Join us for a go-to-market push; the rest of the team is in R&D. Spring hiring starts soon. You are strong at SQL.";
    expect(extractSkills(text, "").required).toEqual(["sql"]);
  });

  it("accepts Go and R with a context clue", () => {
    const r = extractSkills("Build backend services in Go. Analysis in R with the tidyverse.", "");
    expect(r.required).toEqual(["go", "r"]);
  });
});

describe("years", () => {
  it.each([
    ["3-5 years of experience", 3],
    ["5+ years of Go in production", 5],
    ["at least seven years building services", 7],
    ["2 to 4 years with Java", 2],
  ])("reads %j as %i", (text, years) => {
    expect(extractSkills(text, "").years).toBe(years);
  });

  it("takes the lowest number across skills", () => {
    expect(extractSkills("6+ years of Java. 3+ years of Docker.", "").years).toBe(3);
  });

  it("ignores years tied to a nice-to-have line", () => {
    const text =
      "Required: 3+ years of experience. Docker, Kubernetes. Preferred: 6+ years with PySpark (a plus).";
    const r = extractSkills(text, "");
    expect(r.years).toBe(3);
    expect(r.required).toEqual(["docker", "kubernetes"]);
    expect(r.nice).toEqual(["spark"]);
  });

  it("returns null when none is asked, and ignores degree and pay wording", () => {
    expect(extractSkills("A 4-year degree and $120,000 a year.", "").years).toBeNull();
  });
});

describe("isTaggedRole", () => {
  it("tags exactly the six R3 roles", () => {
    const tagged = ROLE_FAMILIES.filter((role) => isTaggedRole(role));
    expect(tagged).toEqual(["software", "data", "ml_ai", "infra", "security", "mobile"]);
  });

  it("rejects unknown roles", () => {
    expect(isTaggedRole("")).toBe(false);
    expect(isTaggedRole("constructor")).toBe(false);
  });
});

/* ───────────── SKILLS_VERSION 2 rules (all text invented) ───────────── */

describe("any-of alternatives (v2)", () => {
  it("reads 'A, B or similar' as a group", () => {
    const r = extractSkills("Strong skills in Python, Go, Java, or a comparable language.", "");
    expect(r.one_of).toEqual([["python", "go", "java"]]);
    expect(r.required).toEqual([]);
  });

  it("reads a lone skill before 'or similar' in a list as a one-of group", () => {
    const r = extractSkills(
      "Experience with orchestration tools (Dagster, Airflow, Luigi, or similar).",
      "",
    );
    expect(r.one_of).toEqual([["dagster", "airflow"]]);
  });

  it("reads a slash pair as alternatives", () => {
    const r = extractSkills("Scripting in Python/Bash for automation.", "");
    expect(r.one_of).toEqual([["python", "bash"]]);
  });

  it("reads a parenthesised peer list after a category word as a group", () => {
    const r = extractSkills("Experience with relational databases (MySQL, PostgreSQL).", "");
    expect(r.one_of).toEqual([["mysql", "postgresql"]]);
  });

  it("does not group mixed tools in a parenthesis", () => {
    const r = extractSkills("Manage the platform as code (Terraform, Kubernetes, Docker).", "");
    expect(r.required).toEqual(["terraform", "kubernetes", "docker"]);
  });

  it("reads a list of cloud providers as alternatives even with 'and'", () => {
    const r = extractSkills("You have worked across AWS, Azure, and GCP environments.", "");
    expect(r.one_of).toEqual([["aws", "azure", "gcp"]]);
  });

  it("finds an e.g. list led by a non-skill word", () => {
    const r = extractSkills("Use frameworks (e.g., OpenAI API, LangChain, or similar).", "");
    expect(r.one_of).toEqual([["openai", "langchain"]]);
  });

  it("does not split a sentence after 'e.g.' without a comma", () => {
    const r = extractSkills("Orchestration (e.g. Airflow, Dagster) experience.", "");
    expect(r.one_of).toEqual([["airflow", "dagster"]]);
    expect(r.required).toEqual([]);
  });

  it("lets a one-of group in the requirements beat a mention in the duties", () => {
    const text = [
      "Responsibilities:",
      "Ship features on iOS and Android.",
      "Requirements:",
      "Deep expertise in at least one of iOS or Android.",
    ].join("\n");
    const r = extractSkills(text, "");
    expect(r.one_of).toEqual([["ios", "android"]]);
    expect(r.required).toEqual([]);
  });

  it("keeps a duty-only skill required", () => {
    const r = extractSkills("Responsibilities:\nBuild services in Rust.", "");
    expect(r.required).toEqual(["rust"]);
  });

  it("ignores credentials named in certification lines", () => {
    const r = extractSkills("Certifications: AWS Certified Solutions Architect or equivalent.", "");
    expect(r.required).toEqual([]);
    expect(r.one_of).toEqual([]);
  });
});

describe("nice-to-have cues (v2)", () => {
  it("treats 'Valued but not required' as a nice heading", () => {
    const r = extractSkills("Valued but Not Required\nExperience with Kafka.", "");
    expect(r.nice).toEqual(["kafka"]);
  });

  it("treats a parenthesised preferred heading as nice", () => {
    const r = extractSkills(
      "What Will Give You an Edge (Preferred Qualifications)\nExperience with Spark and Databricks.",
      "",
    );
    expect(r.nice).toEqual(["spark", "databricks"]);
  });

  it("keeps an inline label with a long name from switching the section", () => {
    const text = [
      "Preferred:",
      "Experience with Kafka.",
      "Strong analysis skills: Python, SQL.",
      "Experience with Redis.",
    ].join("\n");
    const r = extractSkills(text, "");
    expect(r.required).toEqual([]);
    expect(r.nice).toEqual(["kafka", "python", "sql", "redis"]);
  });

  it("limits a trailing 'ideally' to what follows it", () => {
    const r = extractSkills("Hands-on work with Python - ideally Kafka.", "");
    expect(r.required).toEqual(["python"]);
    expect(r.nice).toEqual(["kafka"]);
  });

  it("limits 'beneficial' to its own clause", () => {
    const r = extractSkills("Cloud expertise (AWS required, Azure beneficial).", "");
    expect(r.required).toEqual(["aws"]);
    expect(r.nice).toEqual(["azure"]);
  });

  it("keeps 'a plus but not required' as nice rather than negated", () => {
    const r = extractSkills("Knowledge of Objective-C is a plus but not required.", "");
    expect(r.nice).toEqual(["objc"]);
  });

  it("drops a technology-stack section whose name is possessive", () => {
    const r = extractSkills("Acme's Technology Stack:\nPython, Kafka\nRequirements:\nSQL", "");
    expect(r.required).toEqual(["sql"]);
  });
});

describe("years (v2)", () => {
  it("accepts a spelled figure with digits in brackets", () => {
    expect(extractSkills("Five (5) years of Python experience.", "").years).toBe(5);
  });

  it("ignores a substitute figure given in lieu of a degree", () => {
    const r = extractSkills(
      "A degree and 5 years of experience, or 9 years experience in lieu of a degree.",
      "",
    );
    expect(r.years).toBe(5);
  });

  it("ignores company claims and retention periods", () => {
    expect(
      extractSkills("We combine 15 years of data expertise with new tools.", "").years,
    ).toBeNull();
    expect(extractSkills("Your data is kept for up to 2 years in our pool.", "").years).toBeNull();
  });

  it("takes the smallest of several asks", () => {
    expect(
      extractSkills("6+ years of engineering experience, including 2+ years of hands-on work.", "")
        .years,
    ).toBe(2);
  });

  it("ignores years inside a nice clause of the same sentence", () => {
    expect(
      extractSkills("3+ years of experience - ideally 8 years of Spark experience.", "").years,
    ).toBe(3);
  });
});

describe("vocabulary matching (v2)", () => {
  it("finds LLM before a hyphenated suffix", () => {
    expect(extractSkills("Build LLM-powered tools.", "").required).toEqual(["llm"]);
  });

  it("finds Swift with an iOS clue and Spark with an Airflow clue", () => {
    expect(extractSkills("Strong Swift and a grasp of the iOS SDK.", "").required).toEqual([
      "swift",
      "ios",
    ]);
    expect(extractSkills("Pipelines on Spark and Airflow.", "").required).toEqual([
      "spark",
      "airflow",
    ]);
  });

  it("finds R beside Python in brackets", () => {
    expect(extractSkills("Proficiency with Python (or R).", "").one_of).toEqual([["python", "r"]]);
  });
});

describe("the company's own product", () => {
  const text = "At Datadog, we value candor. You know Go services, Kafka and Datadog.";
  it("is left out of that company's postings only", () => {
    expect(extractSkills(text, "Engineer", "datadog").required).toEqual(["go", "kafka"]);
    expect(extractSkills(text, "Engineer", "acme").required).toContain("datadog");
  });
  it("copes with a company called Constructor", () => {
    expect(extractSkills("You know Kafka.", "Engineer", "constructor").required).toEqual(["kafka"]);
  });
  it("covers products with another name", () => {
    expect(
      extractSkills("Build Claude Code in TypeScript.", "Engineer", "anthropic").required,
    ).toEqual(["typescript"]);
  });
});

describe("an ask written as a label", () => {
  it("keeps the years and skills before the colon", () => {
    const r = extractSkills(
      "QUALIFICATIONS\n- 5+ Years of Go Experience: Built large systems on Kafka.",
      "Engineer",
    );
    expect(r.years).toBe(5);
    expect(r.required).toEqual(["go", "kafka"]);
  });
});
