/**
 * Stable key for "the same job" across URL variants. LinkedIn search panes carry the job in
 * `currentJobId`; other boards keep it in the path (plus `gh_jid` for Greenhouse embeds).
 */
export function jobKey(rawUrl: string): string {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return rawUrl;
  }
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  if (host === "linkedin.com") {
    const id =
      /\/jobs\/view\/(?:[^/]*-)?(\d+)/.exec(u.pathname)?.[1] ?? u.searchParams.get("currentJobId");
    if (id) return `linkedin:${id}`;
  }
  const keep = ["gh_jid", "jk", "vjk"].flatMap((p) => {
    const v = u.searchParams.get(p);
    return v ? [`${p}=${v}`] : [];
  });
  const path = u.pathname.replace(/\/+$/, "").toLowerCase();
  return `${host}${path}${keep.length ? `?${keep.join("&")}` : ""}`;
}
