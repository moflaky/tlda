import { useMemo, useState } from "react";
import type { SkillSlug } from "@tlda/shared";
import { fitResults } from "../sharedValues";
import { FitResultCard } from "../components/fit/FitResultCard";
import { SkillPicker } from "../components/fit/SkillPicker";
import { Empty, ErrorState, FilterBar, FilterSelect, Loading, PageHead } from "../components/ui";
import {
  FIT_EXAMPLE,
  fitQuery,
  loosenHints,
  minChoices,
  PAGE_SIZE,
  parseFitSearch,
  SORTS,
  type FitSearch,
} from "../fit";
import { useFitIndex } from "../fitIndex";
import { fmtDate, fmtInt, plural } from "../format";
import { navigate, useLocation, useTitle } from "../nav";
import { countNew, isNew, keyValue, startVisit } from "../newSince";

/** Remote and country as the one choice they make: country only counts with remote on (spec R7). */
const WHERE = [
  { value: "any", label: "Anywhere" },
  { value: "remote", label: "Remote" },
  { value: "remote-us", label: "Remote, US" },
] as const;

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
        title="Find jobs for your stack"
        sub="Pick your skills. See which open postings ask for them, and what else they ask for."
      >
        <form onSubmit={(e) => e.preventDefault()} aria-label="Search" className="fit-form">
          <SkillPicker chosen={s.skills} onToggle={toggle} />
        </form>
      </PageHead>
      <div className="w">
        <FilterBar label="Filters">
          {/* With one skill picked there is nothing to choose: every result has it. */}
          {s.skills.length > 1 && (
            <FilterSelect
              label="Skills in common"
              value={String(Math.min(s.min, s.skills.length))}
              onChange={(v) => set({ min: Number(v) })}
              items={minChoices(s.skills.length)}
            />
          )}
          <FilterSelect
            label="Where"
            value={!s.remote ? "any" : s.country === "us" ? "remote-us" : "remote"}
            onChange={(v) =>
              set({ remote: v !== "any", country: v === "remote-us" ? "us" : "any" })
            }
            items={WHERE}
          />
          <FilterSelect
            label="Sort by"
            wide
            value={s.sort}
            onChange={(sort) => set({ sort })}
            items={SORTS}
          />
        </FilterBar>
        {s.unknown.length > 0 && (
          <p className="notice mt-6" role="status">
            We ignored {plural(s.unknown.length, "skill")} we do not recognise:{" "}
            {s.unknown.join(", ")}.
          </p>
        )}
      </div>
      {/* .sec and .w both set padding, so they cannot share an element. */}
      <div className="sec tight">
        <div className="w pt-6">
          {!hasSkills ? (
            <Empty
              title="No skills yet"
              action={
                <a href={FIT_EXAMPLE} className="btn mt-4">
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
            <Results search={s} index={index.index} since={since} />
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
}: {
  search: FitSearch;
  index: Extract<ReturnType<typeof useFitIndex>, { status: "ok" }>["index"];
  /** Previous visit in ms. Null on a first visit: nothing is marked new. */
  since: number | null;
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
  const count = `${fmtInt(results.length)} open ${results.length === 1 ? "posting" : "postings"} with at least ${fmtInt(threshold)} of your skills`;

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
      {mentions && (
        <p className="fit-help">
          Skills are matched as mentions: we do not tell what a posting asks for from nice to have
          in this index.
        </p>
      )}
      {results.length === 0 ? (
        <div className="mt-4">
          <Empty title="No open postings match">
            {loosenHints(s).join(" ") || "Try other skills."}
          </Empty>
        </div>
      ) : (
        <>
          {s.sort === "pay" && (
            <p className="fit-help">
              Sorted by the top of the listed range. US dollars come first, then other currencies,
              then postings that list no pay.
            </p>
          )}
          <ul className="fit-list" aria-label="Matching postings">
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
                className="btn hollow"
                onClick={() => setShown(shown + PAGE_SIZE)}
              >
                Show more ({fmtInt(results.length - shown)} left)
              </button>
            </div>
          )}
        </>
      )}
      <p className="fit-help mt-6">Index built {fmtDate(index.manifest.builtAt)}.</p>
    </section>
  );
}
