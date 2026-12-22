import { z } from "zod";

/**
 * Stack fit skill vocabulary (spec R1). Imported by api and site.
 *
 * Matching rules for consumers (SF-05 extraction and the tests in test/skills.test.ts):
 * - An alias matches when it appears as a whole token: not glued to a word character, `+`, `#`,
 *   `&`, `-` or `.` on either side. So "go" does not match "go-to-market" or "R&D".
 * - Aliases are matched case-insensitively.
 * - A skill with `context` counts only when at least one of its `require` patterns matches in the
 *   same sentence as the alias, or when it has `inList` and sits beside another skill in a list. Sentences end at `.`, `!`, `?`, `;` or a newline followed by space.
 */

export const SKILLS_VERSION = 3;

export const SKILL_GROUPS = [
  "languages",
  "frameworks",
  "mobile",
  "data",
  "cloud-ops",
  "api",
  "ml-ai",
] as const;
export type SkillGroup = (typeof SKILL_GROUPS)[number];

export interface SkillContext {
  readonly require: readonly RegExp[];
  /**
   * Also counts when written as a name ("Go", not "go") right beside another known skill in a list:
   * "Go, Node.js, TypeScript". See `findSkillMentions`.
   */
  readonly inList?: boolean;
}

export interface Skill {
  readonly slug: string;
  readonly label: string;
  readonly group: SkillGroup;
  readonly aliases: readonly string[];
  readonly context?: SkillContext;
}

