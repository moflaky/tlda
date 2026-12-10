// @vitest-environment jsdom
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../src/sidepanel/App";
import { focusHeading, headingOf, createFocusReturn } from "../../src/lib/focus";
import { announcementFor, undoLine } from "../../src/state/announce";
import { initialState, type AppState } from "../../src/state/store";
import { summary, setup } from "./helpers";

vi.stubGlobal("chrome", {
  runtime: {
    sendMessage: vi.fn(async () => ({ ok: true, data: null })),
    onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
  },
  tabs: {
    query: vi.fn(async () => []),
    sendMessage: vi.fn(async () => null),
    onActivated: { addListener: vi.fn(), removeListener: vi.fn() },
  },
  windows: { onFocusChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
  storage: { onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
});
afterEach(() => {
  history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});
const open = (name: string) => history.replaceState(null, "", `/?state=${name}`);

const state = (over: Partial<AppState>): AppState => ({ ...initialState(), ...over });
const decodeView = (score: number | null) =>
  ({ done: true, example: false, match: score === null ? null : { score } }) as never;

describe("announcementFor", () => {
  it("says 'Decode ready, fit score N' when a decode finishes with a resume", () => {
    const prev = state({ decoding: true });
    expect(announcementFor(prev, state({ decoding: false, decode: decodeView(74) }))).toBe(
      "Decode ready, fit score 74",
    );
  });

  it("says just 'Decode ready' without a resume", () => {
    expect(
      announcementFor(
        state({ decoding: true }),
        state({ decoding: false, decode: decodeView(null) }),
      ),
    ).toBe("Decode ready");
  });

  it("is silent while sections arrive, on a cancelled decode, and for the example decode", () => {
    const streaming = state({ decoding: true, decode: { done: false } as never });
    expect(
      announcementFor(streaming, { ...streaming, decode: { done: false, ghost: {} } as never }),
    ).toBeNull();
    expect(announcementFor(streaming, state({ decoding: false, decode: null }))).toBeNull();
    expect(
      announcementFor(
        state({ decoding: true }),
        state({ decoding: false, decode: { done: true, example: true } as never }),
      ),
    ).toBeNull();
  });

  it("announces a delete that can be undone, once per row", () => {
    const item = summary({ id: "d1", title: "Backend Engineer" });
    const pending = { userId: "u1", item, index: 0 };
    const prev = state({});
    const next = state({ pendingDelete: pending });
    expect(announcementFor(prev, next)).toBe(undoLine("Backend Engineer"));
    expect(announcementFor(next, { ...next })).toBeNull();
  });
});

describe("focusHeading", () => {
  const root = (html: string) => {
    const d = document.createElement("div");
    d.innerHTML = html;
    document.body.append(d);
    return d;
  };

  it("prefers the h1, else the first h2, and makes it focusable by script only", () => {
    const r = root('<h2 id="b">B</h2><h1 id="a">A</h1>');
    expect(headingOf(r)?.id).toBe("a");
    expect(focusHeading(r, () => true)).toBe(true);
    const h1 = r.querySelector("h1")!;
    expect(document.activeElement).toBe(h1);
    expect(h1.getAttribute("tabindex")).toBe("-1");
    r.remove();
  });

  it("leaves focus alone when the panel does not have it (the user is on the job page)", () => {
    const r = root("<h1>A</h1>");
    expect(focusHeading(r, () => false)).toBe(false);
    expect(document.activeElement).toBe(document.body);
    r.remove();
  });

  it("gives focus back to the opener, and does nothing when it is gone", async () => {
    vi.useFakeTimers();
    const r = root("<button id=o>open</button>");
    const o = r.querySelector<HTMLElement>("#o")!;
    const back = createFocusReturn();
    o.focus();
    back.remember();
    (document.activeElement as HTMLElement).blur();
    back.restore();
    vi.runAllTimers();
    expect(document.activeElement).toBe(o);
    back.remember(); // nothing focused now? the opener still is
    o.remove();
    back.restore();
    vi.runAllTimers();
    expect(document.activeElement).toBe(document.body);
    vi.useRealTimers();
    r.remove();
  });
});

describe("panel focus and live region", () => {
  it("does not move focus on open, nor on a screen change before the user has done anything", async () => {
    open("job");
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const t = setup();
    render(<App app={t.app} />);
    await screen.findByRole("button", { name: "Decode this job" });
    act(() => t.app.go("tracker"));
    await screen.findByRole("heading", { level: 1, name: /Tracker/ });
    expect(document.activeElement).toBe(document.body);
  });

  it("moves focus to the new screen's h1 after the user acts in the panel", async () => {
    open("job");
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const t = setup();
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    const h1 = await screen.findByRole("heading", { level: 1, name: "Settings" });
    await waitFor(() => expect(document.activeElement).toBe(h1));
    expect(h1).toHaveAttribute("tabindex", "-1");
  });

  it("does not take focus from the page when this document is not focused", async () => {
    open("job");
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    const t = setup();
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    expect(document.activeElement).not.toHaveAttribute("tabindex", "-1");
  });

  it("the one announcer speaks when a delete can be undone", async () => {
    open("tracker");
    const t = setup();
    const { container } = render(<App app={t.app} />);
    await screen.findByRole("heading", { level: 1, name: /Tracker/ });
    const region = container.querySelector('[data-testid="announcer"]')!;
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("");
    act(() => {
      t.app.store.setState({
        pendingDelete: { userId: "u1", item: summary({ title: "Staff Engineer" }), index: 0 },
      });
    });
    expect(region).toHaveTextContent("Deleted Staff Engineer. Undo is available.");
    expect(container.querySelectorAll("[aria-live]")).toHaveLength(1);
  });
});
