// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../src/sidepanel/App";
import { ME, setup } from "./helpers";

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
  // Only Date: timers stay real so user-event and waitFor keep working.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-07T12:00:00Z") });
});

const PASS_ME = {
  ...ME,
  user: { ...ME.user, plan: "pass" as const, passExpiresAt: "2027-01-17T00:00:00Z" },
  usage: { ...ME.usage, used: 40, limit: 40 },
};

describe("screen 8: Get the Pass", () => {
  it("quota entry: headline, countdown, offer, no-subscription line, wait line", async () => {
    open("pass-quota");
    const t = setup();
    render(<App app={t.app} />);
    expect(await screen.findByText("That's today's 5 free decodes")).toBeInTheDocument();
    expect(screen.getByText(/\$19/)).toBeInTheDocument();
    expect(screen.getByText(/60 days · one-time/)).toBeInTheDocument();
    expect(screen.getByText("No subscription. Nothing renews.")).toBeInTheDocument();
    expect(screen.getByText("Secure checkout by Stripe.")).toBeInTheDocument();
    expect(screen.getByText("Or wait: free decodes reset in 12h 0m.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("tailor entry has its own headline and no countdown", async () => {
    open("pass-plan");
    render(<App app={setup().app} />);
    expect(await screen.findByText("Tailoring comes with the Pass")).toBeInTheDocument();
    expect(screen.queryByText(/free decodes reset in/)).toBeNull();
  });

  it("generic entry says Get the Pass and names the feature it came from", async () => {
    open("pass-generic");
    render(<App app={setup().app} />);
    expect(await screen.findByRole("heading", { name: "Get the Pass", level: 2 })).toBeVisible();
    expect(screen.getByText(/Export your whole tracker as a CSV/)).toBeInTheDocument();
  });

  it("Get the Pass starts checkout and shows the waiting state", async () => {
    open("pass-quota");
    let resolve!: (v: unknown) => void;
    const t = setup({
      "billing:checkout": () => ({ url: "https://checkout.stripe.com/c/pay/cs_1" }),
      "me:get": () => new Promise((r) => (resolve = r)),
    });
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "Get the Pass" }));
    expect(await screen.findByText("Waiting for payment…")).toBeInTheDocument();
    expect(t.opened).toEqual(["https://checkout.stripe.com/c/pay/cs_1"]);
    expect(screen.getByRole("button", { name: "Get the Pass" })).toBeDisabled();
    resolve?.(ME);
  });

  it("success state: you're in until the date, with a way back", async () => {
    open("pass-success");
    render(<App app={setup().app} />);
    expect(await screen.findByText(/You.re in until Jan 1[67], 2027/)).toBeInTheDocument();
    expect(screen.queryByText("No subscription. Nothing renews.")).toBeNull();
    expect(screen.getByRole("button", { name: "Back to your job" })).toBeInTheDocument();
  });

  it("fair-use variant for a Pass holder: today's 40, resets in, no offer", async () => {
    open("pass-fair-use");
    render(<App app={setup().app} />);
    expect(await screen.findByText("That's today's 40. Resets in 12h 0m.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Get the Pass" })).toBeNull();
    expect(screen.queryByText(/\$19/)).toBeNull();
  });

  it("the usage meter, upsell card and locked stats card all lead here", async () => {
    open("job");
    let t = setup();
    let view = render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "Get the Pass" }));
    expect(t.state()).toMatchObject({ screen: "pass", gate: { from: "meter" } });
    view.unmount();

    open("results");
    t = setup();
    view = render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "Tailor my resume" }));
    expect(t.state()).toMatchObject({ screen: "pass", gate: { from: "upsell" } });
    view.unmount();

    open("results-stats-locked");
    t = setup();
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: /^Company/ }));
    const pane = await screen.findByRole("region", { name: /^Company/ });
    await userEvent.click(within(pane).getByRole("button", { name: "Get the Pass" }));
    expect(t.state()).toMatchObject({ screen: "pass", gate: { from: "stats" } });
  });
});

describe("screen 11: free tier paused", () => {
  it("shows the clock state, reset time, kept decodes, links and the Pass line", async () => {
    open("paused");
    const t = setup({ "decodes:list": () => ({ items: [], nextCursor: null }) });
    render(<App app={t.app} />);
    expect(await screen.findByText("Free decodes are busy today")).toBeInTheDocument();
    expect(screen.getByText(/Back at .* your time\./)).toBeInTheDocument();
    expect(screen.getByText(/Your 4 remaining free decodes today are kept\./)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "While you wait" })).toBeInTheDocument();
    expect(screen.getByText("Pass holders aren't affected.")).toBeInTheDocument();
    expect(screen.queryByText(/code:/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Remind me/ })).toBeNull(); // hidden until built
    await userEvent.click(screen.getByRole("button", { name: "Get the Pass" }));
    expect(t.state().screen).toBe("pass");
  });
});

