/**
 * Mock public job-board APIs. Served at `{ATS_BASE_URL_OVERRIDE}/{provider}{real path}`.
 * A board that is not listed answers 404 (the Worker treats that as "no such board").
 */
interface GhJob {
  id: number;
  title: string;
  location: string;
}

const GREENHOUSE_BOARDS: Record<string, GhJob[]> = {
  // Lists the job a LinkedIn post applies to: careers check -> found_open.
  brightwellfreight: [
    { id: 7100001, title: "Senior Backend Engineer", location: "Austin, TX" },
    { id: 7100002, title: "Site Reliability Engineer", location: "Austin, TX" },
  ],
  // Lists other jobs only: the post's apply link points at 7200009, which is absent -> not_found.
  ghostlysystems: [
    { id: 7200001, title: "Office Manager", location: "New York, NY" },
    { id: 7200002, title: "Account Executive", location: "New York, NY" },
  ],
};

export function greenhouseBoard(token: string): unknown | null {
  const jobs = GREENHOUSE_BOARDS[token];
  if (!jobs) return null;
  return {
    jobs: jobs.map((j) => ({
      id: j.id,
      title: j.title,
      location: { name: j.location },
      absolute_url: `https://boards.greenhouse.io/${token}/jobs/${j.id}`,
    })),
    meta: { total: jobs.length },
  };
}

/** Lever and Ashby boards exist so the override layout is exercised; none of the flows need a hit. */
export function leverBoard(token: string): unknown | null {
  if (token !== "levercorp") return null;
  return [
    {
      id: "6ed76ce8-4156-4b60-b120-403538bd66cd",
      text: "Operations Lead",
      hostedUrl: "https://jobs.lever.co/levercorp/6ed76ce8-4156-4b60-b120-403538bd66cd",
      categories: { location: "Remote", allLocations: ["Remote"] },
    },
  ];
}

export function ashbyBoard(token: string): unknown | null {
  if (token !== "ashbycorp") return null;
  return {
    jobs: [
      {
        id: "3c1d0000-0000-4000-8000-000000000006",
        title: "Frontend Engineer",
        location: "Remote",
        jobUrl: "https://jobs.ashbyhq.com/ashbycorp/3c1d0000-0000-4000-8000-000000000006",
        isListed: true,
      },
    ],
  };
}
