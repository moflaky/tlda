// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../src/sidepanel/App";
import { setup, summary } from "./helpers";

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

/** The dev "tracker" state: the mockup's eight rows (see devStates.ts), one follow-up due. */
const ITEMS = [
  { title: "Software Engineer 2 (Full Stack)", company: "Datadog" }, // follow-up due, score 72
  { title: "Senior C#/.NET Engineer", company: "Rokt" }, // medium ghost, 78
  { title: "Software Engineer – Agentic AI", company: "Glocomms" }, // saved, 81
  { title: "Staff Engineer – AI Engineering", company: "GE Vernova" }, // interviewing, 54
  { title: "Software Development Engineer II", company: "Amazon" }, // no score, high ghost
  { title: "Backend Engineer, Payments", company: "Stripe" }, // offer, 66
];

/** The dev state with a scripted worker for whatever the screen asks for next. */
async function tracker(extra: Parameters<typeof setup>[0] = {}) {
  open("tracker");
  const t = setup({ "decodes:list": () => ({ items: [], nextCursor: null }), ...extra });
  render(<App app={t.app} />);
  await screen.findByRole("group", { name: "Filter by stage" });
  return t;
}

const row = (title: string) => screen.getByTitle(title).closest("li")!;

describe("tracker rows", () => {
  it("every row has the same three single-line parts, and nothing can wrap", async () => {
    await tracker();
    for (const item of ITEMS) {
      const li = row(item.title);
      const title = within(li).getByTitle(item.title);
      expect(title.className).toContain("truncate");
      // Line 2: the company (or a placeholder), truncated, full text in title.
      const company = item.company ?? "Unknown company";
      expect(within(li).getByTitle(new RegExp(`^${company}`)).className).toContain("truncate");
      // Line 3 is a fixed-height, no-wrap flex row.
      const meta = within(li)
        .getByRole("button", { name: /^Status:/ })
        .closest("div.flex.h-5")!;
      expect(meta.className).toContain("whitespace-nowrap");
      expect(meta.className).toContain("h-5");
    }
  });

  it("shows at most one signal: the nudge beats ghost risk; ghost wording is in the label", async () => {
    await tracker();
    // The first row is due for follow-up: the nudge only.
    expect(
      within(row("Software Engineer 2 (Full Stack)")).getByText("Heard back?"),
    ).toBeInTheDocument();
    // Medium and high: abbreviated text, full wording for assistive tech and the tooltip.
    const med = within(row("Senior C#/.NET Engineer")).getByRole("img", {
      name: "Medium ghost risk",
    });
    expect(med).toHaveTextContent("Ghost: med");
    expect(med).toHaveAttribute("title", "Medium ghost risk");
    const high = within(row("Software Development Engineer II")).getByRole("img", {
      name: "High ghost risk",
    });
    expect(high).toHaveTextContent("Ghost: high");
    expect(within(row("Backend Engineer, Payments")).queryByText(/Ghost|Heard back/)).toBeNull();
    for (const item of ITEMS) {
      const li = row(item.title);
      const signals = [...li.querySelectorAll("span")].filter(
        (s) =>
          /^(Heard back\?|Ghost: (high|med))$/.test(s.textContent ?? "") && s.children.length === 0,
      );
      expect(signals.length).toBeLessThanOrEqual(1);
    }
  });

  it("score tile: blue from 60, grey below, dashed dash without a score", async () => {
    await tracker();
    const tile = (title: string) => within(row(title)).getByRole("img", { name: /score/i });
    expect(tile("Software Engineer 2 (Full Stack)").className).toContain("bg-match-soft"); // 72
    expect(tile("Backend Engineer, Payments").className).toContain("bg-match-soft"); // 66
    expect(tile("Staff Engineer – AI Engineering").className).toContain("bg-skeleton"); // 54
    const none = tile("Software Development Engineer II");
    expect(none).toHaveAccessibleName("No fit score");
    expect(none.className).toContain("border-dashed");
    expect(none).toHaveTextContent("—");
  });

  it("the status is a dot and a word that opens the status menu; choosing sets it", async () => {
    const t = await tracker({ "status:set": () => summary({ id: "tr2", status: "interviewing" }) });
    const trigger = within(row("Senior C#/.NET Engineer")).getByRole("button", {
      name: /^Status: Applied/,
    });
    expect(trigger).toHaveTextContent("Applied");
    await userEvent.click(trigger);
    const menu = await screen.findByRole("menu", { name: "Application status" });
    await userEvent.click(within(menu).getByRole("menuitemradio", { name: "Interviewing" }));
    await waitFor(() =>
      expect(t.calls.find((c) => c.type === "status:set")).toMatchObject({ decodeId: "tr2" }),
    );
  });

  it("the row menu: open the job post, view the decode, delete with undo", async () => {
    const t = await tracker({
      "decodes:get": () => ({ jobUrl: "https://boards.greenhouse.io/acme/jobs/1" }),
    });
    const more = () =>
      screen.getByRole("button", { name: "More actions for Software Development Engineer II" });
    await userEvent.click(more());
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual([
      "Open job post ↗",
      "View decode",
      "Delete",
    ]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Open job post ↗" }));
    await waitFor(() => expect(t.opened).toEqual(["https://boards.greenhouse.io/acme/jobs/1"]));

    await userEvent.click(more());
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete Software Development Engineer II" }),
    );
    expect(screen.queryByTitle("Software Development Engineer II")).toBeNull();
    expect(await screen.findByRole("button", { name: "Undo" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByTitle("Software Development Engineer II")).toBeInTheDocument();
    expect(t.state().tracker.counts?.all).toBe(8);
  });

  it("a menu opens from the keyboard and Escape returns focus to its trigger", async () => {
    await tracker();
    const more = screen.getByRole("button", {
      name: "More actions for Software Development Engineer II",
    });
    more.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(await screen.findByRole("menuitem", { name: "Open job post ↗" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(
      screen.getByRole("menuitem", { name: "Delete Software Development Engineer II" }),
    ).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(more).toHaveFocus();
  });
});

describe("tracker header, pipeline and filters", () => {
  it("header shows the count; free sees the lock, Pass sees Export CSV", async () => {
    const t = await tracker();
    expect(screen.getByRole("heading", { name: /Tracker\s*8/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Export, a Pass feature" }));
    expect(t.state().screen).toBe("pass");
  });

  it("the pipeline is the stage filter: counts, aria-pressed, query", async () => {
    const t = await tracker();
    const group = screen.getByRole("group", { name: "Filter by stage" });
    expect(
      within(group)
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label")),
    ).toEqual(["All: 8", "Saved: 1", "Applied: 2", "Interview: 1"]);
    expect(within(group).getByRole("button", { name: "All: 8" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(within(group).getByRole("button", { name: "Applied: 2" }));
    await waitFor(() =>
      expect(t.calls.filter((c) => c.type === "decodes:list").at(-1)).toMatchObject({
        query: { status: "applied" },
      }),
    );
    expect(within(group).getByRole("button", { name: "Applied: 2" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // The numbers cover the whole tracker, not the filtered list.
    expect(t.state().tracker.counts).toMatchObject({ all: 8, applied: 2 });
  });

  it("filters from the menu show as removable tags; removing one reloads", async () => {
    const t = await tracker();
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    const menu = screen.getByRole("menu", { name: "Filters" });
    expect(
      within(menu)
        .getAllByRole("menuitemcheckbox")
        .map((m) => m.textContent),
    ).toEqual(["Waiting", "High ghost risk", "70+ fit"]);
    await userEvent.click(within(menu).getByRole("menuitemcheckbox", { name: "High ghost risk" }));
    await userEvent.click(within(menu).getByRole("menuitemcheckbox", { name: "70+ fit" }));
    expect(screen.getByRole("menu", { name: "Filters" })).toBeInTheDocument(); // stays open to toggle more
    await waitFor(() =>
      expect(t.calls.filter((c) => c.type === "decodes:list").at(-1)).toMatchObject({
        query: { ghost: "high", minScore: 70 },
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove filter 70+ fit" }));
    await waitFor(() => expect(t.state().tracker.extras).toEqual(["ghost"]));
    expect(screen.queryByRole("button", { name: "Remove filter 70+ fit" })).toBeNull();
  });

  it("groups: 'Needs an update' with a count badge first, then by date", async () => {
    await tracker();
    const heads = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(heads[0]).toBe("Needs an update1");
    expect(heads.slice(1).length).toBeGreaterThan(0);
    expect(
      within(screen.getByRole("region", { name: "Needs an update" })).getByTitle(
        "Software Engineer 2 (Full Stack)",
      ),
    ).toBeInTheDocument();
  });
});

describe("tracker empty states", () => {
  it("empty tracker: the invitation, no pipeline", async () => {
    open("tracker-empty");
    const t = setup();
    render(<App app={t.app} />);
    expect(await screen.findByText("Your job hunt, in one list")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open a job post" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Filter by stage" })).toBeNull();
  });

  it("no results: says what matched nothing, keeps the pipeline, Clear filters resets", async () => {
    open("tracker-search");
    const t = setup();
    render(<App app={t.app} />);
    expect(await screen.findByText("Nothing matches “zzz”.")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Filter by stage" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() =>
      expect(t.state().tracker).toMatchObject({ stage: "all", extras: [], q: "" }),
    );
  });
});

describe("tracker row details", () => {
  it("line 2 is 'Company · Location' when the summary has a location, the company alone otherwise", async () => {
    await tracker();
    expect(
      within(row("Software Engineer 2 (Full Stack)")).getByTitle("Datadog · New York, NY"),
    ).toBeInTheDocument();
    expect(within(row("Senior C#/.NET Engineer")).getByTitle("Rokt")).toBeInTheDocument();
  });

  it("tapping the 'Heard back?' nudge opens that row's status menu", async () => {
    await tracker();
    await userEvent.click(
      within(row("Software Engineer 2 (Full Stack)")).getByRole("button", { name: "Heard back?" }),
    );
    expect(await screen.findByRole("menu", { name: "Application status" })).toBeInTheDocument();
  });

  it("the tracker no longer stacks follow-up cards (they live on the job screen)", async () => {
    await tracker();
    expect(screen.queryByText(/Heard back from/)).toBeNull();
  });

  it("the search placeholder is short enough for 320px", async () => {
    await tracker();
    expect(screen.getByPlaceholderText("Search jobs")).toBeInTheDocument();
  });
});
