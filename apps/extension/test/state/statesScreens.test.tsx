// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../src/sidepanel/App";
import { setup } from "./helpers";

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
const open = (name: string) => history.replaceState(null, "", `/?state=${name}`);

describe("offline on screen 4", () => {
  it("disables Decode with the offline line, and enables it again when back online", async () => {
    open("job-offline");
    const t = setup();
    render(<App app={t.app} />);
    const decode = await screen.findByRole("button", { name: "Decode this job" });
    expect(decode).toBeDisabled();
    expect(screen.getByText("You’re offline. Decodes need a connection.")).toBeVisible();
    expect(decode).toHaveAccessibleDescription("You’re offline. Decodes need a connection.");
    t.app.setOffline(false);
    await waitFor(() => expect(decode).toBeEnabled());
    expect(screen.queryByText(/You.re offline/)).toBeNull();
  });

  it("an already-decoded job offers View decode, but Re-decode waits for a connection", async () => {
    open("job-offline-decoded");
    render(<App app={setup().app} />);
    expect(await screen.findByRole("button", { name: "View decode" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Re-decode" })).toBeDisabled();
  });
});

describe("session expired on screen 1", () => {
  it("shows the one-line notice above the value lines", async () => {
    open("welcome-session-expired");
    render(<App app={setup().app} />);
    expect(await screen.findByText("Your session ended. Sign in again.")).toBeVisible();
    expect(screen.getByRole("button", { name: /Continue with Google/ })).toBeEnabled();
  });
});

describe("delete undo toast", () => {
  it("has no live region of its own (the panel's one announcer speaks); Undo is a real 44px button that brings the row back", async () => {
    open("tracker-undo");
    const t = setup();
    const { container } = render(<App app={t.app} />);
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(undo.tagName).toBe("BUTTON");
    expect(undo.className).toContain("min-h-touch");
    expect(undo.closest("[aria-live]")).toBeNull();
    expect(container.querySelectorAll("[aria-live]")).toHaveLength(1);
    expect(container.querySelector('[data-testid="announcer"]')).toHaveAttribute(
      "aria-live",
      "polite",
    );
    expect(undo.parentElement).toHaveTextContent("Deleted Staff Engineer – AI Engineering");
    await userEvent.click(undo);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(screen.getByText("Staff Engineer – AI Engineering")).toBeVisible();
    expect(t.calls.some((c) => c.type === "decodes:delete")).toBe(false);
  });

  it("deleting a row shows the toast and keeps the live region mounted when it goes", async () => {
    open("tracker");
    const t = setup();
    const { container } = render(<App app={t.app} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "More actions for Senior C#/.NET Engineer" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Delete Senior C#/.NET Engineer" }),
    );
    expect(await screen.findByRole("button", { name: "Undo" })).toBeVisible();
    t.app.undoDelete();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Undo" })).toBeNull());
    expect(container.querySelector('[aria-live="polite"]')).not.toBeNull();
  });
});

describe("results header", () => {
  it("Cancel while decoding is an icon button with its own name, same slot width as Back", async () => {
    open("decoding");
    render(<App app={setup().app} />);
    const cancel = await screen.findByRole("button", { name: "Cancel decode" });
    expect(cancel.className).toContain("min-w-touch");
    expect(cancel.className).toContain("min-h-touch");
    expect(cancel.textContent).toBe("");
  });
});
