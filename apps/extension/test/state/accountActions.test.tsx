// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../src/sidepanel/App";
import { PENDING_DECODE_KEY } from "../../src/lib/messages";
import { RESUME_KEY } from "../../src/resume";
import { SNOOZE_KEY } from "../../src/state/followups";
import { RESUME_SKIPPED_KEY } from "../../src/state/store";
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
afterEach(() => history.replaceState(null, "", "/"));

const PASS_ME = {
  ...ME,
  user: { ...ME.user, plan: "pass" as const, passExpiresAt: "2027-01-17T00:00:00Z" },
};
const fail = (code: string) => () => {
  throw Object.assign(new Error("x"), { code });
};

describe("store: deleteAccount", () => {
  it("clears local account state and returns to screen 1", async () => {
    const t = setup({ "account:delete": () => null });
    await t.app.init();
    await t.local.set(RESUME_KEY, { text: "x" });
    await t.local.set(RESUME_SKIPPED_KEY, true);
    await t.local.set(SNOOZE_KEY, { d1: 123 });
    await t.session.set(PENDING_DECODE_KEY, { tabId: 1, job: null });
    t.app.store.setState({ me: ME, screen: "settings", resume: { text: "x" } as never });
    await t.app.deleteAccount();
    expect(t.calls.some((c) => c.type === "account:delete")).toBe(true);
    expect(t.state()).toMatchObject({
      screen: "welcome",
      me: null,
      resume: null,
      auth: { signedIn: false },
      account: { deleting: false, deleteError: null },
    });
    expect(await t.local.get(RESUME_KEY)).toBeUndefined();
    expect(await t.local.get(RESUME_SKIPPED_KEY)).toBeUndefined();
    expect(await t.local.get(SNOOZE_KEY)).toBeUndefined();
    expect(await t.session.get(PENDING_DECODE_KEY)).toBeUndefined();
  });

  it("on failure shows an error line and keeps everything", async () => {
    const t = setup({ "account:delete": fail("network") });
    await t.app.init();
    await t.local.set(RESUME_KEY, { text: "x" });
    t.app.store.setState({ screen: "settings" });
    await t.app.deleteAccount();
    expect(t.state().screen).toBe("settings");
    expect(t.state().me).not.toBeNull();
    expect(t.state().account.deleting).toBe(false);
    expect(t.state().account.deleteError).toMatch(/Nothing was removed/);
    expect(await t.local.get(RESUME_KEY)).toEqual({ text: "x" });
  });
});

describe("store: exportCsv", () => {
  it("saves the CSV as a file", async () => {
    const t = setup({ "decodes:export": () => ({ csv: "a,b\r\n" }) });
    await t.app.init();
    await t.app.exportCsv();
    expect(t.saved).toEqual([
      { name: "tlda-applications.csv", text: "a,b\r\n", type: "text/csv;charset=utf-8" },
    ]);
    expect(t.state().account).toMatchObject({ exporting: false, exportError: null });
  });

  it("plan_required opens the Pass screen; other errors show a line", async () => {
    const t = setup({ "decodes:export": fail("plan_required") });
    await t.app.init();
    await t.app.exportCsv();
    expect(t.state()).toMatchObject({ screen: "pass", gate: { from: "export" } });
    expect(t.saved).toEqual([]);
    const u = setup({ "decodes:export": fail("network") });
    await u.app.init();
    await u.app.exportCsv();
    expect(u.state().account.exportError).toBe("Couldn't export. Try again.");
  });
});

describe("screens", () => {
  it("settings: delete needs a second step that states the consequences", async () => {
    open("settings");
    const t = setup({ "account:delete": () => null });
    render(<App app={t.app} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete account and all data" }),
    );
    expect(screen.getByText(/can.t be undone/)).toBeInTheDocument();
    expect(t.calls.some((c) => c.type === "account:delete")).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Delete account and all data" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete account and all data" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete everything" }));
    await waitFor(() => expect(t.state().screen).toBe("welcome"));
  });

  it("settings: focus moves to Cancel on open and back to the trigger on cancel", async () => {
    open("settings");
    render(<App app={setup().app} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete account and all data" }),
    );
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Delete account and all data" })).toHaveFocus();
  });

  it("settings: a failed delete shows an alert", async () => {
    open("settings");
    const t = setup({ "account:delete": fail("network") });
    render(<App app={t.app} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete account and all data" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete everything" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Couldn.t delete/);
  });

  it("settings: Clear history confirms inline with the count, then clears and says so", async () => {
    open("settings");
    const clear = vi.fn(() => null);
    const t = setup({
      "decodes:list": () => ({
        items: [summary({ id: "a" }), summary({ id: "b" })],
        nextCursor: null,
      }),
      "decodes:clear": clear,
    });
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "Clear history" }));
    expect(
      await screen.findByText(
        "Delete all 2 decodes and their tracker history? This can't be undone.",
      ),
    ).toBeInTheDocument();
    expect(clear).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Delete all" }));
    expect(await screen.findByText("History cleared.")).toBeInTheDocument();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(t.state().recent).toEqual([]);
    expect(screen.queryByText(/isn.t available yet/)).toBeNull();
  });

  it("settings: Cancel on Clear history sends nothing and returns focus", async () => {
    open("settings");
    const t = setup({ "decodes:clear": () => null });
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "Clear history" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(t.calls.some((c) => c.type === "decodes:clear")).toBe(false);
    expect(screen.getByRole("button", { name: "Clear history" })).toHaveFocus();
  });

  it("settings: a failed clear shows an inline alert and keeps the confirm open", async () => {
    open("settings");
    const t = setup({ "decodes:clear": fail("network") });
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "Clear history" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete all" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Couldn.t clear/);
    expect(screen.queryByText("History cleared.")).toBeNull();
    expect(screen.getByRole("button", { name: "Delete all" })).toBeInTheDocument();
  });

  it("tracker: Pass sees a working Export button", async () => {
    open("tracker");
    const t = setup({ "decodes:export": () => ({ csv: "x\r\n" }) });
    render(<App app={t.app} />);
    await screen.findByRole("button", { name: "Export, a Pass feature" });
    t.app.store.setState({ me: PASS_ME });
    await userEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(t.saved).toHaveLength(1));
  });
});
