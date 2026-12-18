import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { anchorFor, lastIndex, peakIndex } from "../src/charts/scale";
import { CompanySearch, stepActive } from "../src/components/CompanySearch";
import { rangePositions, spanOn } from "../src/components/PayRange";
import { AgePill, AgeStack, Bar, Empty, Fact, Facts } from "../src/components/ui";

describe("stepActive (combobox keyboard)", () => {
  it("Down from none lands on the first, Up on the last", () => {
    expect(stepActive(-1, 1, 5)).toBe(0);
    expect(stepActive(-1, -1, 5)).toBe(4);
  });
  it("wraps at both ends", () => {
    expect(stepActive(4, 1, 5)).toBe(0);
    expect(stepActive(0, -1, 5)).toBe(4);
    expect(stepActive(2, 1, 5)).toBe(3);
  });
  it("is -1 with no options", () => {
    expect(stepActive(0, 1, 0)).toBe(-1);
  });
});

describe("combobox markup", () => {
  const out = renderToStaticMarkup(<CompanySearch variant="hero" />);
  it("has the combobox role, list popup and a closed state", () => {
    expect(out).toContain('role="combobox"');
    expect(out).toContain('aria-autocomplete="list"');
    expect(out).toContain('aria-expanded="false"');
    expect(out).toContain('role="search"');
    expect(out).toContain('role="status"');
    expect(out).not.toContain('role="listbox"');
  });
  it("both variants have a hidden label, the / shortcut hint and use the search look", () => {
    const compact = renderToStaticMarkup(<CompanySearch variant="compact" />);
    expect(compact).toContain('class="sr-only"');
    expect(compact).toContain('class="mini"');
    expect(compact).toContain("<kbd");
    expect(out).toContain('class="sbox"');
    expect(out).toContain("Look up</button>");
    expect(out).toContain('aria-keyshortcuts="/"');
  });
});

describe("chart annotations", () => {
  it("lastIndex skips trailing nulls", () => {
    expect(lastIndex([1, 2, null, null])).toBe(1);
    expect(lastIndex([null, null])).toBe(-1);
  });
  it("peak is called out only when it is above and clear of the latest value", () => {
    const v = [1, 2, 9, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3];
    expect(peakIndex(v)).toBe(2);
    // The latest value is the max: nothing extra to say.
    expect(peakIndex([1, 2, 3, 4, 5])).toBeNull();
    // The peak is right next to the latest value: the two labels would touch.
    expect(peakIndex([1, 1, 1, 1, 1, 1, 1, 1, 1, 9, 5])).toBeNull();
    // Flat, short and empty series.
    expect(peakIndex([3, 3, 3, 3, 3, 3, 3, 3])).toBeNull();
    expect(peakIndex([5])).toBeNull();
    expect(peakIndex([null, null])).toBeNull();
  });
  it("labels stay inside the plot", () => {
    expect(anchorFor(5, 400)).toBe("start");
    expect(anchorFor(200, 400)).toBe("middle");
    expect(anchorFor(390, 400)).toBe("end");
  });
});

describe("pay range positions", () => {
  it("orders p25 < median < p75 inside 0-100", () => {
    const p = rangePositions(12_500_000, 16_000_000, 20_500_000);
    expect(p.p25).toBeGreaterThan(0);
    expect(p.p25).toBeLessThan(p.p50);
    expect(p.p50).toBeLessThan(p.p75);
    expect(p.p75).toBeLessThan(100);
  });
  it("does not divide by zero when all three are equal", () => {
    const p = rangePositions(10_000_000, 10_000_000, 10_000_000);
    for (const v of Object.values(p)) expect(Number.isFinite(v)).toBe(true);
  });
});

describe("range on a shared scale", () => {
  it("places the span and median inside the track", () => {
    const p = spanOn(100, 150, 200, 0, 400);
    expect(p).toEqual({ left: 25, right: 50, med: 37.5 });
    expect(spanOn(5, 5, 5, 5, 5).left).toBe(0);
  });
});

describe("shared pieces", () => {
  it("Bar clamps to the track, takes an age tone and hides itself from screen readers", () => {
    const out = renderToStaticMarkup(<Bar value={500} max={100} tone="a4" />);
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain('class="bar a4"');
    expect(out).toContain("width:100%");
    expect(renderToStaticMarkup(<Bar value={1} max={0} />)).toContain("width:0%");
  });
  it("AgePill prints the number and the bucket class; unknown is a dash", () => {
    expect(renderToStaticMarkup(<AgePill days={412} />)).toContain('class="age a4">412 days');
    expect(renderToStaticMarkup(<AgePill days={6} prefix="Open " />)).toContain("Open 6 days");
    expect(renderToStaticMarkup(<AgePill days={null} />)).toContain("—");
  });
  it("AgeStack names every bucket with its count and describes the picture", () => {
    const out = renderToStaticMarkup(<AgeStack days={[1, 2, 40, 100, 400, null]} />);
    expect(out).toContain("Under 1 month · 2");
    expect(out).toContain("Over 1 year · 1");
    expect(out).toContain('role="img"');
  });
  it("Facts puts the label before the value in the markup", () => {
    const out = renderToStaticMarkup(
      <Facts label="n">
        <Fact label="open postings" value="12" tone="up" />
      </Facts>,
    );
    expect(out).toMatch(/<dt>open postings<\/dt><dd class="up">12<\/dd>/);
  });
  it("Empty has a title and one plain sentence", () => {
    const out = renderToStaticMarkup(<Empty>Tracking began today.</Empty>);
    expect(out).toContain("Not enough data yet");
    expect(out).toContain("Tracking began today.");
  });
});
