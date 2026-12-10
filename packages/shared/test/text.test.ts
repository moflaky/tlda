import { describe, expect, it } from "vitest";
import { normalizeText, resumeHash, sha256Hex } from "../src/text";

describe("normalizeText", () => {
  it("lowercases, folds diacritics, strips punctuation, collapses whitespace", () => {
    expect(normalizeText("  Senior Engineer — Café,\n\tRÉSUMÉ!  ")).toBe(
      "senior engineer cafe resume",
    );
  });
});

describe("hashing", () => {
  it("sha256Hex matches a known vector", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
  it("resumeHash ignores case, punctuation and spacing", async () => {
    expect(await resumeHash("Jane Doe,  Engineer.")).toBe(await resumeHash("jane doe engineer"));
  });
});
