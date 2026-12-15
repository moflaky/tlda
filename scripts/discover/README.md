# Board discovery tool

Manual, re-runnable tool that grows `data/companies.json`. It is not part of the Worker and is never run by tests or cron.
Intermediate files live in `scripts/discover/out/` (gitignored: candidates, validation cache, name/domain caches).

## Run order (Node 22, no dependencies)

```
node scripts/discover/cdx.mjs [--only lever] [CRAWL_ID ...]   # 1. candidate tokens from the Common Crawl URL index
node scripts/discover/validate.mjs [--max 3000] [--ats lever]   # 2. one GET per candidate against the public ATS list API
node scripts/discover/select.mjs                                # 3. dry run: drop reasons, sizes, largest boards
node scripts/discover/domains.mjs                               # 3b. look up own domains for boards that need one
node scripts/discover/select.mjs --write                        # 4. add the picks to data/companies.json
```

`select.mjs` writes `out/need-domain.json`; run `domains.mjs` and then `select.mjs` again until it stops listing new ones.

## Sources (and nothing else)

- Common Crawl CDX index (`index.commoncrawl.org/<crawl>-index`) for `boards.greenhouse.io/*`, `job-boards.greenhouse.io/*`,
  `jobs.lever.co/*`, `jobs.ashbyhq.com/*`. Only the index is queried; archived pages are never fetched.
- Public ATS list endpoints: `boards-api.greenhouse.io/v1/boards/<t>/jobs`, `api.lever.co/v0/postings/<t>?mode=json`,
  `api.ashbyhq.com/posting-api/job-board/<t>`. Selected Greenhouse boards get one extra GET of `/v1/boards/<t>` for the company name.
- Domains come from posting-URL hosts, else from a hostname mentioned in the board's own posting text whose name matches the
  token (`domains.mjs`, one more GET of the same public list endpoint). Company websites are never contacted.

## Politeness

- User-Agent `tlda-discovery/1.0`, no contact details.
- CDX: strictly sequential, 3 s pause between pages, exponential backoff on 429/5xx/504.
- ATS: concurrency 4, 250-300 ms pause per worker, exponential backoff (honours Retry-After) on 429/5xx.
- Results are cached in `out/*.jsonl`; re-runs never refetch. Cap of about 3,000 candidates per live run.

## Selection rules

At least 10 open postings; at least 40% of sampled titles are tech/go-to-market roles; at least 30% of sampled locations are
US or Remote; agency/staffing/aggregator/VC/test-like tokens are dropped; one board per company (same domain or token,
larger board kept); companies already in the file are skipped; a domain is required (schema). Existing entries are never changed.

## Audit: does a board belong to the listed company?

```
node scripts/discover/audit.mjs [--only slug,slug] [--below 60] [--offline]
```

A board token is first come, first served, so `neon` on Lever is a Brazilian bank and not the Postgres company. The audit
reads every board in `data/companies.json` once (public list endpoint, at most 4 requests/s) and scores 0-100 how well it
fits the listed domain: postings hosted on it, postings that mention it, another domain with the same name that is mentioned
more, the Greenhouse board name, the language. A matching name counts little, because a namesake has it too.

- Responses are cached in `out/audit/`; delete a file to fetch that board again. Full evidence: `out/audit.json`.
- It never edits `companies.json`. A low score means "read this one": most are right and just never print their domain,
  or moved to a new one. Run it after `select.mjs --write` and read the `intro` line of everything below 40.
- What a correction needs in production is in `DEPLOY.md` section 2.
