import type { Salary } from "@tlda/shared";

const dateFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const shortFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const stampFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});
const intFmt = new Intl.NumberFormat("en-US");

/** `2026-12-10` or a full ISO timestamp to "Dec 10, 2026" (UTC). Anything unparsable comes back as given. */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = Date.parse(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return Number.isNaN(t) ? iso : dateFmt.format(t);
}

/** "Dec 10" for chart axes. */
export function fmtShortDate(iso: string): string {
  const t = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(t) ? iso : shortFmt.format(t);
}

export const fmtInt = (n: number): string => intFmt.format(n);

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${fmtInt(n)} ${n === 1 ? one : many}`;
}

/** "45 days", "1 day", or a dash when unknown. */
export function fmtDays(n: number | null | undefined): string {
  return n === null || n === undefined ? "—" : plural(Math.round(n), "day");
}

/** Signed difference with a real minus sign: "+12", "−8", "0". */
export function fmtNet(n: number): string {
  if (n > 0) return `+${fmtInt(n)}`;
  if (n < 0) return `−${fmtInt(-n)}`;
  return "0";
}

export function fmtPct(n: number | null | undefined): string {
  return n === null || n === undefined ? "—" : `${Math.round(n)}%`;
}

/** Minor units (cents) to "$120K". Compact so a range fits a table cell. */
export function fmtMoney(minor: number, currency: string | null = "USD"): string {
  const code = currency && /^[A-Z]{3}$/.test(currency) ? currency : "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      notation: "compact",
      minimumFractionDigits: 0,
      maximumFractionDigits: 1,
    }).format(minor / 100);
  } catch {
    return `$${intFmt.format(Math.round(minor / 100))}`;
  }
}

/** "$120K–$150K", one end when only one is known, or null. Values are per year. */
export function fmtPay(salary: Salary | null | undefined): string | null {
  if (!salary || (salary.min === null && salary.max === null)) return null;
  const lo = salary.min === null ? null : fmtMoney(salary.min, salary.currency);
  const hi = salary.max === null ? null : fmtMoney(salary.max, salary.currency);
  if (lo && hi) return lo === hi ? lo : `${lo}–${hi}`;
  return (lo ?? hi) as string;
}

/**
 * "5 minutes ago", "3 hours ago", "2 days ago"; a date after a week. `now` is injectable so tests
 * and screenshots are stable. A time in the future reads as "just now".
 */
export function fmtAgo(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const mins = Math.floor((now - t) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${plural(mins, "minute")} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${plural(hours, "hour")} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${plural(days, "day")} ago`;
  return fmtDate(iso);
}

/**
 * "20m", "2h", "3d" for a feed time next to a title; a short date after a week. `now` is injectable.
 * A time in the future reads as "now".
 */
export function fmtAgoShort(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const mins = Math.floor((now - t) / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days}d` : fmtShortDate(iso);
}

/** "Dec 13, 3:05 PM UTC" for an as-of stamp. */
export function fmtStamp(iso: string): string {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso : `${stampFmt.format(t)} UTC`;
}

/** The ATS name as the vendor spells it. */
export const ATS_NAMES: Record<string, string> = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
};
