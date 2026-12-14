import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor, renderAtom, xmlEscape } from "../src/read";
import { daysBetween } from "../src/read/routes";
import { HttpError } from "../src/lib/errors";

describe("cursor", () => {
  it("round-trips names with unicode, quotes and symbols", () => {
    for (const name of ["Acme", "Zürich Ünïcode & Co", 'Quote "x" <y>', "日本語 株式会社", ""]) {
      const c = encodeCursor("c", [name, 42]);
      expect(c).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(decodeCursor("c", c)).toEqual([name, 42]);
    }
  });
  it("rejects garbage, another list's cursor and wrong types with a 400", () => {
    const bad = [
      "!!!",
      "",
      btoa("not json"),
      encodeCursor("o", ["x", 1]),
      btoa(JSON.stringify(["c", 1, 2])),
    ];
    for (const c of bad) {
      try {
        decodeCursor("c", c);
        throw new Error("should have thrown");
      } catch (e) {
        expect(e).toBeInstanceOf(HttpError);
        expect((e as HttpError).status).toBe(400);
      }
    }
  });
});

describe("xmlEscape", () => {
  it("escapes the five markup characters and drops illegal control characters", () => {
    expect(xmlEscape(`<a href="x">Tom & 'Jerry'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;Tom &amp; &apos;Jerry&apos;&lt;/a&gt;",
    );
    expect(xmlEscape("a\u0000b\u0008c\u000Bd\ne\tf")).toBe("abcd\ne\tf");
  });
  it("escapes ampersands once", () => {
    expect(xmlEscape("&amp;")).toBe("&amp;amp;");
  });
});

describe("renderAtom", () => {
  it("escapes every field and keeps an empty feed well formed", () => {
    const xml = renderAtom({
      id: "tag:x,2026:a&b",
      title: "A <b>",
      updated: "2026-12-01T00:00:00.000Z",
      selfLink: "https://x.test/feed?a=1&b=2",
      alternateLink: "https://x.test/",
      entries: [],
    });
    expect(xml).toContain("<id>tag:x,2026:a&amp;b</id>");
    expect(xml).toContain('href="https://x.test/feed?a=1&amp;b=2"');
    expect(xml).toContain("<title>A &lt;b&gt;</title>");
    expect(xml.endsWith("</feed>\n")).toBe(true);
  });
});

describe("daysBetween", () => {
  it("counts whole UTC days between dates, ignoring the time and offset text", () => {
    expect(daysBetween("2026-12-01T23:59:59Z", "2026-12-02T00:00:01Z")).toBe(1);
    expect(daysBetween("2026-11-20T10:00:00-05:00", "2026-12-11T01:00:00.000Z")).toBe(21);
    expect(daysBetween("2026-12-05", "2026-12-05")).toBe(0);
  });
  it("never goes negative and tolerates junk", () => {
    expect(daysBetween("2026-12-10", "2026-12-01")).toBe(0);
    expect(daysBetween("junk", "2026-12-01")).toBe(0);
  });
});
