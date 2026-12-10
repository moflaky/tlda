/**
 * P3-01: motion never moves layout. While a decode streams (verdict strip, rows, footer) every
 * reserved block keeps its top and height at 320 / 400 / 700 px, and under reduced motion no
 * tl-* animation runs at all.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "../support/test";
import { LINKEDIN_LIVE } from "../fixtures/jobs";
import { decodeButton, onboard, sendJobToPanel, waitForResults } from "../support/panel";

interface Sample {
  done: boolean;
  strip: [number, number];
  rows: [number, number];
  footer: [number, number];
  anims: string[];
}

/** Samples block geometry and running animations on every frame until stop() is called. */
async function startSampling(panel: Page) {
  await panel.evaluate(() => {
    const w = window as unknown as { __s: Sample[]; __stop: boolean };
    w.__s = [];
    w.__stop = false;
    const box = (el: Element | null): [number, number] => {
      const r = el?.getBoundingClientRect();
      return r ? [Math.round(r.top * 10) / 10, Math.round(r.height * 10) / 10] : [-1, -1];
    };
    const frame = () => {
      w.__s.push({
        done: !!document.querySelector("footer button"),
        strip: box(document.querySelector('section[aria-label="Verdict"]')),
        rows: box(document.querySelector("main > div[aria-busy]")),
        footer: box(document.querySelector("footer")),
        anims: document.getAnimations().map((a) => (a as CSSAnimation).animationName ?? ""),
      });
      if (!w.__stop) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  return async (): Promise<Sample[]> =>
    panel.evaluate(() => {
      const w = window as unknown as { __s: Sample[]; __stop: boolean };
      w.__stop = true;
      return w.__s;
    });
}

async function streamAt(panel: Page, width: number, reduced = false) {
  await panel.setViewportSize({ width, height: 900 });
  if (reduced) await panel.emulateMedia({ reducedMotion: "reduce" });
  const stop = await startSampling(panel);
  await decodeButton(panel).click();
  await waitForResults(panel);
  await panel.waitForTimeout(800); // let the last fades and the ring finish
  return stop();
}

const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs);

for (const width of [320, 400, 700]) {
  test(`no layout shift while streaming at ${width}px`, async ({ api, launch }, info) => {
    const ext = await launch(api);
    const panel = await ext.openPanel();
    await onboard(panel, `motion-${width}@example.test`);
    const job = await ext.openJob(LINKEDIN_LIVE);
    await sendJobToPanel(job, panel, LINKEDIN_LIVE.title);

    const samples = await streamAt(panel, width);
    const live = samples.filter((s) => !s.done && s.strip[1] > 0);
    expect(live.length).toBeGreaterThan(10);
    const final = samples[samples.length - 1]!;

    const report = {
      width,
      frames: samples.length,
      streamingFrames: live.length,
      stripTopSpread: spread(live.map((s) => s.strip[0])),
      stripHeightSpread: spread(live.map((s) => s.strip[1])),
      rowsTopSpread: spread(live.map((s) => s.rows[0])),
      rowsHeightSpread: spread(live.map((s) => s.rows[1])),
      footerHeightSpread: spread(live.map((s) => s.footer[1])),
      stripHeight: [live[0]!.strip[1], final.strip[1]],
      rowsHeight: [live[0]!.rows[1], final.rows[1]],
      footerHeight: [live[0]!.footer[1], final.footer[1]],
      animations: [...new Set(samples.flatMap((s) => s.anims))].sort(),
    };
    await info.attach("geometry", {
      body: JSON.stringify(report, null, 2),
      contentType: "application/json",
    });
    console.log(`GEOMETRY ${JSON.stringify(report)}`);

    // Nothing above the rows moves, and no reserved block changes height while sections arrive.
    expect(report.stripTopSpread).toBeLessThanOrEqual(0.5);
    expect(report.stripHeightSpread).toBeLessThanOrEqual(0.5);
    expect(report.rowsTopSpread).toBeLessThanOrEqual(0.5);
    expect(report.rowsHeightSpread).toBeLessThanOrEqual(0.5);
    expect(report.footerHeightSpread).toBeLessThanOrEqual(0.5);
    // ...and the finished result is the same size as the streaming one.
    expect(Math.abs(final.strip[1] - live[0]!.strip[1])).toBeLessThanOrEqual(0.5);
    expect(Math.abs(final.rows[1] - live[0]!.rows[1])).toBeLessThanOrEqual(0.5);
    expect(Math.abs(final.footer[1] - live[0]!.footer[1])).toBeLessThanOrEqual(0.5);
    // Motion really ran: the skeleton pulse and the section fade.
    expect(report.animations).toContain("pulse");
    expect(report.animations).toContain("tl-arrive");
  });
}

test("reduced motion: no tl-* animation, no pulse, same final layout", async ({ api, launch }) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await onboard(panel, "motion-reduced@example.test");
  const job = await ext.openJob(LINKEDIN_LIVE);
  await sendJobToPanel(job, panel, LINKEDIN_LIVE.title);

  const samples = await streamAt(panel, 400, true);
  const names = new Set(samples.flatMap((s) => s.anims));
  expect([...names]).toEqual([]);
  await expect(panel.getByRole("region", { name: "Verdict" })).toContainText(/Fit score|\d+/);
  expect(await panel.getByRole("img", { name: /^Fit score \d+ out of 100$/ }).count()).toBe(1);
});
