import type { ReactNode } from "react";
import { ADD_LABEL, CONTACT_EMAIL, storeHref } from "./links";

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

export function Layout({ children, home }: { children: ReactNode; home: boolean }) {
  const anchor = (id: string) => (home ? `#${id}` : `/#${id}`);
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:m-2 btn-primary">
        Skip to content
      </a>
      <nav
        aria-label="Main"
        className="mx-auto max-w-page px-6 py-5 flex items-center justify-between gap-4 flex-wrap"
      >
        <a href="/" className="flex items-center gap-2 no-underline min-h-touch">
          <Logo />
          <span className="font-display font-bold text-xl">tl;da</span>
        </a>
        <div className="flex items-center gap-6 flex-wrap font-medium">
          <a href={anchor("how")} className="no-underline hidden sm:inline">
            How it works
          </a>
          <a href={anchor("pricing")} className="no-underline">
            Pricing
          </a>
          <a href={anchor("faq")} className="no-underline">
            FAQ
          </a>
          <a href={storeHref(home)} className="btn-primary">
            {ADD_LABEL}
          </a>
        </div>
      </nav>
      <main id="main" tabIndex={-1} className="outline-none">
        {children}
      </main>
      <footer className="border-t border-rule">
        <div className="mx-auto max-w-page px-6 py-8 flex justify-between gap-4 flex-wrap text-sm text-graphite">
          <span>© 2026 tl;da · tlda.app</span>
          <div className="flex gap-6 flex-wrap">
            <a href="/privacy" className="text-ink-2">
              Privacy
            </a>
            <a href="/terms" className="text-ink-2">
              Terms
            </a>
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-ink-2">
              Contact
            </a>
          </div>
        </div>
      </footer>
    </>
  );
}
