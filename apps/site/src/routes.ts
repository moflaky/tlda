export type Route =
  | "home"
  | "company"
  | "posting"
  | "explore"
  | "leaderboards"
  | "pay"
  | "fit"
  | "about"
  | "privacy"
  | "terms"
  | "not-found";

export interface Match {
  route: Route;
  /** The `:slug` or `:id` of /company/:slug and /posting/:id. */
  param?: string;
}

/** The site is one SPA; the Worker's SPA fallback serves index.html for every non-/v1 path. */
export function routeFor(pathname: string): Match {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return { route: "home" };
  if (path === "/explore") return { route: "explore" };
  if (path === "/leaderboards") return { route: "leaderboards" };
  if (path === "/pay") return { route: "pay" };
  if (path === "/fit") return { route: "fit" };
  if (path === "/about") return { route: "about" };
  if (path === "/privacy") return { route: "privacy" };
  if (path === "/terms") return { route: "terms" };
  const company = /^\/company\/([a-z0-9][a-z0-9-]{0,80})$/.exec(path);
  if (company) return { route: "company", param: company[1] };
  const posting = /^\/posting\/(\d{1,15})$/.exec(path);
  if (posting) return { route: "posting", param: posting[1] };
  return { route: "not-found" };
}

export const TITLES: Record<Route, string> = {
  home: "tl;da — Job Market Index",
  company: "Company · tl;da",
  posting: "Posting · tl;da",
  explore: "Market · tl;da",
  leaderboards: "Companies · tl;da",
  pay: "Pay check · tl;da",
  fit: "Find postings for your stack · tl;da",
  about: "Method · tl;da",
  privacy: "Privacy policy · tl;da",
  terms: "Terms of use · tl;da",
  "not-found": "Page not found · tl;da",
};
