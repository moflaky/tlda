// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHotkeyHandler } from "../src/background/hotkey";
import { detectJob, detectJobExplicit } from "../src/content/detect";
import { watchNavigation } from "../src/content/navigation";
import { watchApply } from "../src/content/applyWatcher";
import { startContent } from "../src/content/controller";
import { createOverlay, HOST_TAG } from "../src/content/overlay";
import { jobKey } from "../src/lib/jobkey";
import { DEFAULT_SETTINGS, type Settings } from "../src/lib/settings";
import { loadPage, NOW } from "./helpers";

const LI1 = "https://www.linkedin.com/jobs/view/3900000001/";
const LI2 = "https://www.linkedin.com/jobs/view/3900000002/";

let stop: (() => void) | undefined;
beforeEach(() => {
  vi.useFakeTimers();
  document.head.innerHTML = "";
});
afterEach(() => {
  stop?.();
  stop = undefined;
  vi.useRealTimers();
  document.body.innerHTML = "";
});

function mount(page: string) {
  document.body.innerHTML = loadPage(page).body.innerHTML;
}

function boot(opts: { settings?: Partial<Settings>; check?: unknown; url?: { v: string } } = {}) {
  const url = opts.url ?? { v: LI1 };
  const send = vi.fn(async (msg: { type: string }) => {
    if (msg.type === "apply:check") {
      return opts.check === undefined
        ? {
            decodeId: "d1",
            title: "Product Designer",
            company: "Fernhill Studio",
            firstTime: false,
          }
        : opts.check;
    }
    return null;
  });
  const settings = { ...DEFAULT_SETTINGS, ...opts.settings };
  const overlay = createOverlay(document);
  const c = startContent({
    doc: document,
    win: window,
    overlay,
    getUrl: () => url.v,
    now: () => NOW,
    send: send as never,
    getSettings: async () => settings,
    onSettingsChange: () => () => undefined,
  });
  stop = c.stop;
  return { send, url, overlay, controller: c, settings };
}

/** Lets the toast chunk (dynamic import) load and React render. */
const settle = async () => {
  await vi.advanceTimersByTimeAsync(0);
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(0);
};
const shadow = () => document.querySelector(HOST_TAG)?.shadowRoot ?? null;
const clickApply = () => {
  const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
  document.querySelector(".jobs-apply-button")!.dispatchEvent(ev);
  return ev;
};

describe("job key", () => {
  it("treats LinkedIn view and search-pane URLs for one job as the same", () => {
    expect(jobKey(LI1)).toBe(
      jobKey("https://www.linkedin.com/jobs/search/?currentJobId=3900000001&x=1"),
    );
    expect(jobKey(LI1)).not.toBe(jobKey(LI2));
  });
});

describe("detection", () => {
  it("passive detection ignores Readability; the hotkey path falls back to it", () => {
    const doc = loadPage("readability-plain.html");
    const url = "https://example.test/careers/some-page";
    expect(detectJob(doc, url, NOW)).toBeNull();
    expect(detectJobExplicit(doc, url, NOW)?.source).toBe("readability");
  });

  it("Alt+Shift+D opens the panel first, then injects", async () => {
    const calls: string[] = [];
    const onCommand = createHotkeyHandler({
      activeTabId: async () => 3,
      openPanel: async (id) => void calls.push(`open:${id}`),
      inject: async (id) => void calls.push(`inject:${id}`),
    });
    await onCommand(5);
    await onCommand();
    expect(calls).toEqual(["open:5", "inject:5", "open:3", "inject:3"]);
  });
});

