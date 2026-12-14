/** data/companies.json: validate and turn into an idempotent SQL upsert (local D1 only; remote is I4). */
import { SeedCompanySchema, type SeedCompany } from "@tlda/shared";

export interface SeedParse {
  companies: SeedCompany[];
  errors: string[];
}

/** Validates every entry; duplicate slugs and duplicate (ats, board_token) pairs are errors. */
export function parseSeed(json: unknown): SeedParse {
  const errors: string[] = [];
  const companies: SeedCompany[] = [];
  if (!Array.isArray(json)) return { companies, errors: ["seed file is not an array"] };
  const slugs = new Set<string>();
  const boards = new Set<string>();
  json.forEach((raw, i) => {
    const r = SeedCompanySchema.safeParse(raw);
    if (!r.success) {
      const issue = r.error.issues[0];
      errors.push(`entry ${i}: ${issue?.path.join(".")} ${issue?.message}`);
      return;
    }
    const key = `${r.data.ats}/${r.data.board_token}`;
    if (slugs.has(r.data.slug)) errors.push(`entry ${i}: duplicate slug ${r.data.slug}`);
    else if (boards.has(key)) errors.push(`entry ${i}: duplicate board ${key}`);
    else {
      slugs.add(r.data.slug);
      boards.add(key);
      companies.push(r.data);
    }
  });
  return { companies, errors };
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** One multi-row upsert per 50 companies. Never touches retired_at or crawl state. */
export function seedSql(companies: SeedCompany[], addedAt: string): string {
  const out: string[] = [];
  for (let i = 0; i < companies.length; i += 50) {
    const rows = companies
      .slice(i, i + 50)
      .map(
        (c) =>
          `(${q(c.slug)}, ${q(c.name)}, ${q(c.domain)}, ${q(c.ats)}, ${q(c.board_token)}, ${q(addedAt)})`,
      );
    out.push(
      `INSERT INTO companies (slug, name, domain, ats, board_token, added_at) VALUES\n${rows.join(",\n")}\n` +
        `ON CONFLICT(slug) DO UPDATE SET name = excluded.name, domain = excluded.domain, ` +
        `ats = excluded.ats, board_token = excluded.board_token;`,
    );
  }
  return out.join("\n");
}
