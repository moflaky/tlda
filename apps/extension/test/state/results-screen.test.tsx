// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../src/sidepanel/App";
import { emptyView, type DecodeView } from "../../src/state/decodeView";
import {
  FLAGS,
  GHOST_HIGH,
  GHOST_LOW,
  GHOST_PENDING,
  MATCH,
  REQUIREMENTS,
  SALARY_INFERRED,
  STATS_NUMBERS,
} from "../../src/ui/gallery/fixtures";
import { JOB, setup } from "./helpers";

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
const ROWS = ["Requirements", "Flags", "Salary", "Company", "Ghost reasons"];

async function renderWith(over: Partial<DecodeView>, state = "results") {
  open(state);
  const t = setup();
  render(<App app={t.app} />);
  await screen.findByRole("region", { name: "Verdict" });
  await act(async () => t.app.store.setState((s) => ({ decode: { ...s.decode!, ...over } })));
  return t;
}

const rowButton = (label: string) =>
  screen.queryByRole("button", { name: new RegExp(`^${label}`) });

describe("result: gist rows", () => {
  it("shows the strip and five rows that are real buttons, all collapsed", async () => {
    await renderWith({});
    const strip = screen.getByRole("region", { name: "Verdict" });
    expect(within(strip).getByRole("img", { name: "Fit score 74 out of 100" })).toBeVisible();
    expect(within(strip).getByText("Good fit. Worth applying.")).toBeVisible();
    expect(strip).toHaveTextContent("You meet 3 of 5 musts; Kubernetes is the gap.");
    for (const label of ROWS) {
      const b = rowButton(label)!;
      expect(b, label).toBeInTheDocument();
      expect(b.tagName).toBe("BUTTON");
      expect(b).toHaveAttribute("aria-expanded", "false");
    }
    expect(screen.queryByText("In plain English")).toBeNull();
    expect(screen.queryByText("Is this job real?")).toBeNull();
  });

  it("is a single-open accordion", async () => {
    await renderWith({});
    await userEvent.click(rowButton("Requirements")!);
    expect(rowButton("Requirements")).toHaveAttribute("aria-expanded", "true");
    const pane = screen.getByRole("region", { name: /^Requirements/ });
    expect(within(pane).getByText("Kubernetes")).toBeVisible();
    await userEvent.click(rowButton("Flags")!);
    expect(rowButton("Requirements")).toHaveAttribute("aria-expanded", "false");
    expect(rowButton("Flags")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("region", { name: /^(Requirements|Flags)/ })).toHaveLength(1);
    await userEvent.click(rowButton("Flags")!);
    expect(rowButton("Flags")).toHaveAttribute("aria-expanded", "false");
  });

  it("rows with nothing to expand are plain: no button, no chevron", async () => {
    await renderWith({ flags: [], ghost: { ...GHOST_LOW, signals: [] } });
    expect(rowButton("Flags")).toBeNull();
    expect(rowButton("Ghost reasons")).toBeNull();
    expect(screen.getByText("None found. Nice.")).toBeVisible();
    const flagsRow = screen.getByText("Flags").parentElement!;
    expect(flagsRow.querySelector("[aria-hidden='true'].border-b-2")).toBeNull();
    expect(rowButton("Requirements")).toBeInTheDocument();
  });

  it("the Company pane keeps the old stats content; the heading no longer carries the name", async () => {
    await renderWith({ company_stats: STATS_NUMBERS });
    await userEvent.click(rowButton("Company")!);
    expect(screen.getByRole("progressbar", { name: "Response rate" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: /Will .* answer/ })).toBeNull();
  });

  it("the ghost pane lists reasons and offers How we check", async () => {
    await renderWith({ ghost: GHOST_LOW });
    await userEvent.click(rowButton("Ghost reasons")!);
    const pane = screen.getByRole("region", { name: /^Ghost reasons/ });
    expect(within(pane).getAllByRole("listitem").length).toBeGreaterThan(0);
    await userEvent.click(within(pane).getByRole("button", { name: "How we check" }));
    expect(await screen.findByRole("dialog")).toBeVisible();
  });

  it("requirements pane shows the top 5, then Show all", async () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      id: `q${i}`,
      text: `Skill ${i}`,
      kind: "must" as const,
    }));
    await renderWith({ requirements: many, match: { ...MATCH, requirements: [] } });
    await userEvent.click(rowButton("Requirements")!);
    const pane = screen.getByRole("region", { name: /^Requirements/ });
    expect(within(pane).getAllByRole("listitem")).toHaveLength(5);
    await userEvent.click(within(pane).getByRole("button", { name: "Show all 9" }));
    expect(within(pane).getAllByRole("listitem")).toHaveLength(9);
  });
});

