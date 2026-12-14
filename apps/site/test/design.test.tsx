import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Pulse } from "@tlda/shared";
import { anchorFor, lastIndex, peakIndex } from "../src/charts/scale";
import { CompanySearch, stepActive } from "../src/components/CompanySearch";
import { rangePositions } from "../src/components/PayRange";
import { Bar, Empty, Stat, StatGrid } from "../src/components/ui";
import { suggestedCompanies } from "../src/pages/Home";

const pulse = JSON.parse(
  readFileSync(new URL("./fixtures/pulse.json", import.meta.url), "utf8"),
) as Pulse;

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
  it("the compact variant has a hidden label and no submit button", () => {
    const compact = renderToStaticMarkup(<CompanySearch variant="compact" />);
    expect(compact).toContain('class="sr-only"');
    expect(compact).not.toContain('type="submit"');
    expect(out).toContain('type="submit"');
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

describe("suggested companies", () => {
  it("are unique names taken from today's numbers, capped", () => {
    const picks = suggestedCompanies(pulse, 3);
    expect(picks.length).toBeLessThanOrEqual(3);
    expect(new Set(picks.map((c) => c.slug)).size).toBe(picks.length);
    expect(suggestedCompanies({ ...pulse, hiring: [], longest_open: [], slowing: [] })).toEqual([]);
  });
});

describe("shared pieces", () => {
  it("Bar clamps to the track and hides itself from screen readers", () => {
    const out = renderToStaticMarkup(<Bar value={500} max={100} />);
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain("width:100%");
    expect(renderToStaticMarkup(<Bar value={1} max={0} />)).toContain("width:0%");
  });
  it("a linked Stat puts the link in the caption", () => {
    const out = renderToStaticMarkup(
      <StatGrid label="n">
        <Stat label="Open now" value="12" href="/explore" />
      </StatGrid>,
    );
    expect(out).toMatch(/<dt[^>]*><a href="\/explore"[^>]*>Open now<\/a><\/dt>/);
  });
  it("Empty has a title and one plain sentence", () => {
    const out = renderToStaticMarkup(<Empty>Tracking began today.</Empty>);
    expect(out).toContain("Not enough data yet");
    expect(out).toContain("Tracking began today.");
  });
});
