export type Route = "home" | "privacy" | "terms" | "not-found";

/** The site is one SPA; the Worker's SPA fallback serves index.html for every non-/v1 path. */
export function routeFor(pathname: string): Route {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return "home";
  if (path === "/privacy") return "privacy";
  if (path === "/terms") return "terms";
  return "not-found";
}

export const TITLES: Record<Route, string> = {
  home: "tl;da — read between the lines of any job post",
  privacy: "Privacy policy · tl;da",
  terms: "Terms of use · tl;da",
  "not-found": "Page not found · tl;da",
};