describe("result: upsell and attention", () => {
  it("shows the Pass upsell at fit >= 50", async () => {
    await renderWith({});
    expect(screen.getByRole("button", { name: "Tailor my resume" })).toBeVisible();
  });

  it("hides it below fit 50", async () => {
    await renderWith({ match: { ...MATCH, score: 31 } });
    expect(screen.queryByRole("button", { name: "Tailor my resume" })).toBeNull();
  });

  it("low fit + high ghost: ghost row leads and the verdict band is flag-soft", async () => {
    await renderWith({ match: { ...MATCH, score: 31 }, ghost: GHOST_HIGH });
    const first = within(
      screen.getByRole("region", { name: "Verdict" }).parentElement!,
    ).getAllByRole("button", { name: /^(Requirements|Flags|Salary|Company|Ghost reasons)/ })[0]!;
    expect(first).toHaveTextContent("Ghost reasons");
    const strip = screen.getByRole("region", { name: "Verdict" });
    expect(strip.querySelector(".bg-flag-soft")).not.toBeNull();
  });

  it("no resume: no fit ring, an Add resume button, and no upsell", async () => {
    await renderWith({ match: null, hasResume: false });
    expect(screen.getByText("Add your resume to get a fit score")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add resume" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Tailor my resume" })).toBeNull();
  });
});

describe("result: streaming (screen 5 merged into 6)", () => {
  async function streaming(over: Partial<DecodeView> = {}) {
    open("results");
    const t = setup();
    render(<App app={t.app} />);
    await screen.findByRole("region", { name: "Verdict" });
    await act(async () =>
      t.app.store.setState({
        screen: "decoding",
        decoding: true,
        decode: { ...emptyView(JOB, true), ...over },
      }),
    );
    return t;
  }

  it("renders the final layout at once: all five labels, skeletons, one progress line", async () => {
    await streaming();
    for (const label of ROWS) expect(screen.getAllByText(label)[0]).toBeVisible();
    expect(screen.getAllByRole("status", { name: /^Loading/ })).toHaveLength(5);
    expect(screen.getByText("Reading the post · 1 of 5")).toBeVisible();
    expect(screen.getByText("About 5–8 seconds. Keep browsing.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Cancel decode" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Requirements/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "I applied" })).toBeNull();
  });

  it("arrived sections replace their skeleton in place, but nothing opens until done", async () => {
    const t = await streaming();
    await act(async () =>
      t.app.store.setState((s) => ({
        decode: { ...s.decode!, flags: FLAGS, salary: SALARY_INFERRED, ghost: GHOST_PENDING },
      })),
    );
    expect(screen.getAllByRole("status", { name: /^Loading/ })).toHaveLength(2); // requirements, company
    expect(screen.getByText("Not listed · inferred range")).toBeVisible();
    expect(screen.getByText("Checking careers page…")).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Flags/ })).toBeNull();
    expect(screen.getByRole("region", { name: "Verdict" })).toHaveTextContent("Checking…");
  });

  it("when the decode finishes the rows become buttons and the footer offers I applied", async () => {
    const t = await streaming();
    await act(async () =>
      t.app.store.setState((s) => ({
        decoding: false,
        screen: "results",
        decode: {
          ...s.decode!,
          requirements: REQUIREMENTS,
          flags: FLAGS,
          salary: SALARY_INFERRED,
          ghost: GHOST_LOW,
          company_stats: STATS_NUMBERS,
          match: MATCH,
          done: true,
        },
      })),
    );
    expect(rowButton("Requirements")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I applied" })).toBeVisible();
    expect(screen.queryByText(/of 5$/)).toBeNull();
  });

  it("Cancel stops the decode and returns to the job screen", async () => {
    const t = await streaming();
    await userEvent.click(screen.getByRole("button", { name: "Cancel decode" }));
    expect(t.state()).toMatchObject({ screen: "job", decoding: false, decode: null });
  });
});

describe("result: header", () => {
  it("carries the full title in a title attribute", async () => {
    const long = "Backend Engineer · Northwind Distributed Systems Group Inc.";
    await renderWith({
      company: "Northwind Distributed Systems Group Inc.",
      title: "Backend Engineer",
      job: null,
    });
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveAttribute("title", long);
  });
});

