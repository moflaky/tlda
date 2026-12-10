/** Boilerplate stripper. Never removes requirement / qualification lines. Caps at 12k chars. */
import { LIMITS } from "@tlda/shared";

export const MAX_CHARS = 12_000;

const KEEP_HEADING =
  /^(requirements?|qualifications?|(minimum|basic|preferred|required) (qualifications?|requirements?)|what (you['’]?ll|you will) (do|bring|need|own)|what we['’]re looking for|who you are|you (have|bring)|must[- ]haves?|nice[- ]to[- ]haves?|responsibilities|key responsibilities|the role|about the (role|job|position|team)|the job|skills|experience|in this role)\b/i;

const DROP_HEADING: { kind: string; re: RegExp }[] = [
  {
    kind: "benefits",
    re: /^(benefits|perks|perks (&|and) benefits|what we offer|what['’]s in it for you|why (join|work (at|with)) .+|compensation (&|and) benefits|total rewards|our benefits|life at .+)\b/i,
  },
  {
    kind: "about",
    re: /^(about (us|the company|[A-Z][\w.&' -]{1,40}(inc\.?|llc|labs|co\.?|corp\.?)?)|who we are|our (mission|story|values|culture)|company overview)\b/i,
  },
  {
    kind: "eeo",
    re: /^(equal (employment )?opportunity|eeo|diversity|diversity,? equity|our commitment to diversity)\b/i,
  },
  {
    kind: "apply",
    re: /^(how to apply|application (process|instructions)|to apply|interview process|our hiring process)\b/i,
  },
  {
    kind: "cookies",
    re: /^(cookies?|we use cookies|privacy (notice|policy)|cookie (settings|preferences))\b/i,
  },
];

const EEO_LINE =
  /equal (employment )?opportunity|\bEEO\b|does not discriminate|do not discriminate|regardless of (race|sex|gender|color|religion)|race, color, religion|reasonable accommodations?|affirmative action|protected (veteran|class)/i;
const COOKIE_LINE =
  /\bcookies?\b.*\b(accept|consent|policy|preferences|settings|use)\b|\b(accept|manage|reject) (all )?cookies\b|privacy (policy|notice).*(cookies|consent)/i;
const APPLY_LINE =
  /^(to apply|how to apply|please (submit|send|apply|attach|include|upload)|interested\?|apply (now|today|by|online|through|via|at)|click (the )?(apply|here)|submit your (resume|cv|application)|send (your )?(resume|cv)|applications? (are|will be) (reviewed|accepted)|we review applications)/i;
const BENEFIT_LINE =
  /^[-•*]\s*(health|medical|dental|vision|401\(?k\)?|pto|paid (time off|vacation|parental)|unlimited (pto|vacation)|stock|equity|gym|wellness|free lunch|commuter|learning (stipend|budget)|parental leave|life insurance|flexible (hours|schedule)|remote[- ]friendly|company[- ]paid)/i;

/** Lines that state what the candidate needs. Always survive. */
const REQUIREMENT_LINE =
  /\b\d+\+?\s*(-\s*\d+\s*)?(years?|yrs)\b|\b(must|required|requirement|qualification|proficien\w*|fluen\w*|bachelor|master|degree|b\.?s\.?|ph\.?d|experience (with|in|using|building|of)|knowledge of|familiar(ity)? with|ability to|expertise|hands-on|strong (understanding|background|skills))\b|\b(nice to have|preferred|minimum|you have|you['’]?ve)\b/i;

function isHeading(line: string): boolean {
  return (
    line.length <= 70 && !/^[-•*]/.test(line) && !/[.!?]$/.test(line) && /^[A-Z0-9]/.test(line)
  );
}

function pass(input: string, light: boolean): string {
  const lines = input
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/[ \t\xa0]+/g, " ").trim())
    .map((l) => l.replace(/^[•▪●◦·]\s*/, "- "));

  const out: string[] = [];
  let dropping: string | null = null;
  let inReq = false;

  for (const line of lines) {
    if (line === "") {
      if (out.length && out[out.length - 1] !== "") out.push("");
      continue;
    }
    if (isHeading(line)) {
      const head = line.replace(/:$/, "");
      if (KEEP_HEADING.test(head)) {
        dropping = null;
        inReq =
          /(requirement|qualification|must|nice|skills|experience|you (have|bring)|looking for|who you are|bring|need)/i.test(
            head,
          );
        out.push(line);
        continue;
      }
      const d = DROP_HEADING.find(
        (x) => x.re.test(head) && (!light || x.kind === "eeo" || x.kind === "cookies"),
      );
      if (d) {
        dropping = d.kind;
        inReq = false;
        continue;
      }
      // unknown heading: a new section, kept; ends any drop.
      dropping = null;
      inReq = false;
      out.push(line);
      continue;
    }
    const protectedLine = REQUIREMENT_LINE.test(line);
    if (dropping && !protectedLine) continue;
    if (dropping && protectedLine && !inReq) {
      // a requirement-shaped line inside a dropped section ends it only if it is not a benefit.
      if (BENEFIT_LINE.test(line) || (dropping === "eeo" && EEO_LINE.test(line))) continue;
      dropping = null;
    }
    if (/equal opportunity employer|is an equal opportunity/i.test(line)) continue;
    if (!inReq && !protectedLine) {
      if (EEO_LINE.test(line) || COOKIE_LINE.test(line)) continue;
      if (!light && (APPLY_LINE.test(line) || BENEFIT_LINE.test(line))) continue;
    } else if (!protectedLine && COOKIE_LINE.test(line)) continue;
    out.push(line);
  }

  let text = out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length > MAX_CHARS) {
    const cut = text.slice(0, MAX_CHARS);
    const para = cut.lastIndexOf("\n");
    text = (para > MAX_CHARS * 0.8 ? cut.slice(0, para) : cut).trim();
  }
  return text;
}

/**
 * Full clean, with a safeguard: if it removes over 70% of a post that was long enough, or over 50% while
 * leaving less than the minimum job text, an over-eager heading rule probably swallowed the description,
 * so fall back to light cleaning (EEO + cookie only).
 */
export function clean(input: string): string {
  const full = pass(input, false);
  const rawLen = input.trim().length;
  const removed = 1 - full.length / Math.max(rawLen, 1);
  const tooLittle = removed > 0.7 || (full.length < LIMITS.jobTextMinChars && removed > 0.5);
  if (rawLen >= LIMITS.jobTextMinChars && tooLittle) {
    const light = pass(input, true);
    if (light.length > full.length) return light;
  }
  return full;
}
