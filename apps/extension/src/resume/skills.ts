/**
 * Local (on-device) extraction of title, years of experience and skills from resume text.
 * No network, no logging: resume text never leaves the device except inside a decode request.
 */

/**
 * "Canonical|alias|alias". Prefix "!" = ambiguous word (Go, C, R, ...): matched case-sensitively and
 * only when set off by list delimiters (comma, slash, bullet, line edge...), so prose such as
 * "a good team" or "Go to market" never matches. Prefix "=" = case-sensitive but otherwise normal.
 */
const SKILL_DEFS: readonly string[] = [
  // languages
  "JavaScript|JS|ECMAScript|ES6",
  "TypeScript|TS",
  "Python|Python3",
  "Java",
  "!Go|Golang",
  "Rust",
  "C++|CPP",
  "C#|CSharp",
  "!C",
  "!R",
  "=Swift",
  "Kotlin",
  "Ruby",
  "PHP",
  "Scala",
  "Elixir",
  "Erlang",
  "Haskell",
  "Clojure",
  "Dart",
  "Lua",
  "Perl",
  "=Julia",
  "MATLAB",
  "Objective-C",
  "Bash|Shell scripting",
  "PowerShell",
  "SQL",
  "HTML|HTML5",
  "CSS|CSS3",
  "Sass|SCSS",
  "Solidity",
  "COBOL",
  // frontend
  "React|React.js|ReactJS",
  "Next.js|NextJS",
  "Vue|Vue.js|VueJS",
  "Nuxt",
  "Angular|AngularJS",
  "Svelte|SvelteKit",
  "Redux",
  "Zustand",
  "jQuery",
  "Tailwind CSS|Tailwind",
  "Bootstrap",
  "Webpack",
  "Vite",
  "Storybook",
  "React Native",
  "Flutter",
  "Electron",
  "GraphQL",
  "WebSockets|WebSocket",
  "Accessibility|WCAG|a11y",
  // backend
  "Node.js|NodeJS|Node JS",
  "=Express|Express.js|ExpressJS",
  "NestJS|Nest.js",
  "Django",
  "Flask",
  "FastAPI",
  "Spring Boot|Spring",
  "Ruby on Rails|Rails",
  ".NET|dotnet",
  "ASP.NET",
  "Laravel",
  "Phoenix",
  "gRPC",
  "REST|RESTful|REST APIs",
  "Microservices",
  "Hono",
  // data stores
  "PostgreSQL|Postgres",
  "MySQL",
  "SQLite",
  "SQL Server|MSSQL",
  "Oracle",
  "MongoDB|Mongo",
  "Redis",
  "Elasticsearch|OpenSearch",
  "DynamoDB",
  "Cassandra",
  "Snowflake",
  "BigQuery",
  "Redshift",
  "Kafka",
  "RabbitMQ",
  "Firebase",
  "Supabase",
  // cloud / devops
  "AWS|Amazon Web Services",
  "GCP|Google Cloud",
  "Azure",
  "Cloudflare",
  "Kubernetes|k8s",
  "Docker",
  "Terraform",
  "Ansible",
  "=Chef",
  "Helm",
  "Jenkins",
  "GitHub Actions",
  "GitLab CI",
  "CircleCI",
  "CI/CD|CICD",
  "Linux",
  "Nginx",
  "Prometheus",
  "Grafana",
  "Datadog",
  "OpenTelemetry",
  "Serverless",
  "Lambda",
  "Git",
  "GitHub",
  "GitLab",
  "Jira",
  "Confluence",
  // data / ML
  "Machine Learning|ML",
  "Deep Learning",
  "NLP|Natural Language Processing",
  "Computer Vision",
  "TensorFlow",
  "PyTorch",
  "scikit-learn|sklearn",
  "Pandas",
  "NumPy",
  "=Spark|Apache Spark|PySpark",
  "Hadoop",
  "Airflow",
  "dbt",
  "ETL",
  "Tableau",
  "Power BI|PowerBI",
  "Looker",
  "=Excel|Microsoft Excel",
  "Data Analysis",
  "Data Modeling",
  "Statistics",
  "A/B Testing|AB Testing",
  "LLM|LLMs|Large Language Models",
  "RAG",
  "OpenAI",
  "LangChain",
  "Hugging Face",
  // testing / practices
  "Jest",
  "Vitest",
  "Cypress",
  "Playwright",
  "Selenium",
  "Mocha",
  "Pytest",
  "JUnit",
  "TDD|Test-Driven Development",
  "Unit Testing",
  "Agile",
  "Scrum",
  "Kanban",
  "System Design",
  "Code Review",
  "OAuth",
  "JWT",
  "Security",
  "Penetration Testing",
  "SOC 2|SOC2",
  "Cybersecurity",
  // mobile / embedded
  "iOS",
  "Android",
  "SwiftUI",
  "Jetpack Compose",
  "Embedded Systems",
  "RTOS",
  "FPGA",
  // design / product
  "Figma",
  "Sketch",
  "Adobe Photoshop|Photoshop",
  "Illustrator",
  "UX Design|UX",
  "UI Design|UI",
  "User Research",
  "Prototyping",
  "Design Systems",
  "Product Management",
  "Roadmapping",
  "Product Strategy",
  "Stakeholder Management",
  // business
  "Salesforce",
  "HubSpot",
  "SEO",
  "SEM",
  "Google Analytics",
  "Content Marketing",
  "Email Marketing",
  "Copywriting",
  "Project Management",
  "Program Management",
  "PMP",
  "Six Sigma",
  "Lean",
  "Budgeting",
  "Forecasting",
  "Financial Modeling",
  "Accounting",
  "QuickBooks",
  "SAP",
  "Customer Success",
  "Account Management",
  "Recruiting",
  "Negotiation",
  "Public Speaking",
  "Technical Writing",
  "Mentoring",
  "Leadership",
  "Team Leadership",
  "Cross-functional Collaboration",
  "Supply Chain",
  "Logistics",
  "Zendesk",
  "Slack",
  "Notion",
];

