// @vitest-environment jsdom
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { placeMenu, StatusMenu } from "../../src/ui/StatusMenu";

const VP = { width: 400, height: 700 };
const MENU = { width: 160, height: 300 };

describe("placeMenu", () => {
  it("opens below the trigger when it fits", () => {
    const p = placeMenu({ top: 100, bottom: 140, left: 20, width: 90 }, MENU, VP);
    expect(p).toEqual({ top: 144, left: 20, minWidth: 90 });
  });
  it("flips above near the bottom edge", () => {
    const p = placeMenu({ top: 600, bottom: 640, left: 20, width: 90 }, MENU, VP);
    expect(p.top).toBe(600 - 4 - 300);
  });
  it("is clamped inside the viewport when neither side fits", () => {
    const p = placeMenu(
      { top: 150, bottom: 190, left: 20, width: 90 },
      { ...MENU, height: 680 },
      VP,
    );
    expect(p.top).toBeGreaterThanOrEqual(4);
    expect(p.top + 680).toBeLessThanOrEqual(700 - 4);
  });
  it("keeps the right edge inside the viewport", () => {
    const p = placeMenu({ top: 100, bottom: 140, left: 380, width: 90 }, MENU, VP);
    expect(p.left + MENU.width).toBeLessThanOrEqual(396);
  });
});

describe("StatusMenu outside its card", () => {
  function setup() {
    const onChange = vi.fn();
    render(
      <div style={{ overflow: "hidden", height: 40 }} data-testid="clip">
        <StatusMenu status="saved" onChange={onChange} />
      </div>,
    );
    return { onChange, trigger: () => screen.getByRole("button", { name: /Change status/ }) };
  }

  it("renders the menu in the body, not inside the clipping ancestor", async () => {
    const t = setup();
    await userEvent.click(t.trigger());
    const menu = screen.getByRole("menu");
    expect(menu.parentElement).toBe(document.body);
    expect(screen.getByTestId("clip").contains(menu)).toBe(false);
    expect(menu.style.position).toBe("fixed");
  });

  it("closes on Escape and returns focus to the trigger", async () => {
    const t = setup();
    await userEvent.click(t.trigger());
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(t.trigger()).toHaveFocus();
  });

  it("closes on outside click, scroll and resize", async () => {
    const t = setup();
    for (const close of [
      () => userEvent.click(document.body),
      () => fireEvent.scroll(window),
      () => fireEvent(window, new Event("resize")),
    ]) {
      await userEvent.click(t.trigger());
      expect(screen.getByRole("menu")).toBeInTheDocument();
      await close();
      expect(screen.queryByRole("menu")).toBeNull();
    }
  });

  it("choosing an item reports it and closes", async () => {
    const t = setup();
    await userEvent.click(t.trigger());
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Applied" }));
    expect(t.onChange).toHaveBeenCalledWith("applied");
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
