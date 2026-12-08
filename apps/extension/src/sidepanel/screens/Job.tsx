import { useEffect } from "react";
import { Button, Card, daysSince, UsageMeter } from "../../ui";
import { brandHeader, daysLeft } from "../parts/brand";
import { FollowUps } from "../parts/FollowUps";
import { Banner, Label, Shell } from "../parts/Shell";
import { useActions, useApp } from "../useApp";

const SOURCE: Record<string, string> = {
  linkedin: "LINKEDIN",
  indeed: "INDEED",
  greenhouse: "GREENHOUSE",
  lever: "LEVER",
  ashby: "ASHBY",
  workday: "WORKDAY",
  jsonld: "THIS PAGE",
  readability: "THIS PAGE",
};

/** Screen 4: job detected / no job on this page / already decoded. */
export function Job() {
  const app = useActions();
  const s = useApp((x) => x);
  const { job, resume, me, banner, alreadyDecodedId, recent } = s;
  useEffect(() => {
    if (!job) void app.loadRecent();
  }, [app, job]);

  const words = job ? job.text.split(/\s+/).filter(Boolean).length : 0;
  const posted = job?.meta.postedAt ? daysSince(job.meta.postedAt, new Date()) : null;
  const pass = me?.user.plan === "pass";

  return (
    <Shell
      header={brandHeader(s, app)}
      footer={
        me ? (
          <UsageMeter
            used={me.usage.used}
            limit={me.usage.limit}
            caption={
              pass
                ? `Pass · ${daysLeft(me.user.passExpiresAt, new Date()) ?? 0} days left · ${me.usage.used} of ${me.usage.limit} today`
                : undefined
            }
            {...(pass ? {} : { onGetPass: () => app.getPass("meter") })}
          />
        ) : undefined
      }
    >
      {banner ? <Banner message={banner.message} onDismiss={() => app.dismissBanner()} /> : null}
      <FollowUps />
      {job ? (
        <>
          <Label>{`DETECTED ON ${SOURCE[job.source] ?? "THIS PAGE"}`}</Label>
          <Card className="flex flex-col gap-1">
            <h2 className="font-display text-lg font-bold text-ink">{job.title}</h2>
            <p className="font-ui text-sm text-ink-2">
              {[job.company, job.location].filter(Boolean).join(" · ")}
            </p>
            <p className="font-ui text-xs text-graphite">
              {`${words.toLocaleString("en-US")} words${posted === null ? "" : ` · posted ${posted} day${posted === 1 ? "" : "s"} ago`}`}
            </p>
          </Card>
          <p className="font-ui text-sm text-ink-2">
            {resume ? (
              <>
                Comparing against{" "}
                <b className="text-ink">{resume.fileName ?? "your pasted resume"}</b>
              </>
            ) : (
              <>
                No resume: you&rsquo;ll get the decode without a fit score.{" "}
                <button
                  type="button"
                  onClick={() => app.openResume(true)}
                  className="min-h-touch rounded-control font-semibold text-match focus-visible:outline-none focus-visible:shadow-focus"
                >
                  Add one
                </button>
              </>
            )}
          </p>
          {alreadyDecodedId ? (
            <>
              <Button size="hero" onClick={() => void app.openDecode(alreadyDecodedId)}>
                View decode
              </Button>
              <Button variant="ghost" onClick={() => void app.startDecode({ redecode: true })}>
                Re-decode
              </Button>
            </>
          ) : (
            <Button variant="highlight" size="hero" onClick={() => void app.startDecode()}>
              Decode this job
            </Button>
          )}
        </>
      ) : (
        <>
          <Card className="flex flex-col gap-2">
            <h2 className="font-display text-md font-semibold text-ink">No job on this page</h2>
            <p className="font-ui text-sm text-ink-2">
              Open a job post on LinkedIn, Indeed, Greenhouse, Lever, Ashby or Workday, or press
              Alt+Shift+D on any page.
            </p>
          </Card>
          {recent.length > 0 ? (
            <div className="flex flex-col gap-2">
              <Label>Recent decodes</Label>
              <ul className="flex flex-col gap-2">
                {recent.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => void app.openDecode(r.id)}
                      className="flex min-h-touch w-full flex-col rounded-card border border-rule bg-card p-3 text-left font-ui focus-visible:outline-none focus-visible:shadow-focus"
                    >
                      <span className="text-sm font-semibold text-ink">{r.title}</span>
                      <span className="text-xs text-graphite">
                        {r.company ?? "Unknown company"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
    </Shell>
  );
}
