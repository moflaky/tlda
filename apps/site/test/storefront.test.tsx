import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PostingSummary } from "@tlda/shared";
import { PostingCards } from "../src/components/PostingsTable";
import { FilterBar, FilterSelect, Monogram, initials } from "../src/components/ui";
import { Layout } from "../src/Layout";

const posting = (over: Partial<PostingSummary>): PostingSummary => ({
  id: 1,
  title: "Designer",
  url: "https://example.com/1",
  department: null,
  location: "Austin, TX",
  remote: false,
  role: "design",
  state: "TX",
  first_seen_at: "2026-12-01T00:00:00.000Z",
  posted_at: null,
  baseline: false,
  days_open: 12,
  closed_at: null,
  repost_count: 0,
  salary: null,
  pay_checked: true,
  ...over,
});

describe("company monogram", () => {
  it("takes one letter or digit from a one-word name, upper case", () => {
    expect(initials("toast")).toBe("T");
    expect(initials("  1Password")).toBe("1");
    expect(initials("Émile")).toBe("É");
    expect(initials("B-Stock")).toBe("B");
    expect(initials("---")).toBe("?");
  });
  it("takes two from a longer name and skips filler words", () => {
    expect(initials("Pure Storage")).toBe("PS");
    expect(initials("Cottingham & Butler")).toBe("CB");
    expect(initials("The Trade Desk")).toBe("TD");
    expect(initials("Bank of America")).toBe("BA");
    expect(initials("Acme, Inc.")).toBe("A");
    expect(initials("The And")).toBe("TA");
  });
  it("looks the same for every company, apart from the letters", () => {
    const tile = (name: string) => renderToStaticMarkup(<Monogram name={name} size="sm" />);
    expect(tile("Toast")).toBe(tile("Stripe").replace(">S<", ">T<"));
  });
  it("is hidden from screen readers", () => {
    expect(renderToStaticMarkup(<Monogram name="Toast" />)).toContain('aria-hidden="true"');
  });
});

describe("filter bar", () => {
  it("is a named form of labelled selects, with exactly one choice selected in each", () => {
    const out = renderToStaticMarkup(
      <FilterBar label="Filters">
        <FilterSelect
          label="Team"
          value="b"
          onChange={() => {}}
          items={[
            { value: "a", label: "All" },
            { value: "b", label: "Design (1,200)" },
          ]}
        />
      </FilterBar>,
    );
    expect(out).toContain('<form aria-label="Filters"');
    const id = /<label for="([^"]+)">Team<\/label>/.exec(out)?.[1];
    expect(id).toBeTruthy();
    expect(out).toContain(`<select id="${id}"`);
    expect(out.match(/selected=""/g)).toHaveLength(1);
    expect(out).toMatch(/<option value="b" selected="">Design \(1,200\)<\/option>/);
  });
});

describe("posting cards", () => {
  it("say 'not listed' only for a posting whose pay was checked", () => {
    const out = renderToStaticMarkup(
      <PostingCards
        caption="Open roles"
        items={[
          posting({ id: 1, pay_checked: true }),
          posting({ id: 2, pay_checked: false }),
          posting({
            id: 3,
            salary: {
              min: 12_000_000,
              max: 15_000_000,
              currency: "USD",
              period: "year",
              source: "structured",
            },
          }),
        ]}
      />,
    );
    expect(out).toContain("not listed");
    expect(out).toContain("not checked yet");
    expect(out).toContain("$120K–$150K");
    expect(out).toContain('href="/posting/2"');
  });
  it("show the close date on closed postings and never a pay tag", () => {
    const out = renderToStaticMarkup(
      <PostingCards
        caption="Closed"
        closed
        items={[posting({ closed_at: "2026-12-05T00:00:00.000Z", repost_count: 2 })]}
      />,
    );
    expect(out).toContain("closed Dec 5, 2026");
    expect(out).toContain("reposted 2×");
    expect(out).not.toContain("not listed");
  });
});

describe("layout", () => {
  it("has a skip link, a labelled main nav and a footer nav", () => {
    const out = renderToStaticMarkup(<Layout pathname="/pay">x</Layout>);
    expect(out).toContain('href="#main"');
    expect(out).toContain('aria-current="page"');
    expect(out).toContain('aria-label="Footer"');
    expect(out).toContain('aria-label="tl;da home"');
  });
  it("leaves the header search to the hero on the home page", () => {
    expect(renderToStaticMarkup(<Layout pathname="/">x</Layout>)).not.toContain('role="search"');
    expect(renderToStaticMarkup(<Layout pathname="/pay">x</Layout>)).toContain('role="search"');
  });
});
