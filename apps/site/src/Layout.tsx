import type { ReactNode } from "react";
import { CompanySearch } from "./components/CompanySearch";
import { GITHUB_REPO } from "./links";

/** Main navigation, in header order. */
export const NAV = [
  { href: "/fit", label: "Find jobs" },
  { href: "/pay", label: "Pay check" },
  { href: "/explore", label: "Market" },
  { href: "/leaderboards", label: "Companies" },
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
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-40 focus:m-2 btn">
        Skip to content
      </a>
      <header className="top">
        <div className="w">
          <div className="toprow">
            <a href="/" className="logo" aria-label="tl;da home">
              tl;da
            </a>
            <nav aria-label="Main" className="nav">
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
          </div>
          {!home && (
            <div className="search-slot">
              <CompanySearch variant="compact" />
            </div>
          )}
        </div>
      </header>
      <main id="main" tabIndex={-1} className="outline-none min-h-[90vh]">
        {children}
      </main>
      <footer className="foot">
        <div className="w">
          <a href="/" className="logo" aria-label="tl;da home">
            tl;da
          </a>
          <p>
            Data from public job boards (Greenhouse, Lever, Ashby). Each board checked daily. Facts,
            not verdicts.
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
        </div>
      </footer>
    </>
  );
}