describe("screen 10: Settings and Account", () => {
  it("free: usage meter and Get the Pass; no Extend", async () => {
    open("settings");
    const t = setup();
    render(<App app={t.app} />);
    const account = (await screen.findByRole("heading", { name: "Account" })).closest("section")!;
    expect(within(account).getByText("dev@example.com")).toBeInTheDocument();
    expect(within(account).getByRole("progressbar", { name: "Decodes used today" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Extend 60 days/ })).toBeNull();
    await userEvent.click(within(account).getByRole("button", { name: "Get the Pass" }));
    expect(t.state()).toMatchObject({ screen: "pass", gate: { from: "meter" } });
  });

  it("Pass: days left and Extend 60 days reuses checkout", async () => {
    open("settings-pass");
    const t = setup({ "billing:checkout": () => ({ url: "https://checkout.stripe.com/c/x" }) });
    render(<App app={t.app} />);
    expect(await screen.findByText(/^41 days left/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Extend 60 days" }));
    await waitFor(() => expect(t.opened).toEqual(["https://checkout.stripe.com/c/x"]));
    expect(screen.queryByRole("button", { name: "Get the Pass" })).toBeNull();
  });

  it("sharing toggle PATCHes /me and rolls back with a message on failure", async () => {
    open("settings");
    const t = setup({
      "me:update": () => {
        throw Object.assign(new Error("x"), { code: "service_paused" });
      },
    });
    render(<App app={t.app} />);
    const sw = await screen.findByRole("switch", { name: /Share my outcomes anonymously/ });
    expect(sw).toBeChecked();
    await userEvent.click(sw);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Couldn't save/);
    expect(screen.getByRole("switch", { name: /Share my outcomes/ })).toBeChecked();
    expect(t.calls.find((c) => c.type === "me:update")).toMatchObject({ shareOutcomes: false });
  });

  it("sharing toggle success keeps the new value", async () => {
    open("settings");
    const off = { ...ME, user: { ...ME.user, shareOutcomes: false } };
    const t = setup({ "me:update": () => off });
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("switch", { name: /Share my outcomes/ }));
    await waitFor(() =>
      expect(screen.getByRole("switch", { name: /Share my outcomes/ })).not.toBeChecked(),
    );
  });

  it("behavior toggles and the shortcut link", async () => {
    open("settings");
    const t = setup();
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("switch", { name: /Auto-decode/ }));
    await waitFor(() => expect(t.state().settings.autoDecode).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: "Change shortcut" }));
    expect(t.opened).toEqual(["chrome://extensions/shortcuts"]);
  });

  it("Clear history is an enabled button; the old 'not available' note is gone", async () => {
    open("settings");
    render(<App app={setup().app} />);
    expect(await screen.findByRole("button", { name: "Clear history" })).toBeEnabled();
    expect(screen.queryByText(/isn.t available yet/)).toBeNull();
  });

  it("resume card and sign out", async () => {
    open("settings");
    const t = setup({ "auth:signout": () => null });
    render(<App app={t.app} />);
    expect(await screen.findByRole("button", { name: "Replace" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(t.state().screen).toBe("welcome"));
  });
});

describe("tracker export lock", () => {
  it("free: a locked Export leads to the Pass screen", async () => {
    open("tracker");
    const t = setup();
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: "Export, a Pass feature" }));
    expect(t.state()).toMatchObject({ screen: "pass", gate: { from: "export" } });
  });

  it("Pass: no lock button, no free-plan footer", async () => {
    open("tracker");
    const t = setup();
    render(<App app={t.app} />);
    await screen.findByRole("button", { name: "Export, a Pass feature" });
    t.app.store.setState({ me: PASS_ME });
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Export, a Pass/ })).toBeNull(),
    );
    expect(screen.queryByText(/Free plan keeps 50 jobs/)).toBeNull();
  });

  it("free shows the 50-job footer", async () => {
    open("tracker");
    render(<App app={setup().app} />);
    expect(await screen.findByText(/Free plan keeps 50 jobs/)).toBeInTheDocument();
  });
});

describe("locked company stats", () => {
  it("shows the unlock prompt; How it works explains give-to-get", async () => {
    open("results-stats-locked");
    render(<App app={setup().app} />);
    await userEvent.click(await screen.findByRole("button", { name: /^Company/ }));
    expect(await screen.findByText(/Share one outcome to unlock response rates/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "How it works" }));
    const dialog = await screen.findByRole("dialog", { name: "How response rates unlock" });
    expect(dialog).toHaveTextContent(/next 30 days/);
    expect(within(dialog).queryByRole("button", { name: "Turn on sharing" })).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("with sharing off the sheet offers to turn it on", async () => {
    open("results-stats-locked");
    const off = { ...ME, user: { ...ME.user, shareOutcomes: false } };
    const on = ME;
    const t = setup({ "me:update": () => on });
    render(<App app={t.app} />);
    await userEvent.click(await screen.findByRole("button", { name: /^Company/ }));
    await screen.findByRole("button", { name: "How it works" });
    t.app.store.setState({ me: off });
    await userEvent.click(screen.getByRole("button", { name: "How it works" }));
    await userEvent.click(await screen.findByRole("button", { name: "Turn on sharing" }));
    expect(t.calls.find((c) => c.type === "me:update")).toMatchObject({ shareOutcomes: true });
  });

  it("numbers show for an unlocked viewer and no lock prompt", async () => {
    open("results");
    render(<App app={setup().app} />);
    await userEvent.click(await screen.findByRole("button", { name: /^Company/ }));
    expect(await screen.findByRole("progressbar", { name: "Response rate" })).toBeInTheDocument();
    expect(screen.queryByText(/Share one outcome/)).toBeNull();
  });
});
