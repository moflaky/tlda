# Careers fixtures

Real responses from the vendors' official, public, no-auth job-board list endpoints, fetched on
2026-12-07 (one request each) and trimmed to the first 5 jobs with long description fields removed.
Tests never hit the network; these are served through an injected fetch.

| File                   | Source URL                                             |
| ---------------------- | ------------------------------------------------------ |
| greenhouse-stripe.json | https://boards-api.greenhouse.io/v1/boards/stripe/jobs |
| lever-palantir.json    | https://api.lever.co/v0/postings/palantir?mode=json    |
| ashby-ramp.json        | https://api.ashbyhq.com/posting-api/job-board/ramp     |

Shape notes: Greenhouse `{ jobs: [{ id (number), title, location: { name }, absolute_url, ... }], meta }`
(absolute_url can be the company's own domain); Lever returns a bare array
`[{ id (uuid), text, hostedUrl, applyUrl, categories: { location, allLocations } }]` and only with
`?mode=json`; Ashby `{ jobs: [{ id (uuid), title, location, jobUrl, applyUrl, isListed }] }`.
