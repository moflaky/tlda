# tl;da (too long; didn't apply)

**A free site that shows what job boards leave out.** Before you apply, see how long a job has been up, whether it was
reposted and what it pays.

**[Try it at tlda.app →](https://tlda.app)** About 1,000 companies and 50,000 open jobs, checked daily.

[![tl;da: know the job before you apply](docs/images/banner.png)](https://tlda.app)

## What you can do

- **Look up a company:** how long its jobs stay open, what it reposts, and whether it's hiring or slowing down
- **Find jobs for your stack:** pick your skills and see which open jobs ask for them, and what else they want
- **Check pay:** what postings list for your role and state, and where your offer lands
- **See the market:** trends by role and location, and companies ranked five ways

| Home                                  | Find jobs for your stack                                               |
| ------------------------------------- | ---------------------------------------------------------------------- |
| ![Home page](docs/images/home.png)    | ![Open jobs matching React, TypeScript and Node.js](docs/images/stack-fit.png) |
| **Company page**                      | **Pay check**                                                          |
| ![A company's open roles](docs/images/company.png) | ![Posted pay for a role in one state](docs/images/pay.png) |

It reports what was observed ("open 143 days, reposted 4 times") and leaves the conclusions to you. No accounts, ads
or cookies, and no AI: skills and pay are read with plain rules.

## How it works

A Cloudflare Worker reads each company's public job board on Greenhouse, Lever or Ashby once a day, compares it with
what was there before, and records only what changed.

```mermaid
flowchart LR
  cron([Hourly cron]) --> queue[[Queue<br/>one message per board]]
  queue --> crawler[Crawler<br/>fetch, compare, record]
  boards[(Greenhouse<br/>Lever · Ashby)] --> crawler
  crawler --> db[(D1 database)]
  nightly([Nightly cron]) --> rollup[Daily summaries<br/>and skills index]
  db <--> rollup
  db --> api[Read API<br/>cached at the edge]
  api --> site[React site]
```

## Built to run on a free plan

The whole thing fits Cloudflare's free plan, and those limits shaped the design:

| Limit                           | What it led to                                                                                  |
| ------------------------------- | ----------------------------------------------------------------------------------------------- |
| 10 ms of CPU per run            | Each run crawls one board. Boards over 250 postings are split across several runs.              |
| 100,000 database writes a day   | An unchanged posting costs no write. New companies load on a daily write budget.                |
| 5 million database reads a day  | Pages read nightly summaries. Rewriting the SQL cut the nightly job from 3.4M to 1.5M reads.    |
| What if reads run out anyway?   | Most pages keep working from answers saved at the last deploy.                                   |

The measurements are in [LIMITS.md](docs/pivot/LIMITS.md).

## Keeping the data honest

- **A failed crawl never closes a job.** A posting must be missing from two successful checks in a row.
- **Jobs already open when tracking began** use the job board's own date and are labeled that way.
- **A repost** is a new listing with the same company, title and location as one that closed in the last 90 days.

## Stack

| Part     | Tools                                                                        |
| -------- | ---------------------------------------------------------------------------- |
| Backend  | TypeScript, Cloudflare Workers, Queues, Cron Triggers, D1 (SQLite), Hono     |
| Frontend | React, Vite, Tailwind, hand-built SVG charts                                 |
| Shared   | Zod schemas and types used by both sides                                     |
| Testing  | Vitest, Playwright, axe accessibility checks in light and dark mode          |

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
pnpm --filter api seed:synthetic   # add sample postings (about 2 minutes)
pnpm --filter api dev              # http://localhost:8787
```

The sample data doesn't include skills, so "Find jobs for your stack" stays empty locally.

Run the checks with `pnpm -r typecheck && pnpm -r test && pnpm lint && pnpm e2e`. Tests use recorded job boards and
never call the real ones. Before the first `e2e` run, install the browser:
`pnpm --filter site exec playwright install chromium`.

The images above come from `pnpm --filter site screenshots` and `pnpm --filter site banner`.

## More

[Product spec](docs/pivot/INDEX-SPEC.md) · [Design system](docs/DESIGN.md) · [Deploying](DEPLOY.md) ·
[How companies are found](scripts/discover/README.md)
