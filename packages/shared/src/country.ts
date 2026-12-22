/**
 * Remote country classifier (R7). Reads a free-text location and says whether it places the posting
 * in the United States, somewhere else, or nowhere in particular.
 * "us" means the US is included. Pure: no clock, no network.
 * It does not touch location normalization (`normalize.ts`), which repost matching depends on.
 */

export type RemoteCountry = "us" | "other" | "unstated";

/** Two-letter US state codes that are not also common English words, matched in uppercase only. */
const US_CODES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DC", "FL", "GA", "KS", "KY", "LA", "MD", "MA", "MI",
  "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "PA", "RI", "SC",
  "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
];
/**
 * Codes that are also English words (IN, OR, ME, OK, HI) or a common word in a sentence (ID).
 * They count only right after a comma, as in "Portland, OR" or "Boise, ID".
 */
const COMMA_ONLY_CODES = ["IN", "OR", "ME", "OK", "HI", "ID"];

/** Lowercase phrases that place a location in the United States. Matched on whole words. */
const US_PHRASES = [
  "united states", "united state", "united states of america", "usa", "us", "puerto rico",
  "alabama", "alaska", "arizona", "arkansas", "california", "colorado", "connecticut", "delaware",
  "florida", "hawaii", "idaho", "illinois", "indiana", "iowa", "kansas", "kentucky", "louisiana",
  "maine", "maryland", "massachusetts", "michigan", "minnesota", "mississippi", "missouri",
  "montana", "nebraska", "nevada", "new hampshire", "new jersey", "new mexico", "new york",
  "north carolina", "north dakota", "ohio", "oklahoma", "oregon", "pennsylvania", "rhode island",
  "south carolina", "south dakota", "tennessee", "texas", "utah", "vermont", "virginia",
  "west virginia", "wisconsin", "wyoming", "district of columbia", "washington dc", "washington d c", "dc",
  "nyc", "new york city", "manhattan", "brooklyn", "bay area", "silicon valley", "san francisco",
  "los angeles", "san diego", "san jose", "san antonio", "seattle", "chicago", "boston", "austin",
  "denver", "atlanta", "dallas", "houston", "miami", "philadelphia", "phoenix", "portland",
  "minneapolis", "detroit", "pittsburgh", "raleigh", "charlotte", "nashville", "salt lake city",
  "palo alto", "mountain view", "sunnyvale", "menlo park", "santa clara", "cupertino", "redmond",
  "bellevue", "oakland", "berkeley", "las vegas", "tampa", "orlando", "columbus", "cleveland",
  "cincinnati", "st louis", "kansas city", "indianapolis", "baltimore",
];

/** Lowercase phrases that place a location outside the United States. Regions that exclude the US count too. */
const OTHER_PHRASES = [
  "canada", "mexico", "mex", "honduras", "uruguay", "paraguay", "ecuador", "guatemala", "panama",
  "dominican republic", "south america", "turkiye", "north macedonia", "macedonia", "estonia", "latvia",
  "lithuania", "slovenia", "bosnia", "montenegro", "albania", "moldova", "belarus", "armenia",
  "azerbaijan", "kazakhstan", "cyprus", "malta", "qatar", "kuwait", "bahrain", "oman", "jordan", "lebanon",
  "ksa", "riyadh", "jeddah", "tunisia", "algeria", "ethiopia", "uganda", "rwanda", "phl",
  "islamabad", "lahore", "karachi", "istanbul", "tallinn", "vilnius", "riga",
  "brazil", "argentina", "colombia", "chile", "peru", "costa rica",
  "latin america", "latam", "europe", "european union", "eu", "emea", "apac", "asia", "asia pacific",
  "oceania", "uk", "united kingdom", "great britain", "britain", "england", "scotland", "wales",
  "northern ireland", "ireland", "germany", "france", "spain", "portugal", "italy", "netherlands",
  "holland", "belgium", "luxembourg", "switzerland", "austria", "sweden", "norway", "denmark",
  "finland", "iceland", "poland", "czech republic", "czechia", "slovakia", "hungary", "romania",
  "bulgaria", "greece", "croatia", "serbia", "ukraine", "russia", "turkey", "israel", "uae",
  "united arab emirates", "saudi arabia", "egypt", "nigeria", "kenya", "ghana", "morocco",
  "south africa", "india", "pakistan", "bangladesh", "sri lanka", "nepal", "china", "japan",
  "south korea", "korea", "taiwan", "hong kong", "singapore", "malaysia", "indonesia",
  "philippines", "vietnam", "thailand", "australia", "new zealand",
  "ontario", "quebec", "alberta", "british columbia",
  "london", "manchester", "edinburgh", "dublin", "berlin", "munich", "hamburg", "frankfurt",
  "paris", "amsterdam", "toronto", "vancouver", "montreal", "calgary", "ottawa", "waterloo",
  "madrid", "barcelona", "lisbon", "milan", "rome", "stockholm", "copenhagen", "oslo", "helsinki",
  "warsaw", "krakow", "prague", "vienna", "zurich", "geneva", "bangalore", "bengaluru", "mumbai",
  "delhi", "hyderabad", "pune", "chennai", "kolkata", "gurgaon", "noida", "sydney", "melbourne",
  "tokyo", "seoul", "tel aviv", "dubai", "sao paulo", "buenos aires", "mexico city", "bogota",
  "santiago", "lima", "cairo", "lagos", "nairobi", "johannesburg", "cape town", "kuala lumpur",
  "jakarta", "manila", "bangkok", "taipei", "shanghai", "beijing", "shenzhen", "tbilisi",
];

