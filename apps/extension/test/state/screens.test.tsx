// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DecodeResultSchema } from "@tlda/shared";
import demoJson from "../../../api/src/demo/demoDecode.json";
import { App } from "../../src/sidepanel/App";
import { DEV_STATE_NAMES } from "../../src/sidepanel/devStates";
import { followUp, setup, summary, JOB } from "./helpers";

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
afterEach(() => history.replaceState(null, "", "/"));

// The real file GET /v1/demo serves, so the panel is proven against the actual example.
const exampleResult = () => DecodeResultSchema.parse(demoJson);

const open = (name?: string) => history.replaceState(null, "", name ? `/?state=${name}` : "/");

describe("?state= dev switch", () => {
  it.each(DEV_STATE_NAMES)("renders %s", async (name) => {
    open(name);
    const t = setup();
    render(<App app={t.app} />);
    await waitFor(() => expect(document.body.textContent!.length).toBeGreaterThan(20));
    expect(t.calls.some((c) => c.type === "auth:status")).toBe(false); // no network start-up
  });
});

describe("screens", () => {
  it("screen 4: banner is dismissible, Decode starts a decode, usage meter shows", async () => {
    open("job-banner");
    const t = setup();
    render(<App app={t.app} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This doesn't look like a job post.",
    );
    expect(screen.getByRole("progressbar", { name: "Decodes used today" })).toHaveAttribute(
      "aria-valuenow",
      "1",
    );
    await userEvent.click(screen.getByRole("button", { name: "Dismiss message" }));
    expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Decode this job" }));
    expect(t.started).toHaveBeenCalledOnce();
    expect(await screen.findByText("Reading the fine print…")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("button", { name: "Decode this job" })).toBeInTheDocument();
  });

  it("screen 4: no job page lists recent decodes; already decoded offers View decode", async () => {
    open("job-none");
    let t = setup();
    const view = render(<App app={t.app} />);
    expect(await screen.findByText("No job on this page")).toBeInTheDocument();
    view.unmount();
    open("job-decoded");
    t = setup();
    render(<App app={t.app} />);
    expect(await screen.findByRole("button", { name: "View decode" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Re-decode" })).toBeInTheDocument();
  });

  it("screen 6: no-resume state has no ring and offers Add resume", async () => {
    open("results-no-resume");
    render(<App app={setup().app} />);
    expect(await screen.findByText("Add your resume to get a fit score")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /Fit score \d/ })).toBeNull();
  });

  it("screen 6: 'I applied' posts the status", async () => {
    open("results");
    const t = setup({ "status:set": () => summary({ status: "applied" }) });
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "I applied" }));
    await waitFor(() =>
      expect(t.calls.find((c) => c.type === "status:set")).toMatchObject({
        decodeId: "d1",
        req: { status: "applied", via: "manual" },
      }),
    );
  });

  it("screen 6 example: no status actions", async () => {
    open("results-example");
    render(<App app={setup().app} />);
    expect(await screen.findByText(/Example decode/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I applied" })).toBeNull();
  });

  it("screen 13: answering a follow-up card posts the mapped status", async () => {
    open("job-followups");
    const t = setup({ "status:set": () => summary({ status: "interviewing" }) });
    t.app.store.setState({ followUps: [followUp({ decodeId: "d1", company: "Northwind" })] });
    render(<App app={t.app} />);
    const card = await screen.findByLabelText("Follow up with Northwind");
    await userEvent.click(within(card).getByRole("button", { name: "Interview" }));
    await waitFor(() =>
      expect(t.calls.find((c) => c.type === "status:set")).toMatchObject({
        req: { status: "interviewing", via: "followup_card" },
      }),
    );
    expect(await screen.findByText("Thanks, that helps the next person")).toBeInTheDocument();
  });

  it("screen 9: filter chips query the API; the ghost dot has a label", async () => {
    open("tracker");
    const t = setup({
      "decodes:list": () => ({
        items: [summary({ id: "x", ghostLevel: "high" })],
        nextCursor: null,
      }),
    });
    t.app.store.setState({ followUps: [] });
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "70+ fit" }));
    await waitFor(() =>
      expect(t.calls.filter((c) => c.type === "decodes:list").at(-1)).toMatchObject({
        query: { minScore: 70 },
      }),
    );
    expect(await screen.findByRole("img", { name: "High ghost risk" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "70+ fit" })).toHaveAttribute("aria-pressed", "true");
  });

  it("screens 8 and 11 show the code and the reset time", async () => {
    open("pass-quota");
    const view = render(<App app={setup().app} />);
    expect(await screen.findByText(/code: quota_exceeded/)).toBeInTheDocument();
    view.unmount();
    open("paused");
    render(<App app={setup().app} />);
    expect(await screen.findByText("Free decodes are busy today")).toBeInTheDocument();
    expect(screen.getByText(/resetsAt: 2026-12-08/)).toBeInTheDocument();
  });

  it("screen 13 settings: toggles write tlda.settings", async () => {
    open("settings");
    const t = setup();
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("switch", { name: /Show Decode pill/ }));
    await waitFor(() => expect(t.state().settings.showPill).toBe(false));
  });

  it("a real start-up (no ?state=) lands on screen 4 and shows the pending job", async () => {
    open();
    const t = setup();
    await t.leavePending(JOB);
    render(<App app={t.app} />);
    expect(await screen.findByText(JOB.title)).toBeInTheDocument();
  });

  it("screen 11 opens the example decode (screen 6, read-only)", async () => {
    open("paused");
    const t = setup({ "demo:get": () => exampleResult() });
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "See an example decode" }));
    expect(await screen.findByText(/Example decode/)).toBeInTheDocument();
    expect(t.state()).toMatchObject({ screen: "results", decode: { example: true } });
  });

  it("screen 1 opens the example decode signed out", async () => {
    open("welcome");
    const t = setup({ "demo:get": () => exampleResult() });
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "See an example decode" }));
    expect(await screen.findByText(/Example decode/)).toBeInTheDocument();
    expect(t.state().auth.signedIn).toBe(false);
  });
});
