import { describe, expect, it } from "vitest";
import { splitHighlights } from "../src/sidepanel/parts/highlight";
import { copyAllText, replaceBullet, tailorError } from "../src/state/tailor";

const marked = (text: string, phrases: string[]) =>
  splitHighlights(text, phrases)
    .filter((s) => s.marked)
    .map((s) => s.text);

describe("splitHighlights", () => {
  it("marks each phrase and keeps the text in order", () => {
    const segs = splitHighlights("Built Azure Functions for order tracking.", [
      "Azure Functions",
      "order tracking",
    ]);
    expect(segs.map((s) => s.text).join("")).toBe("Built Azure Functions for order tracking.");
    expect(segs.filter((s) => s.marked).map((s) => s.text)).toEqual([
      "Azure Functions",
      "order tracking",
    ]);
  });

  it("treats regex characters as plain text", () => {
    const text = "Wrote C++ and C# services; tuned (p99) latency, 5+ years.*";
    expect(marked(text, ["C++", "(p99)", "5+ years.*", "C#"])).toEqual([
      "C++",
      "C#",
      "(p99)",
      "5+ years.*",
    ]);
    // Without escaping, these would throw or match the wrong thing.
    expect(() => splitHighlights(text, ["[", "(", "\\", "*"])).not.toThrow();
    expect(marked("a.b axb", ["a.b"])).toEqual(["a.b"]);
  });

  it("merges overlapping and touching phrases into one mark", () => {
    expect(marked("Led message queue migration", ["message queue", "queue migration"])).toEqual([
      "message queue migration",
    ]);
    expect(marked("Golang services", ["Go", "lang"])).toEqual(["Golang"]);
    // One phrase inside another.
    expect(marked("Ran event-driven systems", ["event-driven", "event"])).toEqual(["event-driven"]);
  });

  it("matches case-insensitively and keeps the original casing", () => {
    expect(marked("Built KAFKA pipelines", ["kafka"])).toEqual(["KAFKA"]);
  });

  it("marks every occurrence and ignores missing or blank phrases", () => {
    expect(marked("sql and SQL", ["sql", "", "  ", "graphql"])).toEqual(["sql", "SQL"]);
    expect(splitHighlights("plain", [])).toEqual([{ text: "plain", marked: false }]);
    expect(splitHighlights("", ["x"])).toEqual([]);
  });

  it("keeps indexes right when lowercasing changes the length", () => {
    // "İ".toLowerCase() is two code units: fall back to an exact-case match.
    expect(marked("İstanbul team lead", ["team lead"])).toEqual(["team lead"]);
  });
});

const set = (...items: [string, string][]) => ({
  kind: "bullets" as const,
  bullets: items.map(([original, rewritten]) => ({ original, rewritten, highlights: [] })),
});

describe("replaceBullet", () => {
  it("takes the new rewrite for the same original and keeps the other cards", () => {
    const cur = set(["a", "a1"], ["b", "b1"]);
    const next = set(["b", "b2"], ["a", "a2"]);
    expect(replaceBullet(cur, next, 0)?.bullets.map((x) => x.rewritten)).toEqual(["a2", "b1"]);
  });

  it("falls back to the same position, and gives null when there is nothing", () => {
    const cur = set(["a", "a1"], ["b", "b1"]);
    expect(replaceBullet(cur, set(["x", "x1"], ["y", "y1"]), 1)?.bullets[1]?.rewritten).toBe("y1");
    expect(replaceBullet(cur, set(["x", "x1"]), 1)).toBeNull();
    expect(replaceBullet(cur, set(), 0)).toBeNull();
    expect(replaceBullet(cur, set(["x", "x1"]), 5)).toBeNull();
  });
});

describe("copyAllText", () => {
  it("joins bullets, uses the edited letter, and pairs questions with why", () => {
    expect(copyAllText(set(["a", "A"], ["b", "B"]))).toBe("- A\n- B");
    const letter = { kind: "cover_letter" as const, letter: "orig" };
    expect(copyAllText(letter)).toBe("orig");
    expect(copyAllText(letter, "edited")).toBe("edited");
    expect(copyAllText({ kind: "interview_qs", questions: [{ question: "Q1", why: "W1" }] })).toBe(
      "Q1\nW1",
    );
  });
});

describe("tailorError", () => {
  it("maps API codes to the screen's states", () => {
    const e = (code: string, resetsAt?: string) => tailorError({ code, message: "m", resetsAt });
    expect(e("duplicate")).toEqual({ kind: "busy" });
    expect(e("quota_exceeded", "2026-12-08T00:00:00Z")).toEqual({
      kind: "quota",
      resetsAt: "2026-12-08T00:00:00Z",
    });
    expect(e("invalid_request")).toEqual({ kind: "resume" });
    expect(tailorError({ code: "invalid_request", message: "m", status: 413 })).toEqual({
      kind: "resume_long",
    });
    expect(e("model_error")).toMatchObject({ kind: "failed", message: /Nothing was charged/ });
    expect(e("account_flagged")).toMatchObject({ kind: "failed", message: /paused/ });
    expect(e("network")).toMatchObject({ kind: "failed" });
    // Not ours: the shared handler routes these.
    expect(e("plan_required")).toBeNull();
    expect(e("unauthorized")).toBeNull();
  });
});
