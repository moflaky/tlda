# tl;da: a job market index

**[tlda.app](https://tlda.app)** tracks tech job postings over time and shows what job boards leave out.

Look up a company before you apply and see:

- **How long its jobs stay posted**, and which ones have been up for a year or more
- **Which roles were taken down and posted again**
- **What it pays**, by role, when postings list a range
- **Whether it's hiring or slowing down**

![Home page: company search and the postings open the longest](docs/images/home.png)

![Leaderboards: companies whose postings stay open the longest](docs/images/leaderboards.png)

It's free, with no accounts, ads or cookies. It reports what was observed ("open 143 days, reposted 4 times")
and leaves the conclusions to you.

## How it works

Once a day, a Cloudflare Worker reads each company's public job board on Greenhouse, Lever or Ashby, compares it with
what was there before, and records only what changed.

```mermaid
flowchart LR
  cron([Hourly cron]) --> queue[[Queue<br/>one message per company]]
  queue --> crawler[Crawler<br/>fetch, compare, record]
  boards[(Greenhouse<br/>Lever · Ashby)] --> crawler
  crawler --> db[(D1 database)]
  nightly([Nightly cron]) --> rollup[Daily summaries]
  db <--> rollup
  db --> api[Read API<br/>cached at the edge]
  api --> site[React site]
```

## Built to run for $0

Everything fits Cloudflare's free plan, and those limits shaped the design:

| Limit | What it led to |
|---|---|
| 10 ms of CPU per run | Each run crawls one board. Boards over 250 postings are split across several runs. |
| 100,000 database writes a day | An unchanged posting costs no write. New companies load on a daily write budget. |
| 5 million database reads a day | Pages read nightly summaries instead of scanning every posting. |

The measurements behind this are in [LIMITS.md](docs/pivot/LIMITS.md).

## Keeping the data honest

- **A failed crawl never closes a job.** A posting must be missing from two successful checks in a row.
- **Jobs already open when tracking began** use the job board's own date and are labeled that way.
- **A repost** is a new listing with the same company, title and location as one that closed in the last 90 days.

## Stack

| | |
|---|---|
| Backend | TypeScript, Cloudflare Workers, Queues, Cron Triggers, D1 (SQLite), Hono |
| Frontend | React, Vite, Tailwind, hand-built SVG charts |
| Shared | Zod schemas used by both the API and the site's tests |
| Testing | Vitest, Playwright, axe accessibility checks in light and dark mode |

```
apps/api          crawler, nightly summaries and read API
apps/site         the website
packages/shared   API contracts and constants
packages/ui       design tokens
data/             the list of tracked companies
scripts/discover  finds new companies to track
```

## Run it locally

You need Node 22+ and pnpm 9. No Cloudflare account is required.

```sh
pnpm install
pnpm --filter api db:migrate       # create the local database
pnpm --filter api seed:load        # load the company list
pnpm --filter api seed:synthetic   # fill it with sample postings
pnpm --filter api dev              # http://localhost:8787
```

Run the checks with `pnpm -r typecheck && pnpm -r test && pnpm lint && pnpm e2e`. Tests use recorded job boards and
never touch the network.

## More

[Product spec](docs/pivot/INDEX-SPEC.md) · [Design system](docs/DESIGN.md) · [Deploying](DEPLOY.md) ·
[How companies are found](scripts/discover/README.md) · [Progress log](docs/PROGRESS.md)
