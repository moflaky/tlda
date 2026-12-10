// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOverlay } from "../src/content/overlay";
import { MOTION_MS } from "../src/lib/motion";

function setReduced(reduce: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn(() => ({ matches: reduce }) as MediaQueryList),
  });
}
const pillOf = (host: HTMLElement) => host.shadowRoot!.querySelector<HTMLButtonElement>(".pill")!;

beforeEach(() => {
  vi.useFakeTimers();
  document.head.innerHTML = "";
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
  document.documentElement.querySelectorAll("tlda-root").forEach((n) => n.remove());
  // @ts-expect-error restore the jsdom default (no matchMedia)
  delete window.matchMedia;
});

describe("pill leave animation", () => {
  it("under reduced motion the pill hides at once", () => {
    setReduced(true);
    const o = createOverlay(document);
    o.showPill(() => undefined);
    o.hidePill();
    expect(pillOf(o.host).hidden).toBe(true);
    expect(pillOf(o.host).classList.contains("tl-pop-out")).toBe(false);
  });

  it("with motion allowed it fades out first, then hides after the leave duration", () => {
    setReduced(false);
    const o = createOverlay(document);
    o.showPill(() => undefined);
    o.hidePill();
    const pill = pillOf(o.host);
    expect(pill.hidden).toBe(false);
    expect(pill.classList.contains("tl-pop-out")).toBe(true);
    vi.advanceTimersByTime(MOTION_MS.pillOut - 1);
    expect(pill.hidden).toBe(false);
    vi.advanceTimersByTime(1);
    expect(pill.hidden).toBe(true);
    expect(pill.classList.contains("tl-pop-out")).toBe(false);
  });

  it("showing the pill again cancels a leave in progress", () => {
    setReduced(false);
    const o = createOverlay(document);
    o.showPill(() => undefined);
    o.hidePill();
    o.showPill(() => undefined);
    vi.advanceTimersByTime(MOTION_MS.pillOut * 3);
    expect(pillOf(o.host).hidden).toBe(false);
    expect(pillOf(o.host).classList.contains("tl-pop-out")).toBe(false);
  });

  it("the shadow stylesheet has its own reduced-motion gate and pulls in motion.css", () => {
    const o = createOverlay(document);
    const css = o.host.shadowRoot!.querySelector("style")!.textContent!;
    // (vitest does not process ?inline CSS, so the imported tokens and motion.css are empty here;
    // the built bundle is checked in the e2e geometry run.)
    expect(css).toContain("@media (prefers-reduced-motion: no-preference)");
    expect(css).toContain("animation: tl-pop-in var(--tl-dur-pill-in)");
    expect(readFileSync(join(process.cwd(), "src/content/overlay.css.ts"), "utf8")).toContain(
      'import motion from "../motion.css?inline"',
    );
  });
});

describe("toast leave animation", () => {
  async function openToast(o: ReturnType<typeof createOverlay>) {
    vi.useRealTimers();
    o.showToast({ company: "Acme", firstTime: false, onYes: async () => undefined });
    await vi.waitFor(() => expect(o.host.shadowRoot!.querySelector("[data-phase]")).not.toBeNull());
    vi.useFakeTimers();
  }
  const container = (o: ReturnType<typeof createOverlay>) =>
    o.host.shadowRoot!.querySelector("[data-phase]")!.parentElement;

  it("under reduced motion the toast is removed at once", async () => {
    setReduced(true);
    const o = createOverlay(document);
    await openToast(o);
    o.hideToast();
    expect(o.host.shadowRoot!.querySelector("[data-phase]")).toBeNull();
  });

  it("with motion allowed it fades out, then unmounts; destroy cleans up a leave in progress", async () => {
    setReduced(false);
    const o = createOverlay(document);
    await openToast(o);
    const c = container(o)!;
    o.hideToast();
    expect(o.isToastOpen()).toBe(false);
    expect(c.classList.contains("tl-pop-out")).toBe(true);
    expect(c.isConnected).toBe(true);
    vi.advanceTimersByTime(MOTION_MS.pillOut);
    expect(c.isConnected).toBe(false);

    await openToast(o);
    const c2 = container(o)!;
    o.hideToast();
    o.destroy();
    expect(c2.isConnected).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
