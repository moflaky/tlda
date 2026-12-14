import { describe, expect, it } from "vitest";
import { normalizeText, sha256Hex } from "../src/text";

describe("normalizeText", () => {
  it("lowercases, folds diacritics, strips punctuation, collapses whitespace", () => {
    expect(normalizeText("  Senior Engineer — Café,\n\tNAÏVE!  ")).toBe(
      "senior engineer cafe naive",
    );
  });
});

describe("hashing", () => {
  it("sha256Hex matches a known vector", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