describe("result: long company name", () => {
  const company = "Northwind Distributed Systems Group Inc.";

  it("shows no identity line while the header fits", async () => {
    await renderWith({ company, title: "Backend Engineer", job: null });
    expect(screen.queryByText(company)).toBeNull();
  });

  it("adds the full name on its own line when the header is truncated", async () => {
    const scroll = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(500);
    const client = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
    try {
      await renderWith({ company, title: "Backend Engineer", job: null });
      expect(await screen.findByText(company)).toBeVisible();
    } finally {
      scroll.mockRestore();
      client.mockRestore();
    }
  });
});

describe("sign-in screen", () => {
  it("has the Google button, no intro paragraph, and the shortened copy", async () => {
    open("welcome");
    const t = setup();
    render(<App app={t.app} />);
    expect(await screen.findByRole("button", { name: "Continue with Google" })).toBeVisible();
    expect(screen.queryByText(/Open any job post/)).toBeNull();
    expect(screen.getByText("Free: 5 decodes a day. No card needed.")).toBeVisible();
    expect(screen.getByText(/Red flags/).parentElement).toHaveTextContent(
      "Red flags and salary, in plain English",
    );
  });
});

describe("result: no layout shift between streaming and done", () => {
  const done = {
    requirements: REQUIREMENTS,
    flags: FLAGS,
    salary: SALARY_INFERRED,
    ghost: GHOST_LOW,
    company_stats: STATS_NUMBERS,
    match: MATCH,
    done: true,
  };

  async function streamingStructure(over: Partial<DecodeView>) {
    open("results");
    const t = setup();
    render(<App app={t.app} />);
    await screen.findByRole("region", { name: "Verdict" });
    await act(async () =>
      t.app.store.setState({
        screen: "decoding",
        decoding: true,
        decode: { ...emptyView(JOB, true), ...over },
      }),
    );
    return t;
  }

  it("rows are a fixed 44px (h-touch) in every state, borders included", async () => {
    const t = await streamingStructure({});
    const rowsOf = () =>
      Array.from(document.querySelectorAll("main .rounded-card.border-rule > *")).flatMap((el) =>
        el.matches("div[class*='h-touch']")
          ? [el]
          : Array.from(el.querySelectorAll(":scope > button")),
      );
    expect(rowsOf()).toHaveLength(5);
    for (const r of rowsOf()) expect(r.className).toContain("h-touch");
    await act(async () =>
      t.app.store.setState((s) => ({
        decoding: false,
        screen: "results",
        decode: { ...s.decode!, ...done },
      })),
    );
    expect(rowsOf()).toHaveLength(5);
    for (const r of rowsOf()) expect(r.className).toContain("h-touch");
  });

  it("the verdict band reserves three lines and the status chip slot while streaming", async () => {
    const t = await streamingStructure({});
    const strip = () => screen.getByRole("region", { name: "Verdict" });
    const spacer = () => strip().querySelector("p[aria-hidden='true'].invisible");
    expect(spacer()?.querySelectorAll("br")).toHaveLength(3); // three lines, plus two more on narrow panels (hidden above 360px)
    // The chip slot is held by an invisible Saved chip (not focusable, not announced).
    expect(strip().querySelector("[aria-hidden='true'].invisible button")).not.toBeNull();
    await act(async () =>
      t.app.store.setState((s) => ({
        decoding: false,
        screen: "results",
        decode: { ...s.decode!, ...done },
      })),
    );
    expect(spacer()?.querySelectorAll("br")).toHaveLength(3);
    expect(within(strip()).getByRole("button", { name: /^Status: Saved/ })).toBeVisible();
  });

  it("the header side slots have the same width class in both modes", async () => {
    const t = await streamingStructure({});
    const slots = () =>
      Array.from(document.querySelectorAll("header > div")).map((d) => d.className);
    const during = slots();
    expect(during).toHaveLength(2);
    await act(async () =>
      t.app.store.setState((s) => ({
        decoding: false,
        screen: "results",
        decode: { ...s.decode!, ...done },
      })),
    );
    expect(slots().map((c) => c.replace(" justify-end", ""))).toEqual(
      during.map((c) => c.replace(" justify-end", "")),
    );
  });

  it("no resume: the fit ring says so", async () => {
    await renderWith({ match: null, hasResume: false });
    expect(screen.getByRole("img", { name: "No fit score. Add a resume" })).toBeInTheDocument();
  });

  it("gist rows carry the full text in a title for narrow panels", async () => {
    await renderWith({});
    expect(screen.getByTitle("4 of 6 met · gap: Kubernetes")).toBeInTheDocument();
  });
});
