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

describe("pay found in real descriptions (2026-12-17)", () => {
  const usd = (text: string) => {
    const p = parseSalary(text);
    return p && [p.min / 100, p.max / 100, p.currency, p.period];
  };
  it("a word like Equity on the next line does not disqualify a range", () => {
    expect(usd("Base Salary: $130,000 - $155,000 \nEquity in the form of stock options")).toEqual([
      130_000,
      155_000,
      "USD",
      "year",
    ]);
    expect(usd("a $5,000 - $10,000 signing bonus")).toBeNull();
  });
  it("reads the period from earlier in the sentence", () => {
    expect(usd("The monthly salary range for this position is $5,500 to $9,500.")).toEqual([
      66_000,
      114_000,
      "USD",
      "month",
    ]);
  });
  it("reads a sign after the figure", () => {
    expect(usd("The base salary range for this role is 103,000€ - 130,000€.")).toEqual([
      103_000,
      130_000,
      "EUR",
      "year",
    ]);
  });
  it("a code before a bare dollar sign says whose dollars they are", () => {
    expect(usd("at a CAD $30/hour contract rate")).toEqual([62_400, 62_400, "CAD", "hour"]);
    expect(usd("USD $100,000 - $165,000")).toEqual([100_000, 165_000, "USD", "year"]);
  });
  it("reads an hourly range with the unit on each figure", () => {
    expect(usd("Level 1-5: $23/hr-$26/hr")).toEqual([47_840, 54_080, "USD", "hour"]);
    expect(usd("Wireman: $32/hr - $37hr.")).toEqual([66_560, 76_960, "USD", "hour"]);
  });
  it.each([
    "consistently hitting quota (typically in the $300K–$750K range) sold through multi-stakeholder cycles",
    "a portfolio of Enterprise customers, typically €20K–€100K ARR, handling renewals",
    "a track record in the $50K-250K ACV range",
    "closing $100K - $400K deals",
    "Own a €300K annual budget covering field marketing",
  ])("does not read a sales figure as pay: %s", (text) => {
    expect(parseSalary(text)).toBeNull();
  });
  it("still reads pay that mentions a quota or OTE", () => {
    expect(
      usd("Quota-carrying role. Salary range is $220,500 - $231,600 OTE (50/50 split)"),
    ).toEqual([220_500, 231_600, "USD", "year"]);
    expect(usd("Base compensation range: $185,000 - $205,000 Equity is included")).toEqual([
      185_000,
      205_000,
      "USD",
      "year",
    ]);
  });
  it("finds pay deep inside a long description", () => {
    const filler = "We build things for people in Europe and beyond. ".repeat(400);
    expect(usd(`${filler}Pay: $120k-$150k${filler}`)).toEqual([120_000, 150_000, "USD", "year"]);
  });
});
