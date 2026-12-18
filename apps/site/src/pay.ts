import { fmtMoney } from "./format";
import { wholePct } from "./share";

/**
 * Words for what a board says about pay. Three different facts, never mixed up:
 *   unchecked  none of its open postings has been looked at for pay yet (we know nothing)
 *   none       postings were checked and none lists a range (the board doesn't list pay)
 *   some       some checked postings list a range
 * `partial` is true while some postings are still unchecked, so the other two cannot be claimed for the
 * whole board. Never "fake", "real" or "outline": only what was observed.
 */
export type PayKind = "unchecked" | "none" | "some";

export interface PayStatus {
  kind: PayKind;
  /** Share of the checked postings that list a range, 0 to 100. Null when nothing is checked. */
  pct: number | null;
  /** Some postings are not checked yet. */
  partial: boolean;
}

/**
 * @param pct share of the checked postings listing pay (the daily figure; null when none is checked)
 * @param unchecked how many known postings are not checked yet (0 when unknown)
 */
export function payStatus(pct: number | null | undefined, unchecked = 0): PayStatus {
  const partial = unchecked > 0;
  if (pct === null || pct === undefined || !Number.isFinite(pct))
    return { kind: "unchecked", pct: null, partial };
  return { kind: pct <= 0 ? "none" : "some", pct: Math.max(0, pct), partial };
}

/** "1%" to "99%"; 0 and 100 only when exact. */
export const fmtShare = (pct: number): string => `${wholePct(pct)}%`;

/** One plain sentence for the page: what the board says about pay, and how much of it we checked. */
export function payHeadline(s: PayStatus, company: string): string {
  const more = s.partial ? " Some roles are not checked yet." : "";
  switch (s.kind) {
    case "unchecked":
      return "Pay not checked yet.";
    case "none":
      return s.partial
        ? "No pay found in the roles checked so far. Some roles are not checked yet."
        : `${company}'s board doesn't list pay.`;
    case "some":
      return `${fmtShare(s.pct ?? 0)} of the roles checked list pay.${more}`;
  }
}

/** The big figure and its label for a key-facts tile. */
export function payFact(s: PayStatus): { value: string; label: string } {
  switch (s.kind) {
    case "unchecked":
      return { value: "—", label: "pay not checked yet" };
    case "none":
      return s.partial
        ? { value: "None yet", label: "list pay, of those checked" }
        : { value: "None", label: "listed on the board" };
    case "some":
      return { value: fmtShare(s.pct ?? 0), label: "list pay, of those checked" };
  }
}

/** The tag on one posting. A posting is "not listed" only when its pay was checked. */
export function postingPayTag(
  range: string | null,
  checked: boolean,
  closed: boolean,
): { text: string; listed: boolean } {
  if (range) return { text: range, listed: true };
  if (checked) return { text: "not listed", listed: false };
  return { text: closed ? "not checked" : "not checked yet", listed: false };
}

/* ───────────── the offer check on the pay page ───────────── */

export type OfferPlace = "below" | "lower" | "upper" | "above";

/** Where an offer (whole dollars per year) sits against the posted range. Percentiles are minor units. */
export function offerPlace(offer: number, p25: number, p50: number, p75: number): OfferPlace {
  const o = offer * 100;
  if (o < p25) return "below";
  if (o > p75) return "above";
  return o < p50 ? "lower" : "upper";
}

/** What the place means, as an observation. */
export function offerWords(place: OfferPlace): string {
  switch (place) {
    case "below":
      return "Below the middle half of posted ranges.";
    case "lower":
    case "upper":
      return "Inside the middle half of posted ranges.";
    case "above":
      return "Above the middle half of posted ranges.";
  }
}

/** "$12K under the middle", "$3K over the middle", or "at the middle". */
export function offerGap(offer: number, p50: number): string {
  const diff = offer * 100 - p50;
  if (diff === 0) return "at the middle";
  return `${fmtMoney(Math.abs(diff))} ${diff < 0 ? "under" : "over"} the middle`;
}

/**
 * Read what a person typed as a yearly figure in whole dollars. "165", "165k" and "165,000" all mean
 * $165,000. Returns null when there is no number.
 */
export function parseOffer(text: string): number | null {
  const m = /^\s*\$?\s*([\d,]+(?:\.\d+)?)\s*([kK])?\s*$/.exec(text);
  if (!m) return null;
  const n = Number(m[1]!.replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  const dollars = m[2] || n < 1000 ? n * 1000 : n;
  return Math.round(Math.min(dollars, 10_000_000));
}

/** "165,000". */
export const fmtOffer = (dollars: number): string => new Intl.NumberFormat("en-US").format(dollars);

/**
 * The slider's scale in whole dollars: the middle half with room either side, to the nearest $1,000.
 * `at` maps a dollar figure to 0-100 on that scale.
 */
export function offerScale(p25: number, p75: number) {
  const width = p75 - p25 || p75 * 0.1 || 100_000;
  const lo = Math.max(0, Math.floor((p25 - width * 1.2) / 100_000) * 1000);
  const hi = Math.ceil((p75 + width * 1.2) / 100_000) * 1000;
  const span = hi - lo || 1;
  const at = (dollars: number) => Math.min(100, Math.max(0, ((dollars - lo) / span) * 100));
  return { min: lo, max: hi, at };
}
