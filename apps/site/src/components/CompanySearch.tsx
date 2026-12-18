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

function SearchIcon({ size }: { size: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className="shrink-0"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

/** True when a key press should be left alone because the visitor is typing somewhere. */
export function isTypingTarget(el: EventTarget | null): boolean {
  const t = el as HTMLElement | null;
  if (!t || !t.tagName) return false;
  return t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName);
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
  const input = useRef<HTMLInputElement>(null);

  // "/" jumps to the search box from anywhere on the page, like most sites with a search.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      e.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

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
      >
        <label htmlFor={inputId} className="sr-only">
          Search companies
        </label>
        <div className={hero ? "sbox" : "mini"}>
          {!hero && <SearchIcon size={16} />}
          <input
            ref={input}
            id={inputId}
            type="text"
            role="combobox"
            name="q"
            value={q}
            maxLength={60}
            autoComplete="off"
            spellCheck={false}
            placeholder={hero ? "Search a company" : "Search companies"}
            aria-keyshortcuts="/"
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
          />
          {hero ? (
            <button type="submit">Look up</button>
          ) : (
            <kbd aria-hidden="true" className="hidden sm:inline-block">
              /
            </kbd>
          )}
        </div>
      </form>

      <div id={statusId} role="status" className="sr-only">
        {message}
      </div>

      {(listOpen || showNote) && (
        <div className="sugg">
          {listOpen && (
            <ul id={listId} role="listbox" aria-label="Matching companies">
              {shown.map((c, i) => (
                <li
                  key={c.slug}
                  id={`${uid}-opt-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(c.slug)}
                >
                  <span className="truncate">{c.name}</span>
                  <small>{c.open_count} open</small>
                </li>
              ))}
            </ul>
          )}
          {showNote && (
            <p aria-hidden={res.status === "ok"} className="px-4 py-3 text-ink-2">
              {message}{" "}
              {res.status === "error" && (
                <button type="button" onClick={res.retry} className="link min-h-touch px-2">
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
