import { useEffect, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("popstate", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("popstate", cb);
  };
}

const snapshot = () => `${window.location.pathname}${window.location.search}`;

/** Current `pathname + search`, re-rendering on client-side navigation. */
export function useLocation(): { pathname: string; search: string } {
  const full = useSyncExternalStore(subscribe, snapshot, () => "/");
  const q = full.indexOf("?");
  return q < 0
    ? { pathname: full, search: "" }
    : { pathname: full.slice(0, q), search: full.slice(q) };
}

export function navigate(to: string, replace = false): void {
  window.history[replace ? "replaceState" : "pushState"](null, "", to);
  notify();
}

/** True for a plain left click on a same-site link that the SPA can handle itself. */
export function isInternalLink(
  a: Pick<HTMLAnchorElement, "getAttribute" | "target" | "hasAttribute">,
  e: Pick<
    MouseEvent,
    "defaultPrevented" | "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey"
  >,
): boolean {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
    return false;
  const href = a.getAttribute("href");
  if (!href || !href.startsWith("/") || href.startsWith("//") || href.startsWith("/v1/"))
    return false;
  if (a.target && a.target !== "_self") return false;
  return !a.hasAttribute("download");
}

/** Client-side navigation for links, so pages share the in-memory API cache. Mount once at the root. */
export function useLinkInterception(onNavigate: () => void): void {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !isInternalLink(a, e)) return;
      e.preventDefault();
      navigate(a.getAttribute("href")!);
      onNavigate();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [onNavigate]);
}

/** Set the tab title for the current page. */
export function useTitle(title: string): void {
  useEffect(() => {
    document.title = title;
  }, [title]);
}

/** Client-side navigation from code (a combobox pick), with the same scroll and focus reset as a link click. */
export function goTo(to: string): void {
  navigate(to);
  window.scrollTo(0, 0);
  document.getElementById("main")?.focus({ preventScroll: true });
}
