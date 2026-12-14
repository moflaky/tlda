import type { ReactNode } from "react";
import { CompanySearch } from "./components/CompanySearch";
import { PAGE } from "./components/ui";
import { GITHUB_ISSUES } from "./links";

export function Logo() {
  return (
    <svg aria-hidden="true" width="32" height="32" viewBox="0 0 56 56" className="shrink-0">
      <rect width="56" height="56" rx="10" className="fill-ink" />
      <rect x="10" y="30" width="36" height="12" rx="2" className="fill-accent" />
      <text
        x="28"
        y="38"
        textAnchor="middle"
        fontSize="34"
        className="fill-paper font-display font-bold"
      >
        ;
      </text>
    </svg>
  );
}

/** Main navigation, header and footer. */
export const NAV = [
  { href: "/explore", label: "Explore" },
  { href: "/leaderboards", label: "Leaderboards" },
  { href: "/pay", label: "Pay" },
  { href: "/about", label: "How it works" },
];

const FOOTER_LINKS = [
  ...NAV,
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: GITHUB_ISSUES, label: "Contact on GitHub" },
];

export function Layout({ children, pathname = "/" }: { children: ReactNode; pathname?: string }) {
  const home = pathname === "/";
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:m-2 btn-dark">
        Skip to content
      </a>
      <header className="border-b-2 border-ink">
        <div className={`${PAGE} py-2 flex items-center flex-wrap gap-x-4 md:gap-x-6 gap-y-1`}>
          <a href="/" className="flex items-center gap-2 no-underline min-h-touch">
            <Logo />
            <span className="display text-2xl leading-none">tl;da</span>
          </a>
          {!home && (
            <div className="order-last md:order-none w-full md:w-auto md:flex-1 md:max-w-sm pb-2 md:pb-0">
              <CompanySearch variant="compact" />
            </div>
          )}
          <nav aria-label="Main" className="ml-auto">
            <ul className="m-0 p-0 list-none flex items-center flex-wrap justify-end md:gap-1">
              {NAV.map((n) => {
                const current = pathname === n.href;
                return (
                  <li key={n.href}>
                    <a
                      href={n.href}
                      aria-current={current ? "page" : undefined}
                      className={`inline-flex items-center min-h-touch px-2 md:px-3 text-sm md:text-md font-medium no-underline hover:text-accent-ink ${
                        current ? "text-ink border-b-2 border-accent" : "text-ink-2"
                      }`}
                    >
                      {n.label}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="outline-none min-h-[60vh]">
        {children}
      </main>
      <footer className="border-t-2 border-ink mt-24 bg-frame">
        <div className={`${PAGE} py-8 grid gap-8 md:grid-cols-[1.4fr_1fr]`}>
          <div className="flex flex-col gap-2 max-w-prose">
            <p className="m-0 display text-2xl leading-none">tl;da</p>
            <p className="m-0 text-ink-2">
              too long; didn’t apply. A free index of job postings from public job boards. It shows
              dates and counts, nothing more.
            </p>
            <p className="m-0 text-sm text-graphite">tlda.app</p>
          </div>
          <nav aria-label="Footer">
            <ul className="m-0 p-0 list-none flex flex-wrap md:flex-col md:items-start gap-x-2">
              {FOOTER_LINKS.map((l) => (
                <li key={l.href}>
                  <a
                    href={l.href}
                    className="inline-flex items-center min-h-touch px-1 text-ink underline hover:text-accent-ink"
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </footer>
    </>
  );
}
