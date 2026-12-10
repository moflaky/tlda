// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOverlay } from "../src/content/overlay";

beforeEach(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn(() => ({ matches: true }) as MediaQueryList), // reduced motion: no timers
  });
  document.body.innerHTML = '<button id="page">Page control</button>';
});
afterEach(() => {
  document.body.innerHTML = "";
  document.documentElement.querySelectorAll("tlda-root").forEach((n) => n.remove());
  // @ts-expect-error restore the jsdom default (no matchMedia)
  delete window.matchMedia;
});

const root = (o: ReturnType<typeof createOverlay>) => o.host.shadowRoot!;

async function openToast(o: ReturnType<typeof createOverlay>, onDismiss = vi.fn()) {
  o.showToast({ company: "Acme", firstTime: false, onYes: async () => undefined, onDismiss });
  await vi.waitFor(() => expect(root(o).querySelector("[data-phase]")).not.toBeNull());
  return onDismiss;
}

describe("overlay keyboard access", () => {
  it("the pill is a labelled button and showing it does not take focus", () => {
    const page = document.getElementById("page")!;
    page.focus();
    const o = createOverlay(document);
    o.showPill(() => undefined);
    const pill = root(o).querySelector<HTMLButtonElement>(".pill")!;
    expect(pill.tagName).toBe("BUTTON");
    expect(pill.type).toBe("button");
    expect(pill.getAttribute("aria-label")).toBe("Decode this job with tl;da");
    expect(document.activeElement).toBe(page);
    o.destroy();
  });

  it("the toast does not take focus, and Escape inside it dismisses it and returns focus to the page", async () => {
    const page = document.getElementById("page")!;
    page.focus();
    const o = createOverlay(document);
    const onDismiss = await openToast(o);
    expect(document.activeElement).toBe(page);

    // The user Tabs into the toast...
    const yes = [...root(o).querySelectorAll("button")].find((b) =>
      /Yes, I applied/.test(b.textContent ?? ""),
    )!;
    yes.focus();
    expect(root(o).activeElement).toBe(yes);
    yes.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }),
    );

    expect(root(o).querySelector("[data-phase]")).toBeNull();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(page);
    o.destroy();
  });

  it("Escape with focus on the page leaves the toast alone (the page may be using that key)", async () => {
    const o = createOverlay(document);
    await openToast(o);
    document.getElementById("page")!.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(root(o).querySelector("[data-phase]")).not.toBeNull();
    o.destroy();
  });
});
