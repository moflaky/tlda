/**
 * Plain facts a posting states besides skills: clearance, sponsorship, on-call and so on. Fixed rules, one sentence
 * at a time, tuned to stay quiet when unsure. Each says what the posting says, never what the law or company allows.
 */
import { splitSentences } from "./skillMatch";

export const JOB_FACTS = [
  "clearance",
  "uscitizen",
  "nosponsor",
  "sponsor",
  "oncall",
  "degree",
] as const;
export type JobFact = (typeof JOB_FACTS)[number];

const CLEARANCE =
  /\b(?:security clearance|ts\/sci|top secret|secret(?:-level)? clearance|(?:active|obtain|hold|maintain|eligib\w+ for)[^.]{0,40}\bclearance)\b/i;
const NO_CLEARANCE = /\b(?:no|not|without|isn't|doesn't)\b[^.]{0,40}\bclearance\b|\bclearance\b[^.]{0,20}\bnot (?:required|needed)/i;
/** "Clearance preferred", "may be required": worth nothing as a fact. */
const HEDGED =
  /\bprefer|\bencourag|\bmay\b|\bif (?:required|applicable|needed)\b|\bto the extent\b|\bnice to have\b|\ba plus\b|\bbonus\b|\bwill be listed\b|\bdesired\b/i;
const US_CITIZEN =
  /\b(?:must be|be an?|requires?|required|only|limited to|restricted to|need to be|proof of)\b[^.]{0,60}\bu\.?s\.? (?:citizen(?:s|ship)?|persons?)\b|\bu\.?s\.? (?:citizen(?:s|ship)?|persons?)\b[^.]{0,40}\b(?:required|only|is a must|requirement)\b/i;
const VISA = /\bvisa|\bimmigration|\bwork (?:authori[sz]ation|permit)|\bemployment[- ]based|\bh-?1b\b/i;
const SPONSOR = /\bsponsor(?:s|ed|ing|ship)?\b/i;
const NO_SPONSOR =
  /\b(?:not|unable|cannot|can't|don't|won't|no|without(?: the need for)?)\b[^.]{0,70}\bsponsor|\bsponsorship\b[^.]{0,40}\b(?:not|unavailable)\b/i;
const YES_SPONSOR =
  /\bwe (?:do |can |will |are able to |are happy to |also )?sponsor\b|\bsponsorship (?:is |may be )?(?:available|offered|provided|possible)\b|\b(?:offer|provide)s? (?:visa|immigration)[^.]{0,20}sponsorship\b/i;
const ON_CALL = /\bon[- ]call\b/i;
const NO_ON_CALL = /\bno\b[^.]{0,15}\bon[- ]call\b|\bon[- ]call (?:chaplain|nurse|physician|doctor|clinician)/i;
const DEGREE =
  /\b(?:bachelor(?:'|’)?s?|master(?:'|’)?s?|b\.?s\.?c?|m\.?s\.?c?|ph\.?d\.?)\b[^.\n]{0,60}\b(?:degree|in (?:computer|electrical|software|engineering|a (?:related|technical|relevant)|mathematics|statistics|physics|data|information))\b|\bdegree in\b/i;
const DEGREE_OPTIONAL =
  /\bequivalent\b[^.]{0,40}\bexperience\b|\bexperience\b[^.]{0,20}\bequivalent\b|\bin lieu of\b|\bor (?:relevant |related |comparable )?(?:work |practical |professional |industry )?experience\b|\bprefer|\bnice to have\b|\ba plus\b|\bbonus\b|\bdesired\b|\bnot required\b|\bno degree\b|\bideally\b|\bwelcome\b|\bor an? (?:\w+ )?degree\b/i;

/** The facts a posting states, in the order of `JOB_FACTS`. */
export function extractJobFacts(text: string): JobFact[] {
  const found = new Set<JobFact>();
  let optionalDegree = false;
  for (const line of splitSentences(text)) {
    if (CLEARANCE.test(line) && !NO_CLEARANCE.test(line) && !HEDGED.test(line)) found.add("clearance");
    if (US_CITIZEN.test(line) && !HEDGED.test(line)) found.add("uscitizen");
    if (SPONSOR.test(line) && VISA.test(line) && !/\bmay\b/i.test(line)) {
      if (NO_SPONSOR.test(line)) found.add("nosponsor");
      else if (YES_SPONSOR.test(line)) found.add("sponsor");
    }
    if (ON_CALL.test(line) && !NO_ON_CALL.test(line)) found.add("oncall");
    if (DEGREE.test(line)) {
      if (DEGREE_OPTIONAL.test(line)) optionalDegree = true;
      else found.add("degree");
    }
  }
  // Two opposite statements, or a degree that experience can replace: say nothing.
  if (found.has("nosponsor") && found.has("sponsor")) {
    found.delete("nosponsor");
    found.delete("sponsor");
  }
  if (optionalDegree) found.delete("degree");
  return JOB_FACTS.filter((f) => found.has(f));
}
