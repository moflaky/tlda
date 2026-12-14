/**
 * Pure normalizers for postings. No clock, no randomness.
 * `normalizeTitle` and `normalizeLocation` produce the keys the repost check compares.
 */

const TITLE_ABBREVIATIONS: Record<string, string> = { sr: "senior", jr: "junior" };

/** Lowercase, strip diacritics. */
function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase();
}

/** `R12345`, `req-4410`, `JR1234`, `job_889`: a requisition prefix and digits, standing alone. */
const REQ_TOKEN = /^(?:r|req|rq|jr|job|id|requisition)[-_]?\d{3,}$/;
/** A trailing code after a separator: `- R12345`, `| 2024-117`, `– ENG-4410`. At least 3 digits, no spaces. */
const TRAILING_CODE = /\s+[-–—|:]\s*[a-z]{0,6}[-_]?\d{3,}[a-z0-9_-]*$/;

/**
 * Title key for matching the same role under a new id: lowercase, diacritics folded, bracketed
 * text and requisition codes removed, punctuation and whitespace collapsed, sr/jr expanded.
 * "Sr. Software Engineer (Remote) - R12345" and "Senior Software Engineer" give the same key.
 */
export function normalizeTitle(title: string): string {
  let s = fold(title)
    .replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, " ")
    .replace(/#\s*[\w-]+/g, " ")
    .trim();
  // The separator regexes need the code to be the last thing in the string.
  s = s.replace(TRAILING_CODE, "");
  return s
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !REQ_TOKEN.test(w))
    .map((w) => TITLE_ABBREVIATIONS[w] ?? w)
    .join(" ");
}

/* ───────────── Locations ───────────── */

const US_STATES: Record<string, string> = {
  alabama: "AL",
  alaska: "AK",
  arizona: "AZ",
  arkansas: "AR",
  california: "CA",
  colorado: "CO",
  connecticut: "CT",
  delaware: "DE",
  "district of columbia": "DC",
  florida: "FL",
  georgia: "GA",
  hawaii: "HI",
  idaho: "ID",
  illinois: "IL",
  indiana: "IN",
  iowa: "IA",
  kansas: "KS",
  kentucky: "KY",
  louisiana: "LA",
  maine: "ME",
  maryland: "MD",
  massachusetts: "MA",
  michigan: "MI",
  minnesota: "MN",
  mississippi: "MS",
  missouri: "MO",
  montana: "MT",
  nebraska: "NE",
  nevada: "NV",
  "new hampshire": "NH",
  "new jersey": "NJ",
  "new mexico": "NM",
  "new york": "NY",
  "north carolina": "NC",
  "north dakota": "ND",
  ohio: "OH",
  oklahoma: "OK",
  oregon: "OR",
  pennsylvania: "PA",
  "rhode island": "RI",
  "south carolina": "SC",
  "south dakota": "SD",
  tennessee: "TN",
  texas: "TX",
  utah: "UT",
  vermont: "VT",
  virginia: "VA",
  washington: "WA",
  "west virginia": "WV",
  wisconsin: "WI",
  wyoming: "WY",
};
const STATE_CODES = new Set(Object.values(US_STATES));

export interface NormalizedLocation {
  /** `remote`, `city, st` for a US location, else the lowercased trimmed text. Parts sorted when several. */
  norm: string;
  remote: boolean;
  /** Lowercase; only when exactly one US `city, st` location was recognized. */
  city: string | null;
  /** Two-letter code, uppercase. */
  state: string | null;
}

const COUNTRY_TAIL = /,?\s+(?:united states(?: of america)?|usa|u\.s\.a?\.?|us)$/;
const REMOTE_WORD =
  /\b(?:fully[- ]|100%[- ])?(?:remote(?:ly)?(?:[- ]first)?|work from home|wfh)\b/g;
/** Words that say where a remote role is open, not which city it is in. */
const REGION_FILLER =
  /\b(?:united states(?: of america)?|usa|u\.s\.a?\.?|us|north america|americas|worldwide|global(?:ly)?|anywhere|nationwide|hybrid|within|in|or|and|the|only|east|west|central|time|zone|est|pst|cst|mst)\b/g;

function stateOf(token: string): string | null {
  const t = token.trim().replace(/\./g, "");
  if (t.length === 2 && STATE_CODES.has(t.toUpperCase())) return t.toUpperCase();
  return US_STATES[t] ?? null;
}

function cityState(s: string): { city: string; state: string } | null {
  const noCountry = s.replace(COUNTRY_TAIL, "");
  const m = /^(.+?),\s*([a-z. ]{2,})$/.exec(noCountry);
  if (!m) return null;
  const state = stateOf(m[2]!);
  const city = m[1]!.trim();
  return state && city ? { city, state } : null;
}

interface Part {
  norm: string;
  remote: boolean;
  city: string | null;
  state: string | null;
}

function parsePart(raw: string): Part {
  const lower = fold(raw)
    .replace(/\((?:hq|headquarters|hybrid|on-?site|in-office)\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const isRemote = /\b(?:remote|work from home|wfh)\b/.test(lower);
  if (isRemote) {
    const rest = lower
      .replace(REMOTE_WORD, " ")
      .replace(REGION_FILLER, " ")
      .replace(/[()\-–—,:/]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!rest) return { norm: "remote", remote: true, city: null, state: null };
    const st = stateOf(rest);
    if (st) return { norm: "remote", remote: true, city: null, state: st };
    const cs = cityState(rest.replace(/\s+([a-z]{2})$/, ", $1"));
    if (cs) return { norm: `${cs.city}, ${cs.state.toLowerCase()}`, remote: true, ...cs };
    return { norm: rest, remote: true, city: null, state: null };
  }
  const cs = cityState(lower);
  if (cs) return { norm: `${cs.city}, ${cs.state.toLowerCase()}`, remote: false, ...cs };
  return { norm: lower, remote: false, city: null, state: null };
}

/**
 * `Remote - US`, `Remote (Canada)`, `remote` all give `remote`. `San Francisco, California, United States`
 * gives `san francisco, ca`. Several locations (split on `;` or `|`) are normalized one by one, de-duplicated
 * and sorted, so the same set in a different order is equal. Anything else is the lowercased text.
 */
export function normalizeLocation(raw: string): NormalizedLocation {
  const parts = raw
    .split(/\s*[;|]\s*/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(parsePart);
  if (parts.length === 0) return { norm: "", remote: false, city: null, state: null };
  const norms = [...new Set(parts.map((p) => p.norm))].sort();
  const remote = parts.some((p) => p.remote);
  const single = norms.length === 1 ? parts[0]! : null;
  return {
    norm: norms.join("; "),
    remote,
    city: single?.city ?? null,
    state: single?.state ?? null,
  };
}