describe("pill and SPA navigation", () => {
  it("shows a pill for a detected job and sends decode:request on click", async () => {
    mount("linkedin-view-easyapply.html");
    const { send } = boot();
    await vi.advanceTimersByTimeAsync(0);
    const pill = shadow()!.querySelector<HTMLButtonElement>(".pill")!;
    expect(pill.hidden).toBe(false);
    expect(pill.getAttribute("aria-label")).toBeTruthy();
    pill.click();
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "decode:request",
        open: true,
        job: expect.objectContaining({ title: "Product Designer" }),
      }),
    );
  });

  it("re-detects within 1 s when the URL and detail pane change", async () => {
    mount("linkedin-view-easyapply.html");
    const { controller, url } = boot();
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.current()?.title).toBe("Product Designer");

    url.v = LI2;
    history.pushState({}, "", "/jobs/view/3900000002/");
    document.querySelector("h1")!.textContent = "Brand Designer"; // SPA re-renders the pane
    await vi.advanceTimersByTimeAsync(999);
    expect(controller.current()?.title).toBe("Brand Designer");
    expect(controller.current()?.url).toBe(LI2);
  });

  it("hides the pill when the page stops having a job", async () => {
    mount("linkedin-view-easyapply.html");
    boot();
    await vi.advanceTimersByTimeAsync(0);
    document.body.innerHTML = "";
    await vi.advanceTimersByTimeAsync(500);
    expect(shadow()!.querySelector<HTMLButtonElement>(".pill")!.hidden).toBe(true);
  });

  it("respects the pill toggle", async () => {
    mount("linkedin-view-easyapply.html");
    boot({ settings: { showPill: false } });
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector(HOST_TAG)).toBeNull();
  });
});

describe("apply watcher", () => {
  it("shows the toast for a decoded job and never prevents the click", async () => {
    mount("linkedin-view-easyapply.html");
    const { send } = boot();
    await vi.advanceTimersByTimeAsync(0);
    const ev = clickApply();
    expect(ev.defaultPrevented).toBe(false);
    await vi.advanceTimersByTimeAsync(50);
    await settle();
    const toast = shadow()!.querySelector("[data-phase]")!;
    expect(toast.textContent).toContain("Applied to Fernhill Studio?");
    expect(send).toHaveBeenCalledWith({ type: "apply:check", url: LI1 });

    const yes = [...toast.querySelectorAll("button")].find(
      (b) => b.textContent === "Yes, I applied",
    )!;
    yes.click();
    await vi.advanceTimersByTimeAsync(50);
    expect(send).toHaveBeenCalledWith({ type: "apply:confirm", decodeId: "d1" });
    expect(shadow()!.querySelector("[data-phase]")!.textContent).toContain(
      "Saved ✓ We’ll check in next week.",
    );
  });

  it("does not stop propagation: the site's own handlers still run", async () => {
    mount("linkedin-view-easyapply.html");
    boot();
    await vi.advanceTimersByTimeAsync(0);
    const site = vi.fn();
    document.querySelector(".jobs-apply-button")!.addEventListener("click", site);
    clickApply();
    expect(site).toHaveBeenCalledOnce();
  });

  it("shows the first-time note once and dismisses after 8 s", async () => {
    mount("linkedin-view-easyapply.html");
    boot({ check: { decodeId: "d1", title: "T", company: null, firstTime: true } });
    await vi.advanceTimersByTimeAsync(0);
    clickApply();
    await settle();
    const toast = shadow()!.querySelector("[data-phase]")!;
    expect(toast.textContent).toContain("Applied to Fernhill Studio?"); // falls back to the page job
    [...toast.querySelectorAll("button")].find((b) => b.textContent === "Yes, I applied")!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(toast.textContent).toContain("Shared anonymously");
    await vi.advanceTimersByTimeAsync(8000);
    expect(shadow()!.querySelector("[data-phase]")).toBeNull();
  });

  it("Not yet dismisses without calling the worker again", async () => {
    mount("linkedin-view-easyapply.html");
    const { send } = boot();
    await vi.advanceTimersByTimeAsync(0);
    clickApply();
    await settle();
    [...shadow()!.querySelectorAll("button")].find((b) => b.textContent === "Not yet")!.click();
    expect(shadow()!.querySelector("[data-phase]")).toBeNull();
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: "apply:confirm" }));
  });

  it("no toast when the job was not decoded", async () => {
    mount("linkedin-view-easyapply.html");
    boot({ check: null });
    await vi.advanceTimersByTimeAsync(0);
    clickApply();
    await settle();
    expect(shadow()!.querySelector("[data-phase]")).toBeNull();
  });

  it("no toast (and no worker call) when the Applied? toggle is off", async () => {
    mount("linkedin-view-easyapply.html");
    const { send } = boot({ settings: { askApplied: false } });
    await vi.advanceTimersByTimeAsync(0);
    clickApply();
    await settle();
    expect(shadow()!.querySelector("[data-phase]")).toBeNull();
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: "apply:check" }));
  });
});

