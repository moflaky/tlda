import { useMemo, useState } from "react";
import type { FitSort, SkillSlug } from "@tlda/shared";
import { fitResults } from "../sharedValues";
import { FitResultCard } from "../components/fit/FitResultCard";
import { SkillPicker } from "../components/fit/SkillPicker";
import { Chips, Empty, ErrorState, Loading, PageHead, SelectField } from "../components/ui";
import {
  FIT_EXAMPLE,
  fitQuery,
  loosenHints,
  MAX_MIN,
  PAGE_SIZE,
  parseFitSearch,
  SORTS,
  type FitSearch,
} from "../fit";
import { useFitIndex } from "../fitIndex";
import { fmtDate, fmtInt, plural } from "../format";
import { navigate, useLocation, useTitle } from "../nav";
import { countNew, isNew, keyValue, startVisit } from "../newSince";

export default function Fit() {
  const { search } = useLocation();
  const s = parseFitSearch(search);
  useTitle("Find jobs for your stack · tl;da");
  const hasSkills = s.skills.length > 0;
  // Read once per mount, on load (spec R9). Nothing is sent to the server.
  const [since] = useState(() =>
    startVisit(keyValue("localStorage"), keyValue("sessionStorage"), Date.now()),
  );
  const index = useFitIndex(hasSkills, s.remote);
  const go = (next: Omit<FitSearch, "unknown">) => navigate(`/fit${fitQuery(next)}`, true);
  const set = (patch: Partial<Omit<FitSearch, "unknown">>) => go({ ...s, ...patch });
  const toggle = (slug: SkillSlug) =>
    set({
      skills: s.skills.includes(slug) ? s.skills.filter((k) => k !== slug) : [...s.skills, slug],
    });

  return (
    <>
      <PageHead
        coral
        title="Find jobs for your stack"
        sub="Pick the skills you have. We list open postings that ask for them, and what else they ask for."
      />
      <div className="w pt-6">
        <form onSubmit={(e) => e.preventDefault()} aria-label="Search" className="fit-form">
          <SkillPicker chosen={s.skills} onToggle={toggle} />
          {s.unknown.length > 0 && (
            <p className="notice" role="status">
              We ignored {plural(s.unknown.length, "skill")} we do not recognise:{" "}
              {s.unknown.join(", ")}.
            </p>
          )}
          <div className="filters">
            <div className="row">
              <SelectField
                id="fit-min"
                label="Minimum skills in common"
                value={String(s.min)}
                onChange={(v) => set({ min: Number(v) })}
              >
                {Array.from({ length: MAX_MIN }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    At least {n}
                  </option>
                ))}
              </SelectField>
              <Chips
                label="Remote"
                value={s.remote ? "on" : "off"}
                onChange={(v) => set({ remote: v === "on" })}
                items={[
                  { value: "off", label: "Any location" },
                  { value: "on", label: "Remote only" },
                ]}
              />
              {s.remote && (
                <Chips
                  label="Country"
                  value={s.country}
                  onChange={(country) => set({ country })}
                  items={[
                    { value: "any", label: "Any country" },
                    { value: "us", label: "United States" },
                  ]}
                />
              )}
            </div>
          </div>
        </form>
      </div>
      {/* .sec and .w both set padding, so they cannot share an element. */}
      <div className="sec tight">
        <div className="w pt-8">
          {!hasSkills ? (
            <Empty
              title="No skills yet"
              action={
                <a href={FIT_EXAMPLE} className="btn outline mt-4">
                  Try an example search
                </a>
              }
            >
              Search for a skill above and add it. Postings that ask for it will show here.
            </Empty>
          ) : index.status === "loading" ? (
            <Loading className="h-[calc(var(--tl-space-8)*8)]" label="Loading postings" />
          ) : index.status === "error" ? (
            <ErrorState failure={index.failure} retry={index.retry} />
          ) : (
            <Results
              search={s}
              index={index.index}
              since={since}
              onSort={(sort) => set({ sort })}
            />
          )}
        </div>
      </div>
    </>
  );
}

function Results({
  search: s,
  index,
  since,
  onSort,
}: {
  search: FitSearch;
  index: Extract<ReturnType<typeof useFitIndex>, { status: "ok" }>["index"];
  /** Previous visit in ms. Null on a first visit: nothing is marked new. */
  since: number | null;
  onSort: (sort: FitSort) => void;
}) {
  const [shown, setShown] = useState(PAGE_SIZE);
  const mine = useMemo(() => new Set<SkillSlug>(s.skills), [s.skills]);
  const results = useMemo(
    () =>
      fitResults(index.entries, mine, {
        min: s.min,
        remote: s.remote,
        // Country applies only with "remote only" on (spec R7).
        country: s.remote ? s.country : "any",
        mode: index.manifest.mode,
        sort: s.sort,
      }),
    [index, mine, s.min, s.remote, s.country, s.sort],
  );
  const now = useMemo(() => Date.now(), []);
  const threshold = Math.min(s.min, s.skills.length);
  const mentions = index.manifest.mode === "mentions";
  const fresh = useMemo(() => countNew(results, since), [results, since]);
  const count = `${fmtInt(results.length)} open ${results.length === 1 ? "posting" : "postings"} with at least ${fmtInt(threshold)} of your ${threshold === 1 ? "skill" : "skills"}`;

  return (
    <section aria-labelledby="fit-results-h">
      <h2 id="fit-results-h" className="fit-h">
        Results
      </h2>
      <p role="status" className="fit-count">
        {results.length === 0 ? "No open postings match." : `${count}.`}
      </p>
      {since !== null && (
        <p className="fit-help">
          {fresh === 0
            ? "Nothing new since your last visit."
            : `${fmtInt(fresh)} new ${fresh === 1 ? "posting" : "postings"} since your last visit.`}
        </p>
      )}
      <p className="fit-help">
        Index built {fmtDate(index.manifest.builtAt)}.
        {mentions &&
          " Skills are matched as mentions: we do not tell what a posting asks for from nice to have in this index."}
      </p>
      {results.length === 0 ? (
        <Empty title="No open postings match">
          {loosenHints(s).join(" ") || "Try other skills."}
        </Empty>
      ) : (
        <>
          <div className="mt-4">
            <SelectField
              id="fit-sort"
              label="Sort by"
              value={s.sort}
              onChange={(v) => onSort(v as FitSort)}
            >
              {SORTS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectField>
            {s.sort === "pay" && (
              <p className="fit-help mt-2">
                Sorted by the top of the listed range. US dollars come first, then other currencies,
                then postings that list no pay.
              </p>
            )}
          </div>
          <ul className="pgrid fit-list" aria-label="Matching postings">
            {results.slice(0, shown).map((r) => (
              <FitResultCard
                key={r.entry.i}
                result={r}
                company={index.companyOf.get(r.entry)}
                now={now}
                isNew={isNew(r.entry, since)}
                showCountryNote={s.remote && s.country === "us"}
                mode={index.manifest.mode}
              />
            ))}
          </ul>
          {results.length > shown && (
            <div className="mt-6">
              <button
                type="button"
                className="btn outline"
                onClick={() => setShown(shown + PAGE_SIZE)}
              >
                Show more ({fmtInt(results.length - shown)} left)
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
