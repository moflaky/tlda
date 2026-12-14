import type { ReactNode } from "react";
import { GITHUB_ISSUES } from "./links";

export function Logo() {
  return (
    <svg aria-hidden="true" width="32" height="32" viewBox="0 0 56 56" className="shrink-0">
      <rect width="56" height="56" rx="12" className="fill-ink" />
      <rect x="10" y="30" width="36" height="12" rx="2" className="fill-highlight" />
      <text
        x="28"
        y="38"
        textAnchor="middle"
        fontSize="34"
        className="fill-card font-display font-bold"
      >
        ;
      </text>
    </svg>
  );
}

const NAV = [
  { href: "/explore", label: "Explore" },
  { href: "/about", label: "How it works" },
];

export function Layout({ children, pathname = "/" }: { children: ReactNode; pathname?: string }) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:m-2 btn-primary">
        Skip to content
      </a>
      <header>
        <nav
          aria-label="Main"
          className="mx-auto max-w-page px-6 py-4 flex items-center justify-between gap-4 flex-wrap"
        >
          <a href="/" className="flex items-center gap-2 no-underline min-h-touch">
            <Logo />
            <span className="font-display font-bold text-xl">tl;da</span>
          </a>
          <ul className="m-0 p-0 list-none flex items-center gap-2">
            {NAV.map((n) => {
              const current = pathname === n.href;
              return (
                <li key={n.href}>
                  <a
                    href={n.href}
                    aria-current={current ? "page" : undefined}
                    className={`inline-flex items-center min-h-touch px-3 rounded-control font-medium no-underline ${current ? "mark-under" : "text-ink-2 hover:text-ink"}`}
                  >
                    {n.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>
      <main id="main" tabIndex={-1} className="outline-none min-h-[60vh]">
        {children}
      </main>
      <footer className="border-t border-rule mt-24">
        <div className="mx-auto max-w-page px-6 py-8 flex justify-between gap-4 flex-wrap text-sm text-graphite">
          <span>tl;da · Facts from public job boards · tlda.app</span>
          <ul className="m-0 p-0 list-none flex gap-2 flex-wrap">
            {[
              { href: "/about", label: "How it works" },
              { href: "/privacy", label: "Privacy" },
              { href: "/terms", label: "Terms" },
              { href: GITHUB_ISSUES, label: "Contact on GitHub" },
            ].map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  className="inline-flex items-center min-h-touch px-2 text-ink-2 underline"
                >
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </footer>
    </>
  );
}
