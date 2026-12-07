/** Fictional posts for job-input tests. No real companies. */

const intro = `Northwind Freight builds routing software for regional trucking fleets. Our dispatch platform
plans about forty thousand deliveries a day and we are growing the team that keeps it fast, correct and calm
at three in the morning. You will join a small group of backend engineers who own the planner service end to
end, from the queue that receives orders to the solver that assigns them to drivers. We ship every day, we
review each other's code carefully, and we write down why we made a decision so the next person can
change it. We are remote friendly within the United States and meet in person twice a year in Columbus.`;

const responsibilities = `Responsibilities
Design and build services in TypeScript and Go that assign loads to drivers under real world constraints.
Own the reliability of the planner: define service level objectives, build dashboards and carry a fair share of
the on call rotation. Work with product and dispatchers to turn messy operational problems into clear
technical plans. Review code, mentor newer engineers and improve our test tooling. Profile slow queries in
Postgres and fix the underlying data model instead of adding another index. Write short design documents
before building anything that takes more than a week, and revisit them after launch to see what we learned.`;

const requirements = `Requirements
Five or more years of professional experience building backend systems that run in production. Strong
knowledge of relational databases, queues and caching. Comfort reading unfamiliar code and leaving it better
than you found it. Clear written communication. Experience with routing, scheduling or optimization problems is
a plus but not required. We value curiosity over a particular list of tools, and we will teach you the domain.
Qualifications such as a degree are welcome but we do not require one.`;

const benefits = `What we offer
A salary range of 150,000 to 185,000 US dollars depending on experience, equity, a health plan that covers
the whole family, a home office stipend and four weeks of paid time off. We hold a team retrospective every
Friday and we really do close the laptop afterwards.`;

const apply = `How to apply
Send us a short note about a system you are proud of and what you would change about it today. Apply through
this page and a person on the team will reply within a week.`;

export const REAL_POST = [intro, responsibilities, requirements, benefits, apply].join("\n\n");

const EXTRA_PARAGRAPH = `Our planner team also runs a quarterly game day where we deliberately break the
solver, the queue and the database replica to learn how the system behaves, and we publish what we found to
the whole company. Bring an appetite for incident review and a willingness to say I do not know yet.`;

/** Same post with one additional paragraph. */
export const REAL_POST_PLUS_PARAGRAPH = [
  intro,
  responsibilities,
  EXTRA_PARAGRAPH,
  requirements,
  benefits,
  apply,
].join("\n\n");

/** A different role, nothing like the post above. */
export const UNRELATED_POST =
  `Harbor Lane Dental is hiring a registered dental hygienist for our two clinics in Tacoma.
Responsibilities include cleaning and polishing, taking radiographs, charting periodontal conditions and
educating patients about home care. You will work four days a week with a chairside assistant and a warm,
experienced front desk. Requirements: an active Washington state license, current CPR certification and at
least two years of experience in a general practice. We pay 52 to 60 dollars an hour, cover your continuing
education and close for every federal holiday. Qualifications beyond the license are a bonus, including
experience with laser therapy or pediatric patients. Our patients are mostly families who have been with the
practice for years, so gentle chairside manner matters more than speed. To apply, send your license number and
a short note about why you like this work. We interview within a week, and a working interview day is paid.
${"Patients arrive early and leave smiling, which is the whole job in one sentence. ".repeat(4)}`.trim();

/** A blog article: long enough, but no job-post vocabulary. */
export const BLOG_ARTICLE = `Why I stopped optimizing my morning routine

Last winter I spent three months trying to perfect the first two hours of my day. I tracked my sleep, timed my
coffee, tested cold showers and kept a journal about all of it. The results were strange. The more I measured,
the worse I felt, and the journal began to read like a quarterly report on a company that was losing money.
What finally helped was boring. I went for a walk without my phone, ate breakfast at the table and let the
day start when it started. This essay is about that change, and about the quiet pressure to treat every hour as
a project. I do not think productivity is bad. I think it is a tool, and tools should be put down. Below are
five small things I do now instead, and one thing I gave up entirely.

${"The first thing is to leave the house before checking messages, which sounds trivial and is surprisingly hard. ".repeat(6)}
`;

export const JSON_LD_POST = `<script type="application/ld+json">{"@context":"https://schema.org","@type":"JobPosting","title":"Line Cook"}</script>
${"Harbor Lane Bistro is hiring a line cook for dinner service on the waterfront. ".repeat(10)}`;
