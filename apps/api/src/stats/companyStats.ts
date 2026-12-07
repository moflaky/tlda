/**
 * Company response stats (SPEC §5.3). Shared by POST /decode and GET /companies/:key/stats.
 * Company level only, from shared outcomes, no user identity in or out. Numbers are null
 * below CROWD.minReports, and for free users who haven't contributed (give-to-get).
 */
import { CROWD, PLANS, type CompanyStats, type Plan } from "@tlda/shared";
import { isContributor } from "../auth/session";

export interface CompanyStatsQuery {
  companyKey: string;
  companyName: string;
  viewer: { id: string; plan: Plan };
  at: Date;
}

interface Row {
  applied: number | null;
  heard: number | null;
  interviews: number | null;
  no_response: number | null;
}

export async function getCompanyStats(db: D1Database, q: CompanyStatsQuery): Promise<CompanyStats> {
  const since = new Date(q.at.getTime() - CROWD.windowDays * 86_400_000).toISOString();
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS applied,
              SUM(status IN ('interviewing','offer','rejected')) AS heard,
              SUM(status IN ('interviewing','offer')) AS interviews,
              SUM(status = 'no_response') AS no_response
         FROM decodes
        WHERE company_key = ? AND shared = 1 AND status != 'saved' AND applied_at >= ?`,
    )
    .bind(q.companyKey, since)
    .first<Row>();

  const applied = row?.applied ?? 0;
  const realBelow = applied < CROWD.minReports;
  const locked =
    PLANS[q.viewer.plan].companyStats === "contributors" &&
    !(await isContributor(db, q.viewer.id, q.at));

  const base = { companyKey: q.companyKey, companyName: q.companyName, window: "180d" as const };
  // Locked takes precedence: a locked viewer learns nothing derived from the real count.
  const belowThreshold = !locked && realBelow;
  if (belowThreshold || locked) {
    return {
      ...base,
      applied: 0,
      heardBack: null,
      interviews: null,
      noResponse: null,
      responseRate: null,
      belowThreshold,
      locked,
    };
  }
  const heardBack = row?.heard ?? 0;
  return {
    ...base,
    applied,
    heardBack,
    interviews: row?.interviews ?? 0,
    noResponse: row?.no_response ?? 0,
    responseRate: heardBack / applied,
    belowThreshold: false,
    locked: false,
  };
}
