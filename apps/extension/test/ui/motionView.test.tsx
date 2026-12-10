// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ResultRows } from "../../src/sidepanel/parts/ResultRows";
import { VerdictStrip } from "../../src/sidepanel/parts/VerdictStrip";
import { emptyView, type DecodeView } from "../../src/state/decodeView";
import { GHOST_LOW, MATCH } from "../../src/ui/gallery/fixtures";
import { JOB } from "../state/helpers";

const pending = (): DecodeView => emptyView(JOB, true);
const arrived = (): DecodeView => ({ ...pending(), match: MATCH, ghost: GHOST_LOW });
const ringWrap = (c: HTMLElement) => c.querySelector('[role="img"]')!.parentElement!;

describe("score ring animates on first appearance only", () => {
  it("marks the ring when the match arrives while the strip is on screen", () => {
    const { container, rerender } = render(<VerdictStrip view={pending()} status={null} />);
    expect(ringWrap(container).classList.contains("tl-ring-in")).toBe(false);
    rerender(<VerdictStrip view={arrived()} status={null} />);
    expect(ringWrap(container).classList.contains("tl-ring-in")).toBe(true);
    expect(container.querySelector(".tl-arrive")).not.toBeNull(); // verdict text and ghost chip fade in
  });

  it("does not mark it on a cache hit, where everything is there on the first render", () => {
    const { container, rerender } = render(<VerdictStrip view={arrived()} status={null} />);
    expect(ringWrap(container).classList.contains("tl-ring-in")).toBe(false);
    expect(container.querySelector(".tl-arrive")).toBeNull();
    rerender(<VerdictStrip view={{ ...arrived(), done: true }} status={null} />); // a re-render
    expect(ringWrap(container).classList.contains("tl-ring-in")).toBe(false);
  });

  it("a reopened (remounted) result does not replay it", () => {
    const first = render(<VerdictStrip view={pending()} status={null} />);
    first.rerender(<VerdictStrip view={arrived()} status={null} />);
    first.unmount();
    const again = render(<VerdictStrip view={arrived()} status={null} />);
    expect(ringWrap(again.container).classList.contains("tl-ring-in")).toBe(false);
  });

  it("keeps the number as plain text at all times (screen readers and reduced motion see the value)", () => {
    const { container } = render(<VerdictStrip view={arrived()} status={null} />);
    expect(container.querySelector('[role="img"]')).toHaveAttribute(
      "aria-label",
      `Fit score ${MATCH.score} out of 100`,
    );
    expect(container.textContent).toContain(String(MATCH.score));
  });
});

describe("result rows: gist fade-in", () => {
  const rows = (view: DecodeView, streaming: boolean) => (
    <ResultRows
      view={view}
      streaming={streaming}
      open={null}
      onOpen={() => undefined}
      onHowWeCheck={() => undefined}
      onHowUnlockWorks={() => undefined}
      onGetPass={() => undefined}
    />
  );
  const full = (): DecodeView => ({ ...arrived(), requirements: [], flags: [], done: true });
  const faded = (c: HTMLElement) => c.querySelectorAll(".tl-arrive").length;

  it("fades in a gist that arrives during streaming, once, and not again when the rows become buttons", () => {
    const live: DecodeView = { ...full(), done: false };
    const { container, rerender } = render(rows(pending(), true));
    expect(faded(container)).toBe(0);
    rerender(rows(live, true));
    expect(faded(container)).toBeGreaterThan(0);
    rerender(rows(full(), false)); // decode finished: the plain rows are buttons now
    expect(container.querySelector("button")).not.toBeNull();
    expect(container.querySelector("button .tl-arrive")).toBeNull();
  });

  it("does not fade anything on a cache hit", () => {
    const { container } = render(rows(full(), false));
    expect(faded(container)).toBe(0);
  });
});

describe("cache hits render instantly", () => {
  it("no fade and no ring draw when the stream reports cached analysis and match", () => {
    const cached = { analysis: true, match: true };
    const { container, rerender } = render(
      <VerdictStrip view={{ ...pending(), cached }} status={null} />,
    );
    rerender(<VerdictStrip view={{ ...arrived(), cached }} status={null} />);
    expect(container.querySelector(".tl-arrive")).toBeNull();
    expect(ringWrap(container).classList.contains("tl-ring-in")).toBe(false);
  });

  it("a cached analysis with a fresh match still draws the ring", () => {
    const cached = { analysis: true, match: false };
    const { container, rerender } = render(
      <VerdictStrip view={{ ...pending(), cached }} status={null} />,
    );
    rerender(<VerdictStrip view={{ ...arrived(), cached }} status={null} />);
    expect(ringWrap(container).classList.contains("tl-ring-in")).toBe(true);
  });

  it("rows do not fade when the analysis is cached", () => {
    const cached = { analysis: true, match: true };
    const { container, rerender } = render(
      <ResultRows
        view={{ ...pending(), cached }}
        streaming
        onOpen={() => undefined}
        open={null}
        onHowWeCheck={() => undefined}
        onHowUnlockWorks={() => undefined}
        onGetPass={() => undefined}
      />,
    );
    rerender(
      <ResultRows
        view={{ ...arrived(), flags: [], requirements: [], cached }}
        streaming
        onOpen={() => undefined}
        open={null}
        onHowWeCheck={() => undefined}
        onHowUnlockWorks={() => undefined}
        onGetPass={() => undefined}
      />,
    );
    expect(container.querySelector(".tl-arrive")).toBeNull();
  });
});