describe("style isolation", () => {
  it("adds no style elements outside the shadow root except the @font-face block", async () => {
    mount("linkedin-view-easyapply.html");
    boot();
    await vi.advanceTimersByTimeAsync(0);
    clickApply();
    await settle();
    const outside = [...document.querySelectorAll("style, link[rel=stylesheet]")];
    expect(outside.map((s) => s.id)).toEqual(["tlda-fonts"]);
    const css = outside[0]!.textContent!;
    expect(css.replace(/@font-face\{[^}]*\}/g, "").trim()).toBe("");
    // Everything else lives in the shadow root, with the host reset and tokens scoped to :host.
    // (the ui stylesheet adopted for the toast is a second <style>; both must be scoped)
    const inner = [...shadow()!.querySelectorAll("style")].map((x) => x.textContent).join(" ");
    expect(inner).toContain(":host");
    expect(inner).not.toMatch(/:root|@import|#[0-9a-fA-F]{3,8}\b/);
    expect(document.querySelector(HOST_TAG)!.children.length).toBe(0);
  });
});

describe("resilience", () => {
  it("refresh fires within 1 s even when the DOM mutates every 100 ms for 3 s", async () => {
    const onChange = vi.fn();
    const off = watchNavigation(window, document, onChange);
    const tick = () => document.body.appendChild(document.createElement("i"));
    tick();
    for (let t = 0; t < 1000; t += 100) {
      await vi.advanceTimersByTimeAsync(100);
      tick();
    }
    expect(onChange).toHaveBeenCalled();
    onChange.mockClear();
    for (let t = 0; t < 2000; t += 100) {
      await vi.advanceTimersByTimeAsync(100);
      tick();
    }
    expect(onChange.mock.calls.length).toBeGreaterThanOrEqual(2);
    off();
  });

  it("a throwing getButtons does not escape and the click is not prevented", () => {
    const errors: unknown[] = [];
    const onErr = (e: ErrorEvent) => errors.push(e);
    window.addEventListener("error", onErr);
    const off = watchApply(
      document,
      () => {
        throw new Error("Extension context invalidated.");
      },
      () => undefined,
    );
    const btn = document.body.appendChild(document.createElement("button"));
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
    expect(() => btn.dispatchEvent(ev)).not.toThrow();
    expect(ev.defaultPrevented).toBe(false);
    expect(errors).toEqual([]);
    window.removeEventListener("error", onErr);
    off();
  });

  it("rejecting getSettings causes no unhandled rejection", async () => {
    const rejections: unknown[] = [];
    const onRej = (r: unknown) => rejections.push(r);
    process.on("unhandledRejection", onRej);
    mount("linkedin-view-easyapply.html");
    stop = startContent({
      doc: document,
      win: window,
      overlay: createOverlay(document),
      getUrl: () => LI1,
      now: () => NOW,
      send: (async () => null) as never,
      getSettings: () => Promise.reject(new Error("Extension context invalidated.")),
      onSettingsChange: () => () => undefined,
    }).stop;
    clickApply();
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    await new Promise((r) => setTimeout(r, 10));
    process.off("unhandledRejection", onRej);
    expect(rejections).toEqual([]);
  });
});
