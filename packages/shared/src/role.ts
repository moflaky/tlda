/**
 * Role family from a normalized title (`normalizeTitle` output). Rules only, no AI, no clock.
 * First matching step wins, and the steps are ordered so a function noun beats a domain word:
 * "Product Manager, AI" is product, "Software Engineer, Machine Learning" is ml_ai.
 */

export const ROLE_FAMILIES = [
  "software",
  "data",
  "ml_ai",
  "infra",
  "security",
  "mobile",
  "design",
  "product",
  "sales",
  "marketing",
  "support",
  "operations",
  "finance",
  "people",
  "legal",
  "other",
] as const;
export type RoleFamily = (typeof ROLE_FAMILIES)[number];

const SENIORITY =
  "(?:(?:senior|staff|principal|lead|junior|associate|founding|distinguished|intern|sr|jr|early career|new grad|graduate|entry level)\\s+)*";
const re = (src: string) => new RegExp(src);

/** Customer-facing "engineer" titles are not software roles. No trailing \b: "sales engineering" counts too. */
const SUPPORT_ENGINEER = re(
  "\\b(?:support|customer success|customer|implementation|technical support|escalation)\\s+engineer",
);
const SALES_ENGINEER = re(
  "\\b(?:sales|solutions?|pre ?sales|field|technical sales|partner)\\s+(?:engineer|architect|consultant)",
);
const DEVREL = re("\\bdeveloper (?:advocate|advocacy|relations|evangelist|marketing)");
const TAM = re("\\btechnical account manager");
/** A designer noun beats marketing and product words ("Brand Designer", "Product Designer"). */
const DESIGNER = re("\\b(?:designer|ux|ui|user experience|user interface)\\b");
/** Engineering disciplines outside software: not in the taxonomy, so `other`. */
const NON_SOFTWARE_ENGINEER = re(
  "\\b(?:mechanical|electrical|electronics?|hardware|manufacturing|civil|chemical|industrial|process|structural|aerospace|propulsion|thermal|optical|rf|mechatronics?|materials?|facilities|field service|biomedical|environmental|geotechnical|petroleum|nuclear|avionics|asic|fpga|rtl|silicon|analog|mixed signal|power systems?|controls?)\\s+(?:\\w+\\s+)?(?:engineer|technician|designer|architect)",
);

/** Titles that lead with an engineering noun, up to three descriptive words before it. */
const ENGINEER_HEAD = re(
  `^${SENIORITY}(?:[\\w+#.&/-]+\\s+){0,3}?(?:engineer|developer|programmer|scientist|architect|swe|sde|sdet|engineering)\\b`,
);
/** Titles that lead with a data / ML / security phrase ("Data Analyst, Marketing"). */
const TECH_HEAD = re(
  `^${SENIORITY}(?:data|analytics|machine learning|deep learning|security|ml|ai|bi|cyber\\w*|infosec|appsec|devops|sre|cloud|ios|android)\\b`,
);

/** Technical specializations, in precedence order. */
const TECH: [RoleFamily, RegExp][] = [
  [
    "security",
    re(
      "\\b(?:security|infosec|appsec|cyber\\w*|penetration|pentest|red team|threat|vulnerability|cryptograph\\w*|soc analyst|incident response)\\b",
    ),
  ],
  [
    "ml_ai",
    re(
      "\\b(?:machine learning|deep learning|ml|ai|artificial intelligence|computer vision|nlp|natural language|llms?|generative|research scientist|applied scientist|research engineer|mlops|reinforcement learning|inference|model training)\\b",
    ),
  ],
  [
    "data",
    re(
      "\\b(?:data (?:engineer\\w*|scientist|science|analyst|analytics|architect|platform|infrastructure|steward\\w*|governance|warehouse|warehousing|modeler|modeling|quality|ops|operations|visuali[sz]ation|pipeline\\w*)|analytics|business intelligence|bi (?:analyst|developer|engineer)|statistician|etl|big data|dbt|quantitative (?:analyst|researcher)|quant)\\b",
    ),
  ],
  ["mobile", re("\\b(?:ios|android|mobile|react native|flutter|swiftui|kotlin)\\b")],
  [
    "infra",
    re(
      "\\b(?:devops|sre|site reliability|reliability engineer\\w*|infrastructure|platform engineer\\w*|cloud|kubernetes|systems? (?:engineer\\w*|administrator|reliability)|sysadmin|network (?:engineer\\w*|architect|administrator)|database (?:administrator|engineer\\w*)|dba|production engineer\\w*|release engineer\\w*|build engineer\\w*|observability|storage|datacenter|data center|it (?:engineer|administrator|systems))\\b",
    ),
  ],
];
const SOFTWARE = re(
  "\\b(?:software|backend|back end|frontend|front end|full stack|fullstack|web developer|developers?|programmer|engineering manager|engineering lead|director of engineering|head of engineering|vp of engineering|vp engineering|vice president of engineering|chief technology officer|cto|sdet|sde|swe|qa|quality assurance|test automation|tech lead|technical lead|firmware|embedded|compiler|kernel|engineers?|engineering)\\b",
);

