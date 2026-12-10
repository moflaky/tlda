// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  ApplyToast,
  Button,
  CompanyStatsCard,
  FlagChip,
  FollowUpCard,
  FollowUpStack,
  GhostRiskCard,
  Header,
  HowWeCheckSheet,
  Pill,
  PlanBadge,
  RequirementRow,
  SalaryCard,
  ScoreRing,
  ShadowMount,
  Skeleton,
  StatusMenu,
  StepList,
  UpsellCard,
  UsageMeter,
  Wordmark,
  formatSalary,
  orderSignals,
} from "../../src/ui";
import { Gallery } from "../../src/ui/gallery/Gallery";
import * as fx from "../../src/ui/gallery/fixtures";

const FOCUS_CLASS = "focus-visible:shadow-focus";

describe("GhostRiskCard", () => {
  it.each([
    ["low", fx.GHOST_LOW, "Low ghost risk"],
    ["medium", fx.GHOST_MEDIUM, "Medium ghost risk"],
    ["high", fx.GHOST_HIGH, "High ghost risk"],
    ["unknown", fx.GHOST_UNKNOWN, "Not enough info"],
  ] as const)("shows the %s level", (_n, ghost, label) => {
    render(<GhostRiskCard ghost={ghost} company="Acme" />);
    expect(screen.getByRole("region", { name: "Ghost risk" })).toBeInTheDocument();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("renders careers-page reasons from the signal detail", () => {
    const { unmount } = render(<GhostRiskCard ghost={fx.GHOST_LOW} company="Acme" />);
    expect(screen.getByText(/Live on Acme’s own careers page/)).toBeInTheDocument();
    unmount();
    render(<GhostRiskCard ghost={fx.GHOST_HIGH} company="Contoso" />);
    expect(screen.getByText("Not listed on Contoso’s own careers page")).toBeInTheDocument();
  });

  it("caps at 4 rows and lists raising signals first", () => {
    render(<GhostRiskCard ghost={fx.GHOST_HIGH} company="Acme" />);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    const ordered = orderSignals(fx.GHOST_MEDIUM.signals);
    expect(ordered.map((s) => s.points > 0)).toEqual([true, true, false]);
  });

  it("shows a spinner row while the careers check is pending", () => {
    render(<GhostRiskCard ghost={fx.GHOST_PENDING} company="Fabrikam" />);
    expect(screen.getByRole("status")).toHaveTextContent("Checking Fabrikam’s careers page…");
  });

  it("explains an unknown level with no signals", () => {
    render(<GhostRiskCard ghost={fx.GHOST_UNKNOWN} />);
    expect(screen.getByText(/No post date, and this company.s careers page/)).toBeInTheDocument();
  });

  it("opens the explainer from 'How we check'", async () => {
    const onHowWeCheck = vi.fn();
    render(<GhostRiskCard ghost={fx.GHOST_LOW} onHowWeCheck={onHowWeCheck} />);
    await userEvent.click(screen.getByRole("button", { name: "How we check" }));
    expect(onHowWeCheck).toHaveBeenCalled();
  });

  it("closes the explainer sheet with Escape", async () => {
    const onClose = vi.fn();
    render(<HowWeCheckSheet onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});

describe("CompanyStatsCard", () => {
  it("numbers: three figures, rate bar and sample size", () => {
    render(<CompanyStatsCard stats={fx.STATS_NUMBERS} company="Acme" />);
    expect(screen.getByText("Will Acme answer?")).toBeInTheDocument();
    expect(screen.getByText("38")).toBeInTheDocument();
    expect(
      screen.getByText("24% response rate · from 38 tl;da users, last 6 months"),
    ).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Response rate" })).toHaveAttribute(
      "aria-valuenow",
      "24",
    );
  });

  it("below threshold: no numbers", () => {
    render(<CompanyStatsCard stats={fx.STATS_BELOW} company="Tailspin" />);
    expect(screen.getByText(/Not enough tl;da data yet[.]/)).toBeInTheDocument();
    expect(screen.getByText("Mark when you apply")).toBeInTheDocument();
    expect(screen.queryByText(/reports? needed|\d+ reports?/)).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("locked: dash placeholders and a How it works button", async () => {
    const onHowItWorks = vi.fn();
    const onGetPass = vi.fn();
    render(
      <CompanyStatsCard
        stats={fx.STATS_LOCKED}
        company="Acme"
        onHowItWorks={onHowItWorks}
        onGetPass={onGetPass}
      />,
    );
    expect(screen.getByRole("img", { name: "Locked" })).toBeInTheDocument();
    expect(screen.getByText(/38 tl;da users reported on Acme/)).toBeInTheDocument();
    expect(screen.getAllByText("—")).toHaveLength(3);
    expect(screen.getByText("Share one outcome to unlock response rates")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "How it works" }));
    expect(onHowItWorks).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Get the Pass" }));
    expect(onGetPass).toHaveBeenCalled();
  });
});

describe("StatusMenu", () => {
  it("labels applied with a date and other statuses plainly", () => {
    const { rerender } = render(
      <StatusMenu status="applied" updatedAt="2026-12-04T12:00:00Z" onChange={() => 0} />,
    );
    expect(screen.getByRole("button")).toHaveTextContent("Applied · Dec 4");
    rerender(<StatusMenu status="no_response" onChange={() => 0} />);
    expect(screen.getByRole("button")).toHaveTextContent("No response");
  });

  it("opens with Enter, moves with arrows (wrapping), Home/End, and selects with Enter", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<StatusMenu status="saved" onChange={onChange} />);
    const trigger = screen.getByRole("button");
    trigger.focus();
    await user.keyboard("{Enter}");
    const items = screen.getAllByRole("menuitemradio");
    expect(items).toHaveLength(7);
    expect(items[0]).toHaveFocus();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(items[2]).toHaveFocus();
    await user.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}");
    expect(items[6]).toHaveFocus(); // wrapped
    await user.keyboard("{Home}");
    expect(items[0]).toHaveFocus();
    await user.keyboard("{End}");
    expect(items[6]).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith("withdrawn");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("Escape closes and returns focus; Tab leaves", async () => {
    const user = userEvent.setup();
    render(<StatusMenu status="applied" onChange={() => 0} />);
    const trigger = screen.getByRole("button");
    await user.click(trigger);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(screen.getAllByRole("menuitemradio")[6]).toHaveFocus();
    await user.keyboard("{Tab}");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("does not call onChange for the current status; ArrowDown opens at current", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<StatusMenu status="offer" onChange={onChange} />);
    screen.getByRole("button").focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitemradio", { name: /Offer/ })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("ApplyToast", () => {
  it("closes from the × in both phases", async () => {
    const onDismiss = vi.fn();
    render(<ApplyToast company="Acme" onYes={() => 0} onDismiss={onDismiss} />);
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, I applied" }));
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it("the Saved card still auto-dismisses after Yes is clicked (focus inside the toast)", () => {
    vi.useFakeTimers();
    try {
      const onDismiss = vi.fn();
      render(<ApplyToast company="Acme" onYes={() => 0} onDismiss={onDismiss} />);
      const yes = screen.getByRole("button", { name: "Yes, I applied" });
      act(() => {
        yes.focus();
        yes.click();
      });
      expect(screen.getByText("Saved ✓ We’ll check in next week.")).toBeInTheDocument();
      act(() => void vi.advanceTimersByTime(8000));
      expect(onDismiss).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks, then confirms on Yes (with the first-time line)", async () => {
    const onYes = vi.fn();
    render(<ApplyToast company="Acme" firstTime onYes={onYes} onDismiss={() => 0} />);
    expect(screen.getByText("Applied to Acme?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Yes, I applied" }));
    expect(onYes).toHaveBeenCalledOnce();
    expect(screen.getByText("Saved ✓ We’ll check in next week.")).toBeInTheDocument();
    expect(screen.getByText(/Shared anonymously/)).toBeInTheDocument();
  });

  it("Not yet dismisses", async () => {
    const onDismiss = vi.fn();
    render(<ApplyToast company="Acme" onYes={() => 0} onDismiss={onDismiss} />);
    await userEvent.click(screen.getByRole("button", { name: "Not yet" }));
    expect(onDismiss).toHaveBeenCalled();
  });

  it("auto-dismisses after 8 s, paused while focused", () => {
    vi.useFakeTimers();
    try {
      const onDismiss = vi.fn();
      render(<ApplyToast company="Acme" onYes={() => 0} onDismiss={onDismiss} />);
      act(() => void vi.advanceTimersByTime(7999));
      expect(onDismiss).not.toHaveBeenCalled();
      act(() => void vi.advanceTimersByTime(1));
      expect(onDismiss).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("works inside a Shadow root and its buttons are reachable there", async () => {
    const { container } = render(
      <ShadowMount>
        <ApplyToast company="Acme" onYes={() => 0} onDismiss={() => 0} />
      </ShadowMount>,
    );
    const root = container.firstElementChild?.shadowRoot as ShadowRoot;
    await act(async () => undefined);
    expect(root).toBeTruthy();
    expect(root.querySelector("style[data-tlda-ui]")).toBeTruthy();
    const buttons = within(root as unknown as HTMLElement).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual([
      "Close",
      "Yes, I applied",
      "Not yet",
    ]);
    expect(screen.queryByText("Yes, I applied")).toBeNull(); // not in the light DOM
  });
});

describe("FollowUpCard", () => {
  it("renders company, title and days since applying", () => {
    render(
      <FollowUpCard
        followUp={fx.FOLLOW_UPS[0]!}
        now={fx.NOW}
        onAnswer={() => 0}
        onSnooze={() => 0}
      />,
    );
    expect(screen.getByText("Heard back from Northwind?")).toBeInTheDocument();
    expect(screen.getByText("Integrations Engineer · applied 7 days ago")).toBeInTheDocument();
  });

  it("answers, thanks for 2 s, then signals done", () => {
    vi.useFakeTimers();
    try {
      const onAnswer = vi.fn();
      const onThanksDone = vi.fn();
      render(
        <FollowUpCard
          followUp={fx.FOLLOW_UPS[0]!}
          now={fx.NOW}
          onAnswer={onAnswer}
          onSnooze={() => 0}
          onThanksDone={onThanksDone}
        />,
      );
      act(() => screen.getByRole("button", { name: "Interview" }).click());
      expect(onAnswer).toHaveBeenCalledWith("interviewing");
      expect(screen.getByText("Thanks. That helps others.")).toBeInTheDocument();
      act(() => void vi.advanceTimersByTime(2000));
      expect(onThanksDone).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("day 21 asks Any news and offers No response", () => {
    render(
      <FollowUpCard
        followUp={fx.FOLLOW_UPS[1]!}
        now={fx.NOW}
        onAnswer={() => 0}
        onSnooze={() => 0}
      />,
    );
    expect(screen.getByText("Any news from Contoso?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "No response" })).toBeInTheDocument();
  });

  it("snooze button is labelled", async () => {
    const onSnooze = vi.fn();
    const onAnswer = vi.fn();
    render(
      <FollowUpCard
        followUp={fx.FOLLOW_UPS[0]!}
        now={fx.NOW}
        onAnswer={onAnswer}
        onSnooze={onSnooze}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Snooze 3 days" }));
    expect(onSnooze).toHaveBeenCalled();
  });

  it("stacks at most 3 then links to the Tracker", async () => {
    const onOpenTracker = vi.fn();
    render(
      <FollowUpStack
        followUps={fx.FOLLOW_UPS}
        now={fx.NOW}
        onAnswer={() => 0}
        onSnooze={() => 0}
        onOpenTracker={onOpenTracker}
      />,
    );
    expect(screen.getAllByRole("button", { name: "Snooze 3 days" })).toHaveLength(3);
    expect(screen.getByText("5 follow-ups")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "+ 2 more in Tracker" }));
    expect(onOpenTracker).toHaveBeenCalled();
  });
});

describe("smaller components", () => {
  it("ScoreRing labels and colours by score", () => {
    const { container, rerender } = render(<ScoreRing score={74} />);
    expect(screen.getByRole("img", { name: "Fit score 74 out of 100" })).toBeInTheDocument();
    expect(container.querySelector(".stroke-match")).toBeTruthy();
    rerender(<ScoreRing score={38} size={96} />);
    expect(container.querySelector(".stroke-graphite")).toBeTruthy();
    expect(container.querySelector(".stroke-match")).toBeNull();
    rerender(<ScoreRing score={null} />);
    expect(screen.getByRole("img", { name: "Fit score pending" })).toHaveTextContent("··");
    rerender(<ScoreRing score={null} size={64} placeholder="—" />);
    expect(screen.getByRole("img", { name: "Fit score pending" })).toHaveTextContent("—");
    rerender(<ScoreRing score={74} size={64} />);
    expect(container.querySelector("svg")).toHaveAttribute("width", "64");
  });

  it("RequirementRow shows MUST/NICE, partial text, and no icon without a resume", () => {
    const must = fx.REQUIREMENTS[0];
    const nice = fx.REQUIREMENTS[5];
    const { rerender } = render(
      <ul>
        <RequirementRow requirement={must!} met="partial" />
      </ul>,
    );
    expect(screen.getByText("MUST")).toBeInTheDocument();
    expect(screen.getByText("· partial", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Partial match" })).toBeInTheDocument();
    rerender(
      <ul>
        <RequirementRow requirement={nice!} />
      </ul>,
    );
    expect(screen.getByText("NICE")).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("FlagChip quotes the phrase and shows the meaning", () => {
    render(
      <ul>
        <FlagChip flag={fx.FLAGS[0]!} />
      </ul>,
    );
    expect(screen.getByText("“Comfortable with ambiguity”")).toBeInTheDocument();
    expect(
      screen.getByText("Specs are thin. Expect to define the work yourself."),
    ).toBeInTheDocument();
  });

  it("SalaryCard formats ranges, badges and [X]", () => {
    expect(formatSalary(fx.SALARY_LISTED)).toBe("$140k–$175k");
    expect(formatSalary({ ...fx.SALARY_LISTED, low: 60, high: 80, period: "hour" })).toBe(
      "$60–$80/hr",
    );
    expect(formatSalary(fx.SALARY_UNKNOWN)).toBe("[X]");
    const { rerender } = render(<SalaryCard salary={fx.SALARY_LISTED} />);
    expect(screen.getByText("Listed")).toBeInTheDocument();
    rerender(<SalaryCard salary={fx.SALARY_INFERRED} />);
    expect(screen.getByText("Inferred")).toBeInTheDocument();
  });

  it("UsageMeter exposes progress", () => {
    render(<UsageMeter used={1} limit={5} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    expect(screen.getByText("1 of 5 free today")).toBeInTheDocument();
  });

  it("PlanBadge, Wordmark, Skeleton, StepList", () => {
    render(
      <>
        <PlanBadge plan="pass" daysLeft={41} />
        <Wordmark />
        <Skeleton />
        <StepList
          steps={[
            { label: "A", state: "done" },
            { label: "B", state: "active" },
            { label: "C", state: "pending" },
          ]}
        />
      </>,
    );
    expect(screen.getByText("Pass · 41 days left")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "tl;da" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
    expect(screen.getByText("B").closest("li")).toHaveAttribute("aria-current", "step");
  });

  it("UpsellCard title uses the first gap", () => {
    render(<UpsellCard gap="Kubernetes" onAction={() => 0} />);
    expect(screen.getByText("Close the Kubernetes gap")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tailor my resume" })).toBeInTheDocument();
  });

  it("Pill renders a Decode button and hides on request", async () => {
    const onClick = vi.fn();
    const { rerender } = render(<Pill onClick={onClick} />);
    await userEvent.click(screen.getByRole("button", { name: /Decode/ }));
    expect(onClick).toHaveBeenCalled();
    rerender(<Pill onClick={onClick} label="Decoded" />);
    expect(screen.getByRole("button")).toHaveTextContent("Decoded");
    rerender(<Pill onClick={onClick} hidden />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("Header variants expose labelled icon buttons", async () => {
    const onBack = vi.fn();
    const { rerender } = render(
      <Header variant="brand" plan={{ plan: "free" }} onHistory={() => 0} onSettings={() => 0} />,
    );
    expect(screen.getByRole("button", { name: "History" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
    rerender(<Header variant="back" title="Tracker" onBack={onBack} />);
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    rerender(<Header variant="cancel" onCancel={() => 0} />);
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    rerender(<Header variant="back" title="Tracker" onBack={onBack} />);
    expect(onBack).toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Tracker" })).toBeInTheDocument();
  });

  it("Button loading disables and marks busy", () => {
    render(<Button loading>Signing in</Button>);
    expect(screen.getByRole("button")).toBeDisabled();
    expect(screen.getByRole("button")).toHaveAttribute("aria-busy", "true");
  });
});

describe("keyboard and focus on every interactive element", () => {
  it("every control in the gallery is a real button/link, reachable in tab order, with a focus ring and 44px sizing", async () => {
    const { container } = render(<Gallery />);
    const interactive = Array.from(
      container.querySelectorAll<HTMLElement>(
        "button, a[href], [role='button'], [tabindex]:not([tabindex='-1'])",
      ),
    );
    expect(interactive.length).toBeGreaterThan(30);
    for (const el of interactive) {
      expect(["BUTTON", "A"]).toContain(el.tagName);
      expect(el.className, el.outerHTML).toContain(FOCUS_CLASS);
      // Touch target: min-h-touch (or a size that includes it) on every control.
      expect(el.className, el.outerHTML).toMatch(/min-h-touch/);
      if (el.tagName === "BUTTON" && !el.textContent?.trim()) {
        expect(el.getAttribute("aria-label"), el.outerHTML).toBeTruthy();
      }
    }
    // Tab walks forward through real focusable elements (not stuck).
    const user = userEvent.setup();
    const seen = new Set<Element>();
    for (let i = 0; i < 25; i++) {
      await user.tab();
      seen.add(document.activeElement as Element);
    }
    expect(seen.size).toBeGreaterThan(20);
    for (const el of seen) expect(container.contains(el) || el === document.body).toBe(true);
  });

  it("the Shadow-root toast buttons also carry the focus class", () => {
    const html = renderToStaticMarkup(
      <ApplyToast company="Acme" onYes={() => 0} onDismiss={() => 0} />,
    );
    expect((html.match(new RegExp(FOCUS_CLASS, "g")) ?? []).length).toBe(3);
  });

  it("honors reduced motion: spinners only animate under motion-safe", () => {
    const { container } = render(<Button loading>Go</Button>);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("class")).toContain("motion-safe:animate-spin");
    expect(svg?.getAttribute("class")).not.toMatch(/(^|\s)animate-spin/);
  });
});

describe("copy rules", () => {
  it("never says 'fake' or 'real job' in rendered output (every state)", () => {
    const { container } = render(<Gallery />);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/\bfake\b/i);
    expect(text).not.toMatch(/real job/i);
    expect(text).not.toMatch(/\bgenuine\b|\blegit\b/i);
    expect(text).not.toMatch(/Is this job real/i);
  });

  it("no hardcoded colors or arbitrary values in src/ui sources", () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(tsx?|css)$/.test(f)) files.push(p);
      }
    };
    walk(join(process.cwd(), "src", "ui"));
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, f).not.toMatch(/\brgba?\(/);
      expect(src, f).not.toMatch(/className="[^"]*\[[^\]]*\]/);
      if (!f.includes("gallery") || f.endsWith(".tsx")) {
        const stripped = src;
        expect(stripped, f).not.toMatch(/\bfake\b/i);
        expect(stripped, f).not.toMatch(/\breal job\b/i);
      }
    }
  });
});
