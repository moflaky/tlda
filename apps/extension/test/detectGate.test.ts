// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startContent, DETECT_SETTLE_MS } from "../src/content/controller";
import { createOverlay } from "../src/content/overlay";
import { DEFAULT_SETTINGS } from "../src/lib/settings";
import { loadPage } from "./helpers";

const URL1 = "https://www.linkedin.com/jobs/view/3900000001/";

let stop: (() => void) | undefined;
let hidden = false;
beforeEach(() => {
  vi.useFakeTimers();
  hidden = false;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
    hidden ? "hidden" : "visible",
  );
  document.body.innerHTML = loadPage("linkedin-view-external.html").body.innerHTML;
});
afterEach(() => {
  stop?.();
  stop = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

function boot(url = { v: URL1 }) {
  const getSettings = vi.fn(async () => DEFAULT_SETTINGS);
  const onJobChange = vi.fn();
  const c = startContent({
    doc: document,
    win: window,
    overlay: createOverlay(document),
    getUrl: () => url.v,
    now: () => new Date(Date.now()),
    send: (async () => null) as never,
    getSettings,
    onSettingsChange: () => () => undefined,
    onJobChange,
  });
  stop = c.stop;
  return { c, getSettings, onJobChange, url };
}

/** LinkedIn-style churn: a node added somewhere every 100 ms for `ms`. */
async function churn(ms: number) {
  for (let t = 0; t < ms; t += 100) {
    document.body.appendChild(document.createElement("i"));
    await vi.advanceTimersByTimeAsync(100);
  }
}

const queries = () => vi.spyOn(document, "querySelector");

describe("detection under DOM churn", () => {
  it("stops re-reading the page once a job is found and the URL is unchanged", async () => {
    const { c, getSettings } = boot();
    await vi.advanceTimersByTimeAsync(0);
    expect(c.current()).not.toBeNull();
    await churn(DETECT_SETTLE_MS + 1000); // let the settle window pass
    const spy = queries();
    await churn(10_000);
    expect(spy).not.toHaveBeenCalled();
    expect(getSettings).toHaveBeenCalledTimes(1); // read once, not per mutation
  });

  it("re-reads after the URL changes, within the settle window", async () => {
    const { c, url, onJobChange } = boot();
    await vi.advanceTimersByTimeAsync(0);
    await churn(DETECT_SETTLE_MS + 1000);
    onJobChange.mockClear();
    url.v = "https://www.linkedin.com/jobs/view/3900000002/";
    const title = document.querySelector("h1, .job-details-jobs-unified-top-card__job-title");
    await churn(400);
    if (title) title.textContent = "Staff Designer"; // the pane re-renders after the URL change
    await churn(1500);
    expect(c.current()?.url).toContain("3900000002");
    expect(c.current()?.title).toContain("Staff Designer");
    expect(onJobChange).toHaveBeenCalled();
  });

  it("does nothing in a background tab and re-reads when it becomes visible", async () => {
    const { c, url } = boot();
    await vi.advanceTimersByTimeAsync(0);
    hidden = true;
    url.v = "https://www.linkedin.com/jobs/view/3900000002/";
    const spy = queries();
    await churn(5000);
    expect(spy).not.toHaveBeenCalled();
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(spy).toHaveBeenCalled();
    expect(c.current()?.url).toContain("3900000002");
  });
});