/** Non-technical function nouns, in precedence order (marketing before product, design before product). */
const FUNCTIONS: [RoleFamily, RegExp][] = [
  [
    "legal",
    re(
      "\\b(?:counsel|attorney|lawyer|paralegal|legal|compliance|privacy (?:counsel|officer|program|analyst)|regulatory|contracts? (?:manager|specialist|administrator)|litigation|trademark|patent)\\b",
    ),
  ],
  [
    "people",
    re(
      "\\b(?:recruiter|recruiting|recruitment|sourcer|talent|people (?:partner|operations|ops|business|team|experience|analytics|programs?)|human resources|hr|hrbp|compensation|benefits|learning and development|l d|culture|employee (?:experience|relations)|workplace experience|onboarding coordinator)\\b",
    ),
  ],
  [
    "finance",
    re(
      "\\b(?:accountant|accounting|controller|comptroller|financial|finance|treasury|tax|payroll|auditor|audit|fp a|billing|accounts (?:payable|receivable)|bookkeeper|investor relations|actuar\\w+|underwriter)\\b",
    ),
  ],
  [
    "sales",
    re(
      "\\b(?:sales|account executive|account manager|business development|bdr|sdr|ae|revenue|deal desk|partnerships?|channel manager|territory|enterprise account|inside sales)\\b",
    ),
  ],
  [
    "support",
    re(
      "\\b(?:support|customer success|customer service|customer experience|customer care|help ?desk|service desk|technical account manager|tam|trust (?:and )?safety|content moderat\\w+|community (?:manager|support|specialist)|implementation (?:manager|specialist|consultant)|client services?|csm|care specialist)\\b",
    ),
  ],
  [
    "marketing",
    re(
      "\\b(?:marketing|marketer|seo|sem|content (?:strategist|writer|designer|manager|lead|producer)|brand|communications?|public relations|pr|copywriter|technical writer|editor|social media|demand gen\\w*|growth (?:manager|lead|analyst)|lifecycle|evangelist|events?|influencer|podcast|video producer|creative strategist)\\b",
    ),
  ],
  [
    "design",
    re(
      "\\b(?:designer|ux|ui|user experience|user interface|creative director|art director|illustrator|animator|3d artist|motion|visual (?:design\\w*|artist)|design (?:lead|manager|director|researcher|program|operations|ops|technologist)|head of design|vp design|user researcher|interaction|industrial design)\\b",
    ),
  ],
  [
    "product",
    re(
      "\\b(?:product (?:manager|management|owner|lead|director|operations|ops|analyst|specialist|strategy|leader)|head of product|vp (?:of )?product|vice president (?:of )?product|chief product|group product|gpm|product)\\b",
    ),
  ],
];

const OPERATIONS = re(
  "\\b(?:operations?|ops|program manager|project manager|programme|business analyst|business systems|strategy|chief of staff|office manager|executive assistant|administrative|admin|logistics|supply chain|procurement|purchasing|facilities|warehouse|fulfillment|inventory|planning|general manager|chief operating|biz ?ops|bizops|vendor|real estate|workplace)\\b",
);

function tech(t: string): RoleFamily | null {
  for (const [role, rx] of TECH) if (rx.test(t)) return role;
  return null;
}

/** Role family of a normalized title. Never throws; unknown titles are `other`. */
export function roleFamily(titleNorm: string): RoleFamily {
  const t = titleNorm.toLowerCase().replace(/\s+/g, " ").trim();
  if (!t) return "other";

  if (DEVREL.test(t)) return "marketing";
  if (SUPPORT_ENGINEER.test(t)) return "support";
  if (SALES_ENGINEER.test(t)) return "sales";
  if (NON_SOFTWARE_ENGINEER.test(t)) return "other";

  if (TAM.test(t)) return "support";

  const engineerHead = ENGINEER_HEAD.test(t);
  if (engineerHead || TECH_HEAD.test(t)) {
    const r = tech(t);
    if (r) return r;
    if (engineerHead) return "software";
  }

  if (DESIGNER.test(t)) return "design";
  for (const [role, rx] of FUNCTIONS) if (rx.test(t)) return role;

  const r = tech(t);
  if (r) return r;
  if (SOFTWARE.test(t)) return "software";
  if (OPERATIONS.test(t)) return "operations";
  return "other";
}