const DEFINITIONS = [
  /* ───────────── languages ───────────── */
  {
    slug: "c",
    label: "C",
    group: "languages",
    aliases: ["C"],
    context: {
      require: [
        /\bembedded\b|\bfirmware\b|\bmicrocontrollers?\b|\bsystems programming\b/i,
        /\bc\s+(?:programming|language|developers?|engineers?|code)\b/i,
        /\bin c(?![\w+#])/i,
        /\bc\/c\+\+|\bc\+\+\s*(?:\/|,|or|and)\s*c(?![\w+#])/i,
        /\b(?:rust|go|assembly)\s*(?:\/|,|or|and)\s*c(?![\w+#])/i,
      ],
    },
  },
  { slug: "csharp", label: "C#", group: "languages", aliases: ["C#", "CSharp"] },
  { slug: "cpp", label: "C++", group: "languages", aliases: ["C++", "CPP"] },
  {
    slug: "go",
    label: "Go",
    group: "languages",
    aliases: ["Go", "Golang"],
    context: {
      inList: true,
      require: [
        /\bgolang\b/i,
        /\bgoroutines?\b/i,
        /\bgo\s+(?:developers?|engineers?|programmers?|services?|backend|microservices?|modules?|codebase|code|language|toolchain|applications?|apps?|stack|tooling|skills?|experience|expertise)\b/i,
        /\b(?:in|with|using)\s+go(?![\w-])/i,
        /\b(?:python|java|rust|typescript|kotlin|scala|ruby|c\+\+|c#|c)\s*(?:\/|,|or|and\/or|and)\s*go(?![\w-])/i,
      ],
    },
  },
  { slug: "java", label: "Java", group: "languages", aliases: ["Java"] },
  { slug: "javascript", label: "JavaScript", group: "languages", aliases: ["JavaScript", "JS"] },
  { slug: "kotlin", label: "Kotlin", group: "languages", aliases: ["Kotlin"] },
  { slug: "php", label: "PHP", group: "languages", aliases: ["PHP"] },
  { slug: "python", label: "Python", group: "languages", aliases: ["Python"] },
  {
    slug: "r",
    label: "R",
    group: "languages",
    aliases: ["R"],
    context: {
      require: [
        /\btidyverse\b|\bggplot2?\b|\bcran\b|\brstudio\b|\bshiny\b|\bdplyr\b|\brstats\b|\bstatistic\w*/i,
        /\bin r(?![\w&-])|\bwith r(?![\w&-])|\br\s+(?:programming|language|scripts?|packages?|code|markdown)\b/i,
        /\b(?:python|sql|sas|stata|julia|matlab)\s*(?:\/|,|or|and)\s*r(?![\w&-])|\b(?:python|sql|sas|stata|julia|matlab)\s*\(\s*(?:or|and|\/)\s*r\s*\)/i,
      ],
    },
  },
  { slug: "ruby", label: "Ruby", group: "languages", aliases: ["Ruby"] },
  {
    slug: "rust",
    label: "Rust",
    group: "languages",
    aliases: ["Rust"],
    context: {
      inList: true,
      require: [
        /\brustlang\b|\bcargo\b|\btokio\b|\bcrates?\b|\bborrow checker\b/i,
        /\brust\s+(?:developers?|engineers?|programmers?|code|services?|crates?|language|toolchain|backend|applications?|apps?|stack|skills?)\b/i,
        /\b(?:in|with|using)\s+rust(?![\w-])(?!\s+belt)/i,
        /\b(?:c\+\+|go|c)\s*(?:\/|,|or|and)\s*rust(?![\w-])/i,
      ],
    },
  },
  { slug: "scala", label: "Scala", group: "languages", aliases: ["Scala"] },
  { slug: "sql", label: "SQL", group: "languages", aliases: ["SQL"] },
  {
    slug: "swift",
    label: "Swift",
    group: "languages",
    aliases: ["Swift"],
    context: {
      inList: true,
      require: [
        /\bswiftui\b|\bxcode\b|\bobjective-c\b|\bios\b|\bandroid\b|\buikit\b/i,
        /\bswift\s+(?:developers?|engineers?|code|language|programming|apps?|packages?)\b/i,
        /\b(?:in|with|using)\s+swift(?![\w-])/i,
      ],
    },
  },
  { slug: "typescript", label: "TypeScript", group: "languages", aliases: ["TypeScript"] },
  { slug: "bash", label: "Bash", group: "languages", aliases: ["Bash"] },
  { slug: "powershell", label: "PowerShell", group: "languages", aliases: ["PowerShell"] },
  { slug: "elixir", label: "Elixir", group: "languages", aliases: ["Elixir"] },
  { slug: "haskell", label: "Haskell", group: "languages", aliases: ["Haskell"] },
  { slug: "dart", label: "Dart", group: "languages", aliases: ["Dart"] },
  { slug: "perl", label: "Perl", group: "languages", aliases: ["Perl"] },
  { slug: "lua", label: "Lua", group: "languages", aliases: ["Lua"] },
  { slug: "matlab", label: "MATLAB", group: "languages", aliases: ["MATLAB"] },
  { slug: "objc", label: "Objective-C", group: "languages", aliases: ["Objective-C", "ObjC"] },
  { slug: "clojure", label: "Clojure", group: "languages", aliases: ["Clojure"] },
  { slug: "solidity", label: "Solidity", group: "languages", aliases: ["Solidity"] },

  /* ───────────── frameworks ───────────── */
  { slug: "dotnet", label: ".NET", group: "frameworks", aliases: [".NET", "dotnet", "ASP.NET"] },
  { slug: "react", label: "React", group: "frameworks", aliases: ["React", "React.js", "ReactJS"] },
  { slug: "angular", label: "Angular", group: "frameworks", aliases: ["Angular", "AngularJS"] },
  { slug: "vue", label: "Vue", group: "frameworks", aliases: ["Vue", "Vue.js", "VueJS"] },
  { slug: "nextjs", label: "Next.js", group: "frameworks", aliases: ["Next.js", "NextJS"] },
  { slug: "nuxt", label: "Nuxt", group: "frameworks", aliases: ["Nuxt", "Nuxt.js"] },
  { slug: "svelte", label: "Svelte", group: "frameworks", aliases: ["Svelte", "SvelteKit"] },
  { slug: "nodejs", label: "Node.js", group: "frameworks", aliases: ["Node.js", "NodeJS"] },
  {
    slug: "express",
    label: "Express",
    group: "frameworks",
    aliases: ["Express", "Express.js"],
    context: {
      inList: true,
      require: [
        /\bnode\.?js\b/i,
        /\b(?:typescript|javascript|middleware|apis?|backend)\b/i,
      ],
    },
  },
  { slug: "nestjs", label: "NestJS", group: "frameworks", aliases: ["NestJS", "Nest.js"] },
  { slug: "django", label: "Django", group: "frameworks", aliases: ["Django"] },
  { slug: "flask", label: "Flask", group: "frameworks", aliases: ["Flask"] },
  { slug: "fastapi", label: "FastAPI", group: "frameworks", aliases: ["FastAPI"] },
  {
    slug: "rails",
    label: "Rails",
    group: "frameworks",
    aliases: ["Rails", "Ruby on Rails"],
    context: {
      inList: true,
      require: [/\bruby\b|\bactiverecord\b|\brspec\b|\bgems?\b/i],
    },
  },
  { slug: "laravel", label: "Laravel", group: "frameworks", aliases: ["Laravel"] },
  {
    slug: "spring",
    label: "Spring",
    group: "frameworks",
    aliases: ["Spring", "Spring Boot", "Spring Framework"],
    context: {
      inList: true,
      require: [/\bjava\b|\bkotlin\b|\bjvm\b|\bmaven\b|\bgradle\b|\bmicroservices?\b/i],
    },
  },
  { slug: "jquery", label: "jQuery", group: "frameworks", aliases: ["jQuery"] },
  { slug: "tailwind", label: "Tailwind CSS", group: "frameworks", aliases: ["Tailwind CSS", "Tailwind"] },

  /* ───────────── mobile ───────────── */
  { slug: "reactnative", label: "React Native", group: "mobile", aliases: ["React Native"] },
  { slug: "flutter", label: "Flutter", group: "mobile", aliases: ["Flutter"] },
  { slug: "android", label: "Android", group: "mobile", aliases: ["Android"] },
  { slug: "ios", label: "iOS", group: "mobile", aliases: ["iOS"] },

  /* ───────────── data ───────────── */
  {
    slug: "sqlserver",
    label: "SQL Server",
    group: "data",
    aliases: ["SQL Server", "MSSQL", "T-SQL"],
  },
  { slug: "postgresql", label: "PostgreSQL", group: "data", aliases: ["PostgreSQL", "Postgres"] },
  { slug: "mysql", label: "MySQL", group: "data", aliases: ["MySQL"] },
  { slug: "sqlite", label: "SQLite", group: "data", aliases: ["SQLite"] },
  { slug: "mongodb", label: "MongoDB", group: "data", aliases: ["MongoDB", "Mongo"] },
  { slug: "redis", label: "Redis", group: "data", aliases: ["Redis"] },
  { slug: "dynamodb", label: "DynamoDB", group: "data", aliases: ["DynamoDB"] },
  {
    slug: "elasticsearch",
    label: "Elasticsearch",
    group: "data",
    aliases: ["Elasticsearch", "Elastic Search"],
  },
  { slug: "cassandra", label: "Cassandra", group: "data", aliases: ["Cassandra"] },
  { slug: "kafka", label: "Kafka", group: "data", aliases: ["Kafka", "Apache Kafka"] },
  { slug: "rabbitmq", label: "RabbitMQ", group: "data", aliases: ["RabbitMQ"] },
  { slug: "snowflake", label: "Snowflake", group: "data", aliases: ["Snowflake"] },
  { slug: "bigquery", label: "BigQuery", group: "data", aliases: ["BigQuery"] },
  { slug: "redshift", label: "Redshift", group: "data", aliases: ["Redshift"] },
  { slug: "databricks", label: "Databricks", group: "data", aliases: ["Databricks"] },
  {
    slug: "spark",
    label: "Spark",
    group: "data",
    aliases: ["Spark", "Apache Spark", "PySpark"],
    context: {
      inList: true,
      require: [
        /\bpyspark\b|\bdatabricks\b|\bhadoop\b|\bscala\b|\bdataframes?\b|\brdds?\b|\betl\b|\bclusters?\b|\bspark sql\b|\bairflow\b|\bkafka\b|\bdbt\b|\bbigquery\b|\bsnowflake\b|\bdata (?:processing|pipelines?|engineering)\b|\bbig data\b/i,
      ],
    },
  },
  { slug: "hadoop", label: "Hadoop", group: "data", aliases: ["Hadoop"] },
  { slug: "flink", label: "Flink", group: "data", aliases: ["Flink", "Apache Flink"] },
  { slug: "dbt", label: "dbt", group: "data", aliases: ["dbt"] },
  { slug: "airflow", label: "Airflow", group: "data", aliases: ["Airflow", "Apache Airflow"] },
  { slug: "pandas", label: "Pandas", group: "data", aliases: ["Pandas"] },
  { slug: "tableau", label: "Tableau", group: "data", aliases: ["Tableau"] },
  { slug: "powerbi", label: "Power BI", group: "data", aliases: ["Power BI", "PowerBI"] },
  { slug: "looker", label: "Looker", group: "data", aliases: ["Looker"] },

  /* ───────────── cloud-ops ───────────── */
  { slug: "azure", label: "Azure", group: "cloud-ops", aliases: ["Azure", "Microsoft Azure"] },
  { slug: "aws", label: "AWS", group: "cloud-ops", aliases: ["AWS", "Amazon Web Services"] },
  {
    slug: "gcp",
    label: "GCP",
    group: "cloud-ops",
    aliases: ["GCP", "Google Cloud", "Google Cloud Platform"],
  },
  { slug: "docker", label: "Docker", group: "cloud-ops", aliases: ["Docker"] },
  { slug: "kubernetes", label: "Kubernetes", group: "cloud-ops", aliases: ["Kubernetes", "K8s"] },
  { slug: "terraform", label: "Terraform", group: "cloud-ops", aliases: ["Terraform"] },
  { slug: "pulumi", label: "Pulumi", group: "cloud-ops", aliases: ["Pulumi"] },
  { slug: "helm", label: "Helm", group: "cloud-ops", aliases: ["Helm"] },
  { slug: "ansible", label: "Ansible", group: "cloud-ops", aliases: ["Ansible"] },
  { slug: "cicd", label: "CI/CD", group: "cloud-ops", aliases: ["CI/CD", "CICD"] },
  {
    slug: "githubactions",
    label: "GitHub Actions",
    group: "cloud-ops",
    aliases: ["GitHub Actions"],
  },
  { slug: "jenkins", label: "Jenkins", group: "cloud-ops", aliases: ["Jenkins"] },
  { slug: "git", label: "Git", group: "cloud-ops", aliases: ["Git"] },
  { slug: "linux", label: "Linux", group: "cloud-ops", aliases: ["Linux"] },
  { slug: "nginx", label: "NGINX", group: "cloud-ops", aliases: ["NGINX"] },
  { slug: "prometheus", label: "Prometheus", group: "cloud-ops", aliases: ["Prometheus"] },
  { slug: "grafana", label: "Grafana", group: "cloud-ops", aliases: ["Grafana"] },

  /* ───────────── api ───────────── */
  {
    slug: "rest",
    label: "REST",
    group: "api",
    aliases: ["REST", "RESTful"],
    context: {
      require: [
        /\bapis?\b|\bendpoints?\b|\bhttp\b|\bjson\b|\bmicroservices?\b|\bweb services?\b|\bwebhooks?\b/i,
      ],
    },
  },
  { slug: "graphql", label: "GraphQL", group: "api", aliases: ["GraphQL"] },
  { slug: "grpc", label: "gRPC", group: "api", aliases: ["gRPC"] },
  { slug: "openapi", label: "OpenAPI", group: "api", aliases: ["OpenAPI", "Swagger"] },
  { slug: "websockets", label: "WebSockets", group: "api", aliases: ["WebSockets", "WebSocket"] },
  { slug: "trpc", label: "tRPC", group: "api", aliases: ["tRPC"] },
  { slug: "soap", label: "SOAP", group: "api", aliases: ["SOAP"] },

  /* ───────────── ml-ai ───────────── */
  { slug: "pytorch", label: "PyTorch", group: "ml-ai", aliases: ["PyTorch"] },
  { slug: "tensorflow", label: "TensorFlow", group: "ml-ai", aliases: ["TensorFlow"] },
  { slug: "keras", label: "Keras", group: "ml-ai", aliases: ["Keras"] },
  { slug: "scikitlearn", label: "scikit-learn", group: "ml-ai", aliases: ["scikit-learn", "sklearn"] },
  { slug: "xgboost", label: "XGBoost", group: "ml-ai", aliases: ["XGBoost"] },
  { slug: "numpy", label: "NumPy", group: "ml-ai", aliases: ["NumPy"] },
  { slug: "mlflow", label: "MLflow", group: "ml-ai", aliases: ["MLflow"] },
  { slug: "langchain", label: "LangChain", group: "ml-ai", aliases: ["LangChain"] },
  { slug: "huggingface", label: "Hugging Face", group: "ml-ai", aliases: ["Hugging Face", "HuggingFace"] },
  {
    slug: "llm",
    label: "LLM",
    group: "ml-ai",
    aliases: ["LLM", "LLMs", "Large Language Model", "Large Language Models", "language models"],
  },
  {
    slug: "rag",
    label: "RAG",
    group: "ml-ai",
    aliases: ["RAG", "retrieval-augmented generation"],
  },
] as const satisfies readonly Skill[];

export const SKILLS: readonly Skill[] = DEFINITIONS;

type SkillSlugValue = (typeof DEFINITIONS)[number]["slug"];

/** Zod enum of every skill slug. Use it to validate slugs from the URL or request bodies. */
export const SkillSlug = z.enum(
  DEFINITIONS.map((skill) => skill.slug) as [SkillSlugValue, ...SkillSlugValue[]],
);
export type SkillSlug = z.infer<typeof SkillSlug>;

const SKILLS_BY_SLUG = new Map<string, Skill>(SKILLS.map((skill) => [skill.slug, skill]));

/** Look up a skill by slug. Unknown slugs return undefined so callers can name and ignore them. */
export function skillBySlug(slug: string): Skill | undefined {
  return SKILLS_BY_SLUG.get(slug);
}
