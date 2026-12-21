# SF-00: job-board terms for storing derived tags

Question: may a third party store derived data (skill tags, years asked) computed from posting descriptions, and show it publicly with a link back to the posting?

Date read: 2026-12-21. All three providers' API docs and terms were read directly (the first attempt could not reach Greenhouse or Lever). This is a reading of public pages, not legal advice.

| Provider | Answer | What the page says | URL |
|---|---|---|---|
| Lever Postings API | scraping expected; derived data silent | "These jobs may be scraped by third parties." | https://github.com/lever/postings-api |
| Greenhouse Job Board API | silent | Only the application endpoint needs a key. The docs describe building careers pages and do not mention third-party reuse. | https://docs.greenhouse.io/job-board.html |
| Ashby public job posting API | silent | The docs describe populating a careers page. `isListed: false` postings are for direct links only. | https://developers.ashbyhq.com/docs/public-job-posting-api |

No page we read forbids storing derived tags or showing them with a link back. None explicitly permits it either.

## Details

- **Lever terms of service** (updated 2023-08-25) are written for customers, but also say that "using the Lever website" is agreement. They bar direct competitors from accessing the services, and bar access only for benchmarking or competitive purposes. tl;da is not an applicant tracking system, so we do not read it as a direct competitor. https://www.lever.co/legal/terms-of-service
- **Lever robots.txt:** `api.lever.co` allows everything with `Crawl-delay: 1`. `jobs.lever.co` signals `search=yes, ai-train=no, use=reference`. We call only the API, do no AI training, and link back.
- **Greenhouse:** the Master Subscription Agreement binds customers and people acting for them. It includes a fair-use rule against excessive API use. The docs say requests may be rate limited. `boards-api.greenhouse.io/robots.txt` disallows only `/embed/`, which we do not call. https://www.greenhouse.com/master-subscription-agreement
- **Ashby:** the customer terms do not address the public endpoint; §5.1(d) bars customers from using the service to build a competing product. https://www.ashbyhq.com/terms

## How tl;da behaves

- Stores tags and years, never description text, and links each result to the original posting.
- Skips Ashby postings with `isListed: false` (`apps/api/src/crawl/ats.ts`).
- Generic User-Agent; backs off on 429 and 5xx.
- The local backfill starts Lever requests at least one second apart. The Worker's daily crawl has no shared pacing across Lever boards, so it can break the one-second delay. That crawl was live before stack fit.
- Requests go through GitHub issues, linked on the privacy page.

## Decision for Matthew

Ship on "not forbidden, not explicitly permitted", or ask Greenhouse and Ashby for a written answer first. SF-16 waits for this.
