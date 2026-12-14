import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { CompaniesPage } from "@tlda/shared";
import { useApi } from "../api";
import { plural } from "../format";
import { goTo } from "../nav";

/** Wait this long after the last keystroke before asking the API. */
export const SEARCH_DEBOUNCE_MS = 250;
const MAX_OPTIONS = 8;

/** Move the active option by `delta`, wrapping; from "none" Down lands on the first and Up on the last. */
export function stepActive(current: number, delta: 1 | -1, count: number): number {
  if (count <= 0) return -1;
  if (current < 0) return delta === 1 ? 0 : count - 1;
  return (current + delta + count) % count;
}

function SearchIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      strokeWidth="2.2"
      strokeLinecap="round"
      className="stroke-ink shrink-0"
    >
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21" />
    </svg>
  );
}

/**
 * Company search as an ARIA 1.2 combobox with a list popup. Typeahead comes from
 * `/v1/companies?q=`, debounced. Arrow keys move through options, Enter opens one (or the first
 * match), Escape closes. `hero` is the big home-page form; `compact` lives in the header.
 */
export function CompanySearch({ variant = "hero" }: { variant?: "hero" | "compact" }) {
  const uid = useId();
  const inputId = `${uid}-input`;
  const listId = `${uid}-list`;
  const statusId = `${uid}-status`;
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [q]);

  const res = useApi<CompaniesPage>(term ? `/v1/companies?q=${encodeURIComponent(term)}` : null);
  const shown = res.status === "ok" ? res.data.items.slice(0, MAX_OPTIONS) : [];
  const listOpen = open && q.trim() !== "" && shown.length > 0;
  const hero = variant === "hero";

  const pick = (slug: string) => {
    setOpen(false);
    setActive(-1);
    setQ("");
    setTerm("");
    goTo(`/company/${slug}`);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (shown.length === 0) return;
      e.preventDefault();
      setOpen(true);
      setActive((a) => stepActive(listOpen ? a : -1, e.key === "ArrowDown" ? 1 : -1, shown.length));
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        setOpen(false);
        setActive(-1);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = shown[active] ?? shown[0];
      if (target) pick(target.slug);
    }
  };

  let message: string | null = null;
  if (term && res.status === "loading") message = "Searching…";
  else if (res.status === "ok")
    message =
      shown.length === 0
        ? `No companies match “${term}”.`
        : `${plural(res.data.items.length, "company", "companies")}${res.data.next_cursor ? " or more" : ""} found.`;
  else if (res.status === "error") message = res.failure.message;

  const showNote =
    open &&
    q.trim() !== "" &&
    (res.status === "error" || (res.status === "ok" && shown.length === 0));

  return (
    <div
      ref={root}
      className="relative w-full"
      onBlur={(e) => {
        if (!root.current?.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
          setActive(-1);
        }
      }}
    >
      <form
        role="search"
        aria-label={hero ? "Companies" : "Search companies"}
        onSubmit={(e) => {
          e.preventDefault();
          const target = shown[active] ?? shown[0];
          if (target) pick(target.slug);
        }}
        className="flex flex-col gap-2"
      >
        <label htmlFor={inputId} className={hero ? "kicker-accent" : "sr-only"}>
          Search companies
        </label>
        <div
          className={`flex items-center bg-card border-ink rounded-control focus-within:shadow-focus ${
            hero
              ? "border-2 pl-4 pr-2 gap-3 min-h-[calc(var(--tl-touch)*1.5)]"
              : "border pl-3 pr-2 gap-2 min-h-touch"
          }`}
        >
          <SearchIcon />
          <input
            id={inputId}
            type="text"
            role="combobox"
            name="q"
            value={q}
            maxLength={60}
            autoComplete="off"
            spellCheck={false}
            placeholder={hero ? "Company name, like Stripe" : "Search companies"}
            aria-expanded={listOpen}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={listOpen && active >= 0 ? `${uid}-opt-${active}` : undefined}
            aria-describedby={statusId}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            className={`min-w-0 flex-1 bg-transparent text-ink placeholder:text-graphite outline-none focus-visible:shadow-none ${
              hero ? "text-xl min-h-[calc(var(--tl-touch)*1.5)]" : "text-md min-h-touch"
            }`}
          />
          {hero && (
            <button type="submit" className="btn-primary">
              Look up
            </button>
          )}
        </div>
      </form>

      <div id={statusId} role="status" className="sr-only">
        {message}
      </div>

      {(listOpen || showNote) && (
        <div className="absolute z-30 left-0 right-0 top-full mt-2 bg-card border border-ink rounded-card shadow-menu overflow-hidden">
          {listOpen && (
            <ul
              id={listId}
              role="listbox"
              aria-label="Matching companies"
              className="m-0 p-0 list-none"
            >
              {shown.map((c, i) => (
                <li
                  key={c.slug}
                  id={`${uid}-opt-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(c.slug)}
                  className={`flex items-center justify-between gap-4 min-h-touch px-4 py-2 cursor-pointer border-b border-rule last:border-0 ${
                    i === active ? "bg-accent-soft" : ""
                  }`}
                >
                  <span className="min-w-0 flex flex-col">
                    <span className="font-semibold truncate">{c.name}</span>
                    {c.domain && <span className="text-xs text-graphite truncate">{c.domain}</span>}
                  </span>
                  <span className="text-sm text-ink-2 tabular-nums whitespace-nowrap">
                    {plural(c.open_count, "open role")}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {showNote && (
            <p aria-hidden={res.status === "ok"} className="m-0 px-4 py-3 text-ink-2">
              {message}{" "}
              {res.status === "error" && (
                <button type="button" onClick={res.retry} className="underline min-h-touch px-2">
                  Try again
                </button>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