/**
 * Wide places that take in the United States. They count as US unless the same part also names somewhere else
 * ("Canada, North America"). A bare "Remote" is not here: it says nothing about where.
 */
const US_REGION_PHRASES = [
  "north america", "north south america", "north and south america", "namer", "nam", "amer", "americas",
  "the americas", "global", "globally", "worldwide", "world wide", "anywhere",
  "east coast", "west coast", "pst",
];

/** Ambiguous lowercase phrases: a US state and a country share the name. Count as US only when nothing else in the location says otherwise. */
const WEAK_US_PHRASES = ["georgia", "washington"];

function phraseRe(phrases: readonly string[]): RegExp {
  const alternatives = [...phrases].sort((a, b) => b.length - a.length).join("|");
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`, "gu");
}

const US_PHRASE_RE = phraseRe(US_PHRASES);
const OTHER_PHRASE_RE = phraseRe(OTHER_PHRASES);
const US_REGION_RE = phraseRe(US_REGION_PHRASES);
const WEAK_PHRASE_RE = phraseRe(WEAK_US_PHRASES);
const US_CODE_RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${US_CODES.join("|")})(?![\\p{L}\\p{N}])`, "gu");
const COMMA_CODE_RE = new RegExp(
  `(?<=,\\s*)(?:${COMMA_ONLY_CODES.join("|")})(?![\\p{L}\\p{N}])`,
  "gu",
);

interface PartHits {
  us: boolean;
  other: boolean;
  weakUs: boolean;
  usRegion: boolean;
}

/** Finds every match, records that it was seen, and blanks it out so later passes do not reuse it. */
function take(text: string, re: RegExp, seen: () => void): string {
  return text.replace(re, () => {
    seen();
    return " ";
  });
}

function classifyPart(raw: string): PartHits {
  const hits: PartHits = { us: false, other: false, weakUs: false, usRegion: false };
  // Codes are read before lowercasing, so they need uppercase in the source text.
  let text = raw.normalize("NFKD").replace(/\p{M}+/gu, "");
  text = take(text, US_CODE_RE, () => (hits.us = true));
  text = take(text, COMMA_CODE_RE, () => (hits.us = true));
  text = text
    .toLowerCase()
    .replace(/\bu\.s\.a\./g, "usa")
    .replace(/\bu\.s\./g, "us")
    .replace(/\bu\.k\./g, "uk")
    .replace(/\bd\.c\./g, "dc")
    .replace(/[^\p{L}\p{N}]+/gu, " ");
  text = ` ${text} `;
  // Order matters: "New Mexico" must be taken as a US state before "mexico" is looked at.
  text = take(text, US_PHRASE_RE, () => (hits.us = true));
  // Before the other places, so "North & South America" is not read as South America.
  text = take(text, US_REGION_RE, () => (hits.usRegion = true));
  text = take(text, OTHER_PHRASE_RE, () => (hits.other = true));
  take(text, WEAK_PHRASE_RE, () => (hits.weakUs = true));
  return hits;
}

/**
 * `Remote - US`, `Remote - TX`, `Remote - NYC or London`, `Austin, Texas` give `us`. `Remote (Canada)`,
 * `Remote - Germany`, `London, England` give `other`. A place that takes in the
 * US (`North America`, `Remote - Americas`, `Worldwide`) gives `us`. A bare `Remote` gives `unstated`. Locations split on `;` or `|` are read one by one: any `us` part makes the whole `us`,
 * then any `other` part makes it `other`.
 */
export function remoteCountry(location: string): RemoteCountry {
  const parts = location
    .split(/\s*[;|]\s*/)
    .filter((p) => p.trim() !== "")
    .map(classifyPart);
  if (parts.some((p) => p.us || (p.usRegion && !p.other))) return "us";
  if (parts.some((p) => p.other)) return "other";
  if (parts.some((p) => p.weakUs)) return "us";
  return "unstated";
}
