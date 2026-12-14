import { describe, expect, it } from "vitest";
import { annualize, parseSalary } from "../src/salary";

describe("annualize", () => {
  it("keeps yearly, multiplies monthly by 12 and hourly by 2080", () => {
    expect(annualize(12_000_000, "year")).toBe(12_000_000);
    expect(annualize(1_000_000, "month")).toBe(12_000_000);
    expect(annualize(5_500, "hour")).toBe(11_440_000);
  });
  it("rounds to an integer", () => {
    expect(Number.isInteger(annualize(5_555.5, "hour"))).toBe(true);
  });
});

describe("parseSalary: ranges", () => {
  it.each([
    ["$120,000 – $150,000", 12_000_000, 15_000_000, "USD", "year"],
    ["Salary: $120,000 - $150,000 per year", 12_000_000, 15_000_000, "USD", "year"],
    ["$120k-$150k", 12_000_000, 15_000_000, "USD", "year"],
    ["$120K to $150K a year", 12_000_000, 15_000_000, "USD", "year"],
    ["$120-150k", 12_000_000, 15_000_000, "USD", "year"],
    ["$120 - $150k", 12_000_000, 15_000_000, "USD", "year"],
    ["$120k-150k", 12_000_000, 15_000_000, "USD", "year"],
    ["USD 100,000 - 130,000 per year", 10_000_000, 13_000_000, "USD", "year"],
    ["100,000 - 130,000 USD", 10_000_000, 13_000_000, "USD", "year"],
    ["between $90,000 and $110,000 annually", 9_000_000, 11_000_000, "USD", "year"],
    ["$55 - $65 per hour", 5_500 * 2080, 6_500 * 2080, "USD", "hour"],
    ["$55-$65/hr", 5_500 * 2080, 6_500 * 2080, "USD", "hour"],
    ["Hourly rate: $40 - $50", 4_000 * 2080, 5_000 * 2080, "USD", "hour"],
    ["$8,000 - $10,000 per month", 800_000 * 12, 1_000_000 * 12, "USD", "month"],
    ["£60,000 - £75,000 per annum", 6_000_000, 7_500_000, "GBP", "year"],
    ["€70.000", null, null, null, null],
    ["CAD 95,000 - 120,000 a year", 9_500_000, 12_000_000, "CAD", "year"],
    ["C$95,000-C$120,000", 9_500_000, 12_000_000, "CAD", "year"],
    ["$120,000.50 - $150,000.75", 12_000_050, 15_000_075, "USD", "year"],
  ])("%s", (text, min, max, currency, period) => {
    const got = parseSalary(text);
    if (min === null) return expect(got).toBeNull();
    expect(got).toEqual({ min, max, currency, period });
    expect(Number.isInteger(got!.min) && Number.isInteger(got!.max)).toBe(true);
  });

  it("infers a year from a large range with no period", () => {
    expect(parseSalary("The base range is $150,000 - $200,000 plus equity and bonus.")).toEqual({
      min: 15_000_000,
      max: 20_000_000,
      currency: "USD",
      period: "year",
    });
  });

  it("takes the first plausible range in multi-location text", () => {
    const text =
      "California: $140,000 - $180,000 per year. New York: $150,000 - $190,000 per year.";
    expect(parseSalary(text)?.min).toBe(14_000_000);
  });

  it("reads the earliest period when two are given", () => {
    expect(parseSalary("$120,000 - $150,000 per year ($58 - $72 per hour)")?.period).toBe("year");
  });
});

describe("parseSalary: single amounts", () => {
  it("reads $55/hr", () => {
    expect(parseSalary("Pay is $55/hr")).toEqual({
      min: 5_500 * 2080,
      max: 5_500 * 2080,
      currency: "USD",
      period: "hour",
    });
  });
  it("reads a single yearly figure with a salary cue", () => {
    expect(parseSalary("Base salary of $135,000")).toEqual({
      min: 13_500_000,
      max: 13_500_000,
      currency: "USD",
      period: "year",
    });
  });
  it("ignores a bare amount with no period and no pay cue", () => {
    expect(parseSalary("You will manage a $500,000 budget")).toBeNull();
    expect(parseSalary("Our office has a $55 lunch stipend")).toBeNull();
  });
});

describe("parseSalary: things that are not pay", () => {
  it.each([
    "401k matching and 5+ years of experience required",
    "We raised $100 million in Series C funding",
    "We have raised $150M and are growing 3x",
    "Revenue of $2.5 billion last year",
    "A $5,000 signing bonus and $2,000 relocation stipend",
    "Up to $1,500 per year learning stipend",
    "Valuation of $10,000,000,000",
    "Join 120,000 customers and 2,000 employees",
    "5 - 8 years of experience",
    "$55",
    "$50 - $60",
    "",
  ])("%s", (text) => {
    expect(parseSalary(text)).toBeNull();
  });

  it("rejects implausible annualized values", () => {
    expect(parseSalary("$2 - $3 per hour")).toBeNull(); // below $10,400 a year
    expect(parseSalary("$900,000,000 - $1,000,000,000 per year")).toBeNull();
    expect(parseSalary("$20,000 - $400,000 per year")).toBeNull(); // unrelated figures
  });

  it("does not mistake a pay range followed by plus bonus for a bonus", () => {
    expect(parseSalary("$120,000 - $150,000 plus bonus and equity")?.min).toBe(12_000_000);
  });

  it("skips a bad candidate and finds a later real one", () => {
    expect(parseSalary("We raised $50M. Pay range: $100,000 - $120,000 per year.")?.min).toBe(
      10_000_000,
    );
  });

  it("swaps a reversed range", () => {
    expect(parseSalary("$150,000 - $120,000 per year")).toMatchObject({
      min: 12_000_000,
      max: 15_000_000,
    });
  });

  it("the not-pay look-back stops at a sentence boundary", () => {
    expect(parseSalary("A $1,500 learning stipend. Base $130k-$160k")).toMatchObject({
      min: 13_000_000,
      max: 16_000_000,
    });
    expect(parseSalary("Signing bonus; base $130,000 - $160,000")?.min).toBe(13_000_000);
  });

  it("does not read European-format amounts (v1)", () => {
    expect(parseSalary("€70.000 - €90.000 per year")).toBeNull();
  });
});
