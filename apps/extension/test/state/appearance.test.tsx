// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../src/sidepanel/App";
import { THEME_KEY } from "../../src/lib/theme";
import { setup } from "./helpers";

const stored: Record<string, unknown> = {};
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
  storage: {
    onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    local: {
      get: vi.fn(async (k: string) => (k in stored ? { [k]: stored[k] } : {})),
      set: vi.fn(async (o: Record<string, unknown>) => void Object.assign(stored, o)),
      remove: vi.fn(async (k: string) => void delete stored[k]),
    },
  },
});

beforeEach(() => {
  for (const k of Object.keys(stored)) delete stored[k];
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  history.replaceState(null, "", "/?state=settings");
});
afterEach(() => history.replaceState(null, "", "/"));

describe("Settings > Appearance", () => {
  it("System / Light / Dark as real buttons with aria-pressed; System is the default", async () => {
    render(<App app={setup().app} />);
    const group = await screen.findByRole("group", { name: "Theme" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["System", "Light", "Dark"]);
    expect(buttons.every((b) => b.tagName === "BUTTON")).toBe(true);
    expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    expect(buttons.every((b) => b.className.includes("min-h-touch"))).toBe(true);
  });

  it("choosing Dark pins data-theme, saves to storage.local and mirrors it for first paint", async () => {
    render(<App app={setup().app} />);
    await userEvent.click(await screen.findByRole("button", { name: "Dark" }));
    expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "System" })).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    await waitFor(() => expect(stored[THEME_KEY]).toBe("dark"));
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");

    await userEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");

    await userEvent.click(screen.getByRole("button", { name: "System" }));
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
    expect(stored[THEME_KEY]).toBe("system");
  });

  it("shows the saved choice when the panel opens", async () => {
    stored[THEME_KEY] = "dark";
    render(<App app={setup().app} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true"),
    );
  });
});

describe("results: rows with nothing to open", () => {
  it.each(["results-none-to-watch", "results-no-flags"])(
    "%s: the Flags row is plain: no button, no chevron",
    async (state) => {
      history.replaceState(null, "", `/?state=${state}`);
      const { container } = render(<App app={setup().app} />);
      const label = await screen.findByText("Flags");
      const row = label.parentElement!;
      expect(row.tagName).not.toBe("BUTTON");
      expect(row.querySelector("button")).toBeNull();
      expect(row.querySelector(".tl-chevron")).toBeNull();
      expect(screen.queryByRole("button", { name: /^Flags/ })).toBeNull();
      // The other rows still open.
      expect(container.querySelector("button[aria-expanded]")).not.toBeNull();
    },
  );
});
