import { describe, expect, it } from "vitest";
import { extractSkills, extractTitle, extractYears } from "../src/resume/skills";

describe("extractSkills", () => {
  it("maps aliases to canonical names", () => {
    expect(extractSkills("JS, k8s, Postgres, NodeJS")).toEqual([
      "JavaScript",
      "Kubernetes",
      "PostgreSQL",
      "Node.js",
    ]);
  });

  it("does not match Go inside words or prose", () => {
    expect(extractSkills("Led a good team. Go to market with goals and Django.")).toEqual([
      "Django",
    ]);
    expect(extractSkills("Languages: Python, Go, Rust")).toEqual(["Python", "Go", "Rust"]);
    expect(extractSkills("Golang services")).toEqual(["Go"]);
  });

  it("handles C, C++, C# and R carefully", () => {
    expect(extractSkills("Wrote C++ and C# code")).toEqual(["C++", "C#"]);
    expect(extractSkills("Skills: C, Python")).toEqual(["C", "Python"]);
    expect(extractSkills("Vitamin C and a Plan R for Reporting")).toEqual([]);
    expect(extractSkills("Statistics: R, SQL")).toEqual(["Statistics", "R", "SQL"]);
    expect(extractSkills("Rails, React and Rust in a Relational database")).toEqual([
      "Ruby on Rails",
      "React",
      "Rust",
    ]);
  });

  it("keeps Java, JavaScript and SQL apart", () => {
    expect(extractSkills("JavaScript only")).toEqual(["JavaScript"]);
    expect(extractSkills("Java and NoSQL")).toEqual(["Java"]);
    expect(extractSkills("PostgreSQL")).toEqual(["PostgreSQL"]);
  });

  it("is case-sensitive for common-word skills", () => {
    expect(extractSkills("We excel at moving swift and light")).toEqual([]);
    expect(extractSkills("Excel, Swift")).toEqual(["Excel", "Swift"]);
  });

  it("de-duplicates", () => {
    expect(extractSkills("React React.js ReactJS")).toEqual(["React"]);
  });
});

describe("extractYears", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  it("reads explicit statements, taking the largest", () => {
    expect(extractYears("7+ years of experience in web; 3 years experience with Go", now)).toBe(7);
  });
  it("ignores years that are not experience", () => {
    expect(extractYears("Founded 2 years ago", now)).toBeNull();
  });
  it("falls back to dated ranges, with present = now", () => {
    expect(extractYears("Acme 2019 - present\nOld Co 2015 to 2018", now)).toBe(11);
  });
  it("returns null with nothing to go on", () => {
    expect(extractYears("hello", now)).toBeNull();
  });
});

describe("extractTitle", () => {
  it("picks the first title-like line near the top", () => {
    expect(extractTitle("Jordan Example\nSenior Software Engineer\njordan@example.com")).toBe(
      "Senior Software Engineer",
    );
  });
  it("skips contact lines and sentences", () => {
    expect(
      extractTitle("Jordan Example\nengineer@example.com\nI am an engineer who builds things."),
    ).toBeNull();
  });
});
