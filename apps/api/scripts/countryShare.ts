/**
 * THROWAWAY spike (SF-01): `pnpm --filter api exec tsx scripts/countryShare.ts <remote-locs.json>`
 * Input: the JSON from a read-only remote query
 *   SELECT location_raw AS loc, COUNT(*) AS n FROM postings
 *   WHERE closed_at IS NULL AND remote=1 GROUP BY location_raw
 * Classifies each location with a STAND-IN rule (the real `remoteCountry` is SF-07) and prints shares.
 * The numbers are an estimate.
 */
import { readFileSync } from "node:fs";

type Country = "us" | "other" | "unstated";

const US_STATE_CODES = new Set(
  "al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc".split(
    " ",
  ),
);
const US_WORDS =
  /\b(united states|u\.s\.a?\.?|usa|america|alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|san francisco|seattle|austin|boston|chicago|denver|atlanta|los angeles|nyc|bay area|portland|miami|dallas|houston|san diego|san jose|palo alto|mountain view|menlo park|sunnyvale|redwood city|philadelphia|pittsburgh|phoenix|raleigh|salt lake city)\b/;
const OTHER_WORDS =
  /\b(canada|canadian|toronto|vancouver|montreal|ontario|british columbia|quebec|alberta|united kingdom|uk|england|london|scotland|wales|ireland|dublin|germany|berlin|munich|france|paris|spain|madrid|barcelona|portugal|lisbon|netherlands|amsterdam|belgium|brussels|switzerland|zurich|austria|vienna|italy|milan|rome|poland|warsaw|krakow|sweden|stockholm|norway|oslo|denmark|copenhagen|finland|helsinki|czech|prague|romania|bucharest|hungary|budapest|greece|bulgaria|serbia|croatia|estonia|latvia|lithuania|ukraine|turkey|israel|tel aviv|india|bangalore|bengaluru|hyderabad|mumbai|pune|delhi|gurgaon|chennai|singapore|japan|tokyo|korea|seoul|china|beijing|shanghai|hong kong|taiwan|australia|sydney|melbourne|new zealand|auckland|brazil|sao paulo|são paulo|mexico|argentina|buenos aires|colombia|bogota|chile|peru|costa rica|philippines|manila|indonesia|jakarta|vietnam|thailand|malaysia|pakistan|egypt|nigeria|lagos|kenya|nairobi|south africa|uae|dubai|emea|apac|latam|europe|european|eu|asia|africa|dach|nordics|benelux)\b/;

function classifyOne(part: string): Country {
  const s = part.toLowerCase();
  const us =
    /(?:^|[^a-z])u\.s\.(?:a\.)?(?![a-z])/.test(s) ||
    US_WORDS.test(s) ||
    /\bus\b/.test(s) ||
    (/(?:^|[\s,(-])([a-z]{2})\)?$/.test(s) &&
      US_STATE_CODES.has(/([a-z]{2})\)?$/.exec(s)![1]!) &&
      /,|-|\(/.test(s));
  const other = OTHER_WORDS.test(s);
  if (us) return "us";
  if (other) return "other";
  return "unstated";
}

/** Several locations: any US one makes it us; else any other-country one makes it other; else unstated. */
function classify(loc: string | null): Country {
  if (!loc) return "unstated";
  const parts = loc.split(/;|\|| \/ |\band\b/i);
  const r = parts.map(classifyOne);
  if (r.includes("us")) return "us";
  if (r.includes("other")) return "other";
  return "unstated";
}

const file = process.argv[2];
if (!file) throw new Error("usage: countryShare.ts <remote-locs.json>");
const rows = JSON.parse(readFileSync(file, "utf8"))[0].results as {
  loc: string | null;
  n: number;
}[];
const totals: Record<Country, number> = { us: 0, other: 0, unstated: 0 };
const unstated: { loc: string | null; n: number }[] = [];
for (const r of rows) {
  const c = classify(r.loc);
  totals[c] += r.n;
  if (c === "unstated") unstated.push(r);
}
const all = totals.us + totals.other + totals.unstated;
const pct = (n: number) => `${((100 * n) / all).toFixed(1)}%`;
console.log(`open remote postings ${all}, distinct location strings ${rows.length}`);
for (const k of ["us", "other", "unstated"] as const)
  console.log(`${k}: ${totals[k]} (${pct(totals[k])})`);
console.log("top unstated strings:");
for (const u of unstated.slice(0, 15)) console.log(`  ${u.n}  ${u.loc}`);
