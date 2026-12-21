# SF-00: job-board terms for storing derived tags

Question: may a third party store derived data (skill tags, years asked) computed from posting descriptions, and show it publicly with a link back to the posting?

Date read: 2026-12-21. Several primary pages did not resolve from the sandbox (DNS `ENOTFOUND`), so some answers rest on search snippets and secondary sources. Those are marked.

| Provider | Answer | Governing clause (quote) | URL | Date read |
|---|---|---|---|---|
| Greenhouse Job Board API | unclear | Not found. Developer docs unreachable (`developers.greenhouse.io` and `docs.greenhouse.io` did not resolve). The Greenhouse legal pages found by search cover customer and user agreements, not API use. | https://developers.greenhouse.io/job-board.html (not fetched) | 2026-12-21 |
| Lever Postings API | unclear | Not found. Docs at github.com/lever/postings-api unreachable; lever.co unreachable. Secondhand only: "all job postings in the published state are publicly viewable" (quoted by a third-party Apify page). A third-party page quotes Lever's ToS (updated 2023-08-25) as barring direct competitors from accessing its services. | https://github.com/lever/postings-api (not fetched); https://www.lever.co/terms-of-service/ (not fetched) | 2026-12-21 |
| Ashby public job posting API | unclear (leans silent) | Docs (fetched): "you can use this data to populate it" (permitted use, careers page); `isListed` false: "should only be available via direct link." Customer terms (fetched) do not address the public endpoint; §5.1(d) bars customers from using the Service "to build a competitive product." | https://developers.ashbyhq.com/docs/public-job-posting-api ; https://www.ashbyhq.com/terms | 2026-12-21 |

Notes per provider:

- **Greenhouse:** Nothing read answers the question. Every snippet was a third-party scraper or a customer-facing agreement. Treat as unknown until the developer page is read directly.
- **Lever:** Same gap. The only usable hint is the competitor restriction, which is secondhand and concerns competitors, not tag storage.
- **Ashby:** The docs describe one permitted use (populating your own careers page) and say nothing about derived data or third-party display. `isListed: false` postings must not be shown publicly, so the site must filter on it. The ToS is for paying customers and does not clearly bind a third party reading a public endpoint.

## Decisions for Matthew

1. **Greenhouse, Lever and Ashby are all "unclear".** None gives an explicit yes. Decide whether to ship on an "unclear" reading, or first obtain a written answer from each provider (support or API contact).
2. **Greenhouse:** read `developers.greenhouse.io/job-board` (and any linked terms) yourself and confirm whether derived data and public display with a link back are allowed. This ticket could not reach it.
3. **Lever:** read `github.com/lever/postings-api` and Lever's current terms of service yourself. Confirm whether storing and displaying derived data is permitted for non-competitors.
4. **Ashby:** confirm you will hide `isListed: false` postings from any public page and from tag output. Decide whether storing derived tags is acceptable without an explicit grant.
5. **Mitigation to consider:** show tags as our own analysis with a link to the original posting, store only short derived fields (tags, years) and no description text, and honour removal requests. This is a choice for you, not a legal conclusion.

## Release gate

**Release cannot proceed on this evidence:** all three providers are "unclear", so SF-16 waits for Matthew's decision.