interface SkillMatcher {
  name: string;
  re: RegExp;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const LEFT = String.raw`(?<![\p{L}\p{N}]|[\p{L}\p{N}]\.)`;
// Not followed by a letter/digit; also not by + or # unless the term itself ends with one (C vs C++/C#).
const right = (term: string) =>
  /[+#]$/.test(term) ? String.raw`(?![\p{L}\p{N}])` : String.raw`(?![\p{L}\p{N}+#])`;
// Ambiguous words: a delimiter (or line edge) on the left, and on the right.
const AMB_LEFT = String.raw`(?:^|(?<=[,;:/|•·()]\s*)|(?<=\band\s+))`;
const AMB_RIGHT = String.raw`(?=\s*(?:[,;/|•·()]|\.?\s*$))`;

function build(def: string): SkillMatcher {
  const ambiguous = def.startsWith("!");
  const caseSensitive = ambiguous || def.startsWith("=");
  const names = def.replace(/^[!=]/, "").split("|");
  const canonical = names[0]!;
  const flags = (caseSensitive ? "" : "i") + "mu";
  const alt = names
    .map((n) => {
      const isAmbiguous = ambiguous && n === canonical;
      return isAmbiguous ? `${AMB_LEFT}${esc(n)}${AMB_RIGHT}` : `${LEFT}${esc(n)}${right(n)}`;
    })
    .join("|");
  return { name: canonical, re: new RegExp(alt, flags) };
}

const MATCHERS = SKILL_DEFS.map(build);

/** Canonical skill names found in `text`, in first-appearance order, de-duplicated. */
export function extractSkills(text: string): string[] {
  const found: { name: string; at: number }[] = [];
  for (const m of MATCHERS) {
    const hit = m.re.exec(text);
    if (hit) found.push({ name: m.name, at: hit.index });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.name);
}

/** Years of experience: an explicit "N+ years" statement wins; otherwise the span of dated ranges. */
export function extractYears(text: string, now: Date): number | null {
  let best: number | null = null;
  for (const m of text.matchAll(
    /\b(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b(?:\s+of)?(?:\s+(?:professional|relevant|industry|work))?\s*(?:experience|exp)?/gi,
  )) {
    const n = Number(m[1]);
    const tail = m[0].toLowerCase();
    if (n > 0 && n <= 50 && /experience|exp/.test(tail)) best = Math.max(best ?? 0, n);
  }
  if (best !== null) return best;

  const thisYear = now.getUTCFullYear();
  let start = Infinity;
  let end = -Infinity;
  const range =
    /\b((?:19|20)\d{2})\s*(?:-|–|—|to)\s*((?:19|20)\d{2}|present|current|now|today)\b/gi;
  for (const m of text.matchAll(range)) {
    const a = Number(m[1]);
    const b = /^\d/.test(m[2]!) ? Number(m[2]) : thisYear;
    if (b < a || a > thisYear) continue;
    start = Math.min(start, a);
    end = Math.max(end, Math.min(b, thisYear));
  }
  if (!Number.isFinite(start)) return null;
  const years = end - start;
  return years > 0 && years <= 50 ? years : null;
}

const TITLE_WORDS =
  /\b(engineer|developer|programmer|architect|manager|designer|analyst|scientist|director|consultant|specialist|administrator|recruiter|marketer|accountant|lead|officer|coordinator|strategist|researcher|writer|technician|devops|sre|founder|president|vp)\b/i;

/** Most likely current title: first short line near the top that reads like a job title. */
export function extractTitle(text: string): string | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 12);
  for (const line of lines) {
    if (line.length > 60 || /@|https?:|\d{3}/.test(line)) continue;
    if (/[.:;]$/.test(line) || /^(skills|summary|experience|education|objective)\b/i.test(line))
      continue;
    if (TITLE_WORDS.test(line)) return line;
  }
  return null;
}

export interface ResumeProfile {
  title: string | null;
  yearsExperience: number | null;
  skills: string[];
}

export function extractProfile(text: string, now: Date): ResumeProfile {
  return {
    title: extractTitle(text),
    yearsExperience: extractYears(text, now),
    skills: extractSkills(text),
  };
}
