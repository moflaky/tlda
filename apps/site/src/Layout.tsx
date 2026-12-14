import type { ReactNode } from "react";
import { CompanySearch } from "./components/CompanySearch";
import { PAGE } from "./components/ui";
import { GITHUB_REPO } from "./links";

/** Main navigation, in header order. */
export const NAV = [
  { href: "/leaderboards", label: "Leaderboards" },
  { href: "/pay", label: "Pay" },
  { href: "/explore", label: "Explore" },
  { href: "/about", label: "Method" },
];

const FOOTER_LINKS = [
  { href: "/about", label: "Method" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: GITHUB_REPO, label: "GitHub" },
];

export function Layout({ children, pathname = "/" }: { children: ReactNode; pathname?: string }) {
  const home = pathname === "/";
  return (
    <div className={PAGE}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-40 focus:m-2 btn">
        Skip to content
      </a>
      <header className={`top ${home ? "borderless" : ""}`}>
        <a href="/" className="mark">
          tl;da <span className="hide-sm">job market index</span>
        </a>
        {!home && <CompanySearch variant="compact" />}
        <nav aria-label="Main">
          <ul>
            {NAV.map((n) => (
              <li key={n.href}>
                <a href={n.href} aria-current={pathname === n.href ? "page" : undefined}>
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main id="main" tabIndex={-1} className="outline-none min-h-[60vh]">
        {children}
      </main>
      <footer className="foot">
        <p className="grow">
          Data from public job boards (Greenhouse, Lever, Ashby). Each board checked daily.
        </p>
        <nav aria-label="Footer">
          <ul>
            {FOOTER_LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href}>{l.label}</a>
              </li>
            ))}
          </ul>
        </nav>
      </footer>
    </div>
  );
}
