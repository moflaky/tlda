import { describe, expect, it } from "vitest";
import {
  fmtOffer,
  offerGap,
  offerPlace,
  offerScale,
  offerWords,
  parseOffer,
  payFact,
  payHeadline,
  payStatus,
  postingPayTag,
} from "../src/pay";

describe("what a board says about pay", () => {
  it("nothing checked is not the same as nothing listed", () => {
    const s = payStatus(null, 12);
    expect(s.kind).toBe("unchecked");
    expect(payHeadline(s, "Stripe")).toBe("Pay not checked yet.");
    expect(payFact(s)).toEqual({ value: "—", label: "pay not checked yet" });
    expect(payStatus(undefined).kind).toBe("unchecked");
  });

  it("checked and none listed says the board doesn't list pay, not a bare 0%", () => {
    const s = payStatus(0, 0);
    expect(s.kind).toBe("none");
    expect(payHeadline(s, "Stripe")).toBe("Stripe's board doesn't list pay.");
    expect(payFact(s).value).toBe("None");
    expect(payHeadline(s, "Stripe")).not.toMatch(/0%/);
  });

  it("never claims the board lists no pay while postings are still unchecked", () => {
    const s = payStatus(0, 40);
    expect(s.kind).toBe("none");
    expect(s.partial).toBe(true);
    expect(payHeadline(s, "Stripe")).not.toContain("doesn't list pay");
    expect(payHeadline(s, "Stripe")).toBe(
      "No pay found in the roles checked so far. Some roles are not checked yet.",
    );
    expect(payFact(s).value).toBe("None yet");
  });

  it("a share is a percentage of the roles checked", () => {
    const s = payStatus(79.4, 0);
    expect(payHeadline(s, "Toast")).toBe("79% of the roles checked list pay.");
    expect(payFact(s)).toEqual({ value: "79%", label: "list pay, of those checked" });
    expect(payHeadline(payStatus(79.4, 3), "Toast")).toBe(
      "79% of the roles checked list pay. Some roles are not checked yet.",
    );
  });

  it("a tiny share is never rounded down to 0%", () => {
    expect(payFact(payStatus(0.3)).value).toBe("1%");
    expect(payFact(payStatus(100)).value).toBe("100%");
  });

  it("a posting is 'not listed' only when its pay was checked", () => {
    expect(postingPayTag("$120K–$150K", true, false)).toEqual({
      text: "$120K–$150K",
      listed: true,
    });
    expect(postingPayTag(null, true, false).text).toBe("not listed");
    expect(postingPayTag(null, false, false).text).toBe("not checked yet");
    expect(postingPayTag(null, false, true).text).toBe("not checked");
  });
});

describe("offer check", () => {
  const p25 = 14_500_000;
  const p50 = 17_700_000;
  const p75 = 21_000_000;
  it("places an offer against the middle half", () => {
    expect(offerPlace(100_000, p25, p50, p75)).toBe("below");
    expect(offerPlace(160_000, p25, p50, p75)).toBe("lower");
    expect(offerPlace(177_000, p25, p50, p75)).toBe("upper");
    expect(offerPlace(250_000, p25, p50, p75)).toBe("above");
    expect(offerWords("below")).toMatch(/^Below/);
    expect(offerWords("above")).toMatch(/^Above/);
  });
  it("says how far from the middle", () => {
    expect(offerGap(165_000, p50)).toBe("$12K under the middle");
    expect(offerGap(180_000, p50)).toBe("$3K over the middle");
    expect(offerGap(177_000, p50)).toBe("at the middle");
  });
  it("reads what people type", () => {
    expect(parseOffer("165")).toBe(165_000);
    expect(parseOffer("165k")).toBe(165_000);
    expect(parseOffer("$165,000")).toBe(165_000);
    expect(parseOffer("165000")).toBe(165_000);
    expect(parseOffer("")).toBeNull();
    expect(parseOffer("abc")).toBeNull();
    expect(parseOffer("0")).toBeNull();
    expect(fmtOffer(165_000)).toBe("165,000");
  });
  it("scales the slider to whole thousands around the middle half", () => {
    const s = offerScale(p25, p75);
    expect(s.min % 1000).toBe(0);
    expect(s.max % 1000).toBe(0);
    expect(s.min).toBeLessThan(145_000);
    expect(s.max).toBeGreaterThan(210_000);
    expect(s.at(s.min)).toBe(0);
    expect(s.at(s.max)).toBe(100);
    expect(s.at(145_000)).toBeLessThan(s.at(210_000));
    expect(s.at(1_000_000)).toBe(100);
  });
});
