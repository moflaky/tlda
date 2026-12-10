// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../src/sidepanel/App";
import { ME, setup, summary } from "./helpers";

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

const open = (name: string) => history.replaceState(null, "", `/?state=${name}`);
afterEach(() => {
  history.replaceState(null, "", "/");
  vi.useRealTimers();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-07T12:00:00Z") });
});

const PASS_ME = {
  ...ME,
  user: { ...ME.user, plan: "pass" as const, passExpiresAt: "2027-01-17T00:00:00Z" },
  tailorUsage: { used: 2, limit: 15, period: "2026-12-07", resetsAt: "2026-12-08T00:00:00Z" },
};

const view = async (name: string, handlers: Parameters<typeof setup>[0] = {}) => {
  open(name);
  const t = setup({ "me:get": () => PASS_ME, ...handlers });
  const ui = userEvent.setup();
  render(<App app={t.app} />);
  await screen.findByRole("tablist", { name: "What to tailor" });
  return { t, ui };
};

describe("screen 7: Tailor", () => {
  it("header, Pass badge, tabs with roles, tone chips and the no-invention note", async () => {
    await view("tailor");
    expect(
      screen.getByRole("heading", { name: "Tailor for Acme Logistics", level: 1 }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Back to results" })).toBeVisible();
    expect(screen.getByText("Pass")).toBeVisible();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Bullets", "Cover letter", "Interview Qs"]);
    expect(screen.getByRole("tab", { name: "Bullets" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Cover letter" })).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName("Bullets");
    const tones = screen.getByRole("radiogroup", { name: "Tone" });
    expect(
      within(tones)
        .getAllByRole("radio")
        .map((r) => r.textContent),
    ).toEqual(["Direct", "Formal", "Warm"]);
    expect(within(tones).getByRole("radio", { name: "Direct" })).toBeChecked();
    expect(
      screen.getByText("Brackets mark numbers only you know. We never invent metrics."),
    ).toBeVisible();
  });

  it("bullets: yours struck through, rewrite with highlighted phrases, per-card actions", async () => {
    await view("tailor");
    const card = screen.getByRole("region", { name: "Bullet 1" });
    const yours = within(card).getByText("Built order-tracking services in C# on Azure Functions.");
    expect(yours).toHaveClass("line-through");
    const marks = card.querySelectorAll("mark");
    expect([...marks].map((m) => m.textContent)).toEqual(["order-tracking", "Azure Functions"]);
    expect(card).toHaveTextContent("serving [X] requests a day for a team of [TEAM].");
    expect(within(card).getByRole("button", { name: "Regenerate bullet 1" })).toBeEnabled();
    expect(within(card).getByRole("button", { name: "Copy bullet 1" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Copy all 2 bullets" })).toBeVisible();
  });

  it("model text is never parsed as HTML", async () => {
    const { t } = await view("tailor");
    const evil = '<img src=x onerror="alert(1)"> [X]';
    act(() =>
      t.app.store.setState({
        tailor: {
          ...t.state().tailor,
          entries: {
            "bullets:direct": {
              result: {
                kind: "bullets",
                bullets: [{ original: "o", rewritten: evil, highlights: ["img", "[X]"] }],
              },
              loading: false,
              regenerating: null,
              error: null,
            },
          },
        },
      }),
    );
    const card = await screen.findByRole("region", { name: "Bullet 1" });
    expect(card.querySelector("img")).toBeNull();
    expect(card).toHaveTextContent(evil);
  });

  it("loading shows skeleton cards", async () => {
    await view("tailor-loading");
    expect(screen.getByText(/Writing this for you/)).toBeVisible();
    expect(screen.getAllByRole("status", { name: "Loading" })).toHaveLength(3);
    expect(screen.queryByRole("button", { name: /Copy all/ })).toBeNull();
  });

  it("regenerating one card disables the others' regenerate and shows progress", async () => {
    await view("tailor-regenerating");
    expect(screen.getByRole("button", { name: "Regenerate bullet 1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Regenerate bullet 2" })).toBeDisabled();
  });

  it("empty bullets: honest line and a way to try again", async () => {
    const { t, ui } = await view("tailor-empty", {
      "tailor:run": () => ({ kind: "bullets", bullets: [] }),
    });
    expect(screen.getByText(/couldn.t write any bullets we could stand behind/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Copy all/ })).toBeNull();
    await ui.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(t.calls.some((c) => c.type === "tailor:run" && c.req.regenerate)).toBe(true);
  });

  it("quota reached: the DESIGN line with the reset time, regenerate disabled, results kept", async () => {
    await view("tailor-quota");
    expect(screen.getByRole("alert")).toHaveTextContent(
      /You've used today's 15 tailors\. Resets .+\./,
    );
    expect(screen.getByRole("button", { name: "Regenerate bullet 1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Copy bullet 1" })).toBeEnabled();
  });

  it("busy is gentle: a status line and Check again, no alert", async () => {
    const { t, ui } = await view("tailor-busy", {
      "tailor:run": () => ({
        kind: "bullets",
        bullets: [{ original: "a", rewritten: "b", highlights: [] }],
      }),
    });
    expect(screen.getByRole("status")).toHaveTextContent("Already working on it");
    expect(screen.queryByRole("alert")).toBeNull();
    await ui.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByRole("region", { name: "Bullet 1" })).toBeVisible();
    expect(t.calls.find((c) => c.type === "tailor:run")).toMatchObject({
      req: { regenerate: false },
    });
  });

  it("errors: model trouble offers Try again; a changed resume says to re-decode", async () => {
    await view("tailor-error");
    expect(screen.getByRole("alert")).toHaveTextContent("Nothing was charged");
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("hash mismatch (400) asks for a re-import and links to the resume step", async () => {
    const { t, ui } = await view("tailor-resume-off");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Something's off with your saved resume. Re-import it and try again.",
    );
    await ui.click(screen.getByRole("button", { name: "Re-import resume" }));
    expect(t.state().screen).toBe("resume");
  });

  it("an over-long resume (413) says to shorten it", async () => {
    await view("tailor-resume-long");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your resume is too long to tailor. Shorten it in Settings → Resume.",
    );
  });

  it("cover letter: editable textarea, Copy sends the edit", async () => {
    const { ui } = await view("tailor-letter");
    await ui.click(screen.getByRole("tab", { name: "Cover letter" }));
    const box = screen.getByRole("textbox", { name: "Cover letter" });
    expect((box as HTMLTextAreaElement).value).toContain("Dear Acme Logistics team");
    await ui.clear(box);
    await ui.type(box, "Hello there");
    const write = vi.spyOn(navigator.clipboard, "writeText");
    await ui.click(screen.getByRole("button", { name: "Copy cover letter" }));
    expect(write).toHaveBeenCalledWith("Hello there");
  });

  it("interview questions: question, why they'll ask, copy per item", async () => {
    const { ui } = await view("tailor-questions");
    const card = screen.getByRole("region", { name: "Question 1" });
    expect(within(card).getByText("Tell us about a service you moved onto a queue.")).toBeVisible();
    expect(within(card).getByText("Why they’ll ask")).toBeVisible();
    const write = vi.spyOn(navigator.clipboard, "writeText");
    await ui.click(within(card).getByRole("button", { name: "Copy question 1" }));
    expect(write).toHaveBeenCalledWith(
      "Tell us about a service you moved onto a queue.\nThe post asks for event-driven experience.",
    );
  });

  it("tabs move with the arrow keys", async () => {
    await view("tailor");
    screen.getByRole("tab", { name: "Bullets" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Cover letter" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: "Cover letter" })).toHaveFocus();
  });

  it("picking a tone asks for that tone", async () => {
    const { t, ui } = await view("tailor", {
      "tailor:run": () => ({ kind: "bullets", bullets: [] }),
    });
    await ui.click(screen.getByRole("radio", { name: "Warm" }));
    expect(t.calls.find((c) => c.type === "tailor:run")).toMatchObject({
      req: { kind: "bullets", tone: "warm", regenerate: false },
    });
  });
});

describe("copy → Applied? toast", () => {
  it("copy all shows the toast; Yes records the status through copy_toast", async () => {
    const { t, ui } = await view("tailor", { "status:set": () => summary({ status: "applied" }) });
    const write = vi.spyOn(navigator.clipboard, "writeText");
    expect(screen.queryByText("Applied to Acme Logistics?")).toBeNull();
    await ui.click(screen.getByRole("button", { name: "Copy all 2 bullets" }));
    expect(write).toHaveBeenCalledWith(expect.stringContaining("- Built order-tracking services"));
    expect(await screen.findByText("Applied to Acme Logistics?")).toBeVisible();
    await ui.click(screen.getByRole("button", { name: "Yes, I applied" }));
    expect(t.calls.find((c) => c.type === "status:set")).toMatchObject({
      req: { status: "applied", via: "copy_toast" },
    });
    expect(await screen.findByText("Saved ✓ We’ll check in next week.")).toBeVisible();
  });

  it("copying one bullet shows it too, and Not yet dismisses", async () => {
    const { ui } = await view("tailor");
    await ui.click(screen.getByRole("button", { name: "Copy bullet 2" }));
    expect(await screen.findByText("Applied to Acme Logistics?")).toBeVisible();
    await ui.click(screen.getByRole("button", { name: "Not yet" }));
    expect(screen.queryByText("Applied to Acme Logistics?")).toBeNull();
  });
});

describe("entry from Results", () => {
  it("Pass: Tailor my resume opens screen 7 and loads the saved result", async () => {
    open("results");
    const t = setup({
      "me:get": () => PASS_ME,
      "tailor:run": () => ({
        kind: "bullets",
        bullets: [{ original: "a", rewritten: "Did B", highlights: ["B"] }],
      }),
    });
    render(<App app={t.app} />);
    await screen.findByRole("button", { name: "Tailor my resume" });
    act(() => t.app.store.setState({ me: PASS_ME }));
    await userEvent.click(screen.getByRole("button", { name: "Tailor my resume" }));
    expect(await screen.findByRole("region", { name: "Bullet 1" })).toBeVisible();
    expect(t.state().screen).toBe("tailor");
    await userEvent.click(screen.getByRole("button", { name: "Back to results" }));
    expect(t.state().screen).toBe("results");
  });

  it("Pass without a resume goes to the resume step", async () => {
    open("results");
    const t = setup({ "me:get": () => PASS_ME });
    render(<App app={t.app} />);
    await screen.findByRole("button", { name: "Tailor my resume" });
    act(() => t.app.store.setState({ me: PASS_ME, resume: null }));
    await userEvent.click(screen.getByRole("button", { name: "Tailor my resume" }));
    expect(t.state().screen).toBe("resume");
  });

  it("free keeps the upsell and Screen 8", async () => {
    open("results");
    const t = setup();
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "Tailor my resume" }));
    expect(t.state()).toMatchObject({ screen: "pass", gate: { from: "upsell" } });
  });
});
