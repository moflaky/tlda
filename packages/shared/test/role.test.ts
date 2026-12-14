import { describe, expect, it } from "vitest";
import { ROLE_FAMILIES, normalizeTitle, roleFamily, type RoleFamily } from "../src";

/** Real-looking raw titles; each goes through normalizeTitle first, like the crawler does. */
const CASES: [string, RoleFamily][] = [
  ["Senior Software Engineer", "software"],
  ["Staff Software Engineer, Backend", "software"],
  ["Frontend Engineer (Remote)", "software"],
  ["Full Stack Developer - R12345", "software"],
  ["Engineering Manager, Payments", "software"],
  ["Software Engineer in Test", "software"],
  ["QA Engineer", "software"],
  ["Forward Deployed Engineer", "software"],
  ["Director of Engineering", "software"],
  ["Embedded Firmware Engineer", "software"],
  ["Senior Data Engineer", "data"],
  ["Data Scientist, Growth", "data"],
  ["Data Analyst, Marketing", "data"],
  ["Analytics Engineer", "data"],
  ["Business Intelligence Developer", "data"],
  ["Marketing Data Scientist", "data"],
  ["Software Engineer, Data Platform", "data"],
  ["Machine Learning Engineer", "ml_ai"],
  ["Research Scientist, Language Models", "ml_ai"],
  ["Applied Scientist II", "ml_ai"],
  ["AI Engineer", "ml_ai"],
  ["Software Engineer, Machine Learning", "ml_ai"],
  ["Computer Vision Engineer", "ml_ai"],
  ["Site Reliability Engineer", "infra"],
  ["DevOps Engineer", "infra"],
  ["Senior Platform Engineer", "infra"],
  ["Software Engineer, Infrastructure", "infra"],
  ["Cloud Architect", "infra"],
  ["Systems Engineer", "infra"],
  ["Network Engineer", "infra"],
  ["Security Engineer", "security"],
  ["Product Security Engineer", "security"],
  ["Senior Security Analyst", "security"],
  ["Application Security Engineer", "security"],
  ["Threat Intelligence Analyst", "security"],
  ["iOS Engineer", "mobile"],
  ["Android Developer", "mobile"],
  ["Mobile Software Engineer", "mobile"],
  ["React Native Engineer", "mobile"],
  ["Product Designer", "design"],
  ["Senior UX Researcher", "design"],
  ["Brand Designer", "design"],
  ["Design Manager, Core Product", "design"],
  ["Software Engineer, Design Systems", "software"],
  ["Product Manager", "product"],
  ["Senior Product Manager, AI Platform", "product"],
  ["Technical Product Manager", "product"],
  ["Group Product Manager", "product"],
  ["Head of Product", "product"],
  ["Account Executive, Enterprise", "sales"],
  ["Sales Development Representative", "sales"],
  ["Sales Engineer", "sales"],
  ["Solutions Architect", "sales"],
  ["Business Development Manager", "sales"],
  ["Revenue Operations Manager", "sales"],
  ["Director, Sales Engineering", "sales"],
  ["Product Marketing Manager", "marketing"],
  ["Content Marketing Manager", "marketing"],
  ["Growth Marketing Lead", "marketing"],
  ["Developer Advocate", "marketing"],
  ["Communications Manager", "marketing"],
  ["Technical Writer", "marketing"],
  ["Customer Success Manager", "support"],
  ["Technical Support Engineer", "support"],
  ["Customer Support Specialist", "support"],
  ["Technical Account Manager", "support"],
  ["Trust and Safety Analyst", "support"],
  ["Program Manager, Operations", "operations"],
  ["Technical Program Manager", "operations"],
  ["Business Operations Manager", "operations"],
  ["Executive Assistant to the CEO", "operations"],
  ["Supply Chain Analyst", "operations"],
  ["Chief of Staff", "operations"],
  ["Senior Accountant", "finance"],
  ["Financial Analyst, FP&A", "finance"],
  ["Controller", "finance"],
  ["Tax Manager", "finance"],
  ["Technical Recruiter", "people"],
  ["Talent Acquisition Partner", "people"],
  ["People Operations Specialist", "people"],
  ["HR Business Partner", "people"],
  ["General Counsel", "legal"],
  ["Corporate Counsel", "legal"],
  ["Paralegal", "legal"],
  ["Privacy Counsel", "legal"],
  ["Mechanical Engineer", "other"],
  ["Hardware Design Engineer", "other"],
  ["Barista", "other"],
  ["Warehouse Associate", "operations"],
  ["Delivery Driver", "other"],
  ["Data Entry Clerk", "other"],
];

describe("roleFamily", () => {
  it("covers at least 60 titles", () => expect(CASES.length).toBeGreaterThanOrEqual(60));

  it.each(CASES)("%s -> %s", (title, role) => {
    expect(roleFamily(normalizeTitle(title))).toBe(role);
  });

  it("returns a known family for every case and the empty string", () => {
    expect(roleFamily("")).toBe("other");
    for (const [, role] of CASES) expect(ROLE_FAMILIES).toContain(role);
  });

  it("uses every family in the taxonomy at least once in the table", () => {
    const used = new Set(CASES.map(([, r]) => r));
    for (const r of ROLE_FAMILIES) expect(used.has(r)).toBe(true);
  });

  it("is case and whitespace insensitive", () => {
    expect(roleFamily("  SENIOR   Software ENGINEER ")).toBe("software");
  });
});
