/** D1 access for tailoring: the saved result per (decode, kind, tone) and the decode inputs. */
import {
  JobAnalysisSchema,
  ResumeMatchSchema,
  TailorResultSchema,
  type JobAnalysis,
  type ResumeMatch,
  type TailorRequest,
  type TailorResult,
} from "@tlda/shared";
import { StoredBulletsSchema, rehydrateBullets } from "./anchor";

const DAY_MS = 86_400_000;

function safeJson(s: string | null): unknown {
  try {
    return s === null ? null : JSON.parse(s);
  } catch {
    return null;
  }
}

/** The user's decode (never another user's). Null when missing or its analysis no longer parses. */
export async function loadDecodeInputs(
  db: D1Database,
  userId: string,
  decodeId: string,
): Promise<{ analysis: JobAnalysis; match: ResumeMatch | null } | null> {
  const row = await db
    .prepare("SELECT analysis_json, match_json FROM decodes WHERE id = ? AND user_id = ?")
    .bind(decodeId, userId)
    .first<{ analysis_json: string; match_json: string | null }>();
  if (!row) return null;
  const analysis = JobAnalysisSchema.safeParse(safeJson(row.analysis_json));
  if (!analysis.success) return null;
  const match = ResumeMatchSchema.safeParse(safeJson(row.match_json));
  return { analysis: analysis.data, match: match.success ? match.data : null };
}

/** Newest saved result for this kind + tone from the last 24 h. A row that no longer parses is a miss. */
export async function getRecentTailor(
  db: D1Database,
  userId: string,
  decodeId: string,
  kind: TailorRequest["kind"],
  tone: TailorRequest["tone"],
  at: Date,
  resume: { text: string; hash: string },
): Promise<TailorResult | null> {
  const row = await db
    .prepare(
      `SELECT output_json FROM tailors
       WHERE decode_id = ? AND user_id = ? AND kind = ? AND tone = ? AND created_at > ?
         AND json_extract(output_json, '$.resumeHash') = ?
       ORDER BY created_at DESC, id DESC LIMIT 1`,
    )
    .bind(decodeId, userId, kind, tone, new Date(at.getTime() - DAY_MS).toISOString(), resume.hash)
    .first<{ output_json: string }>();
  if (!row) return null;
  const json = safeJson(row.output_json);
  // Saved for a different resume (or before the hash was recorded) is stale: a miss.
  if ((json as { resumeHash?: unknown } | null)?.resumeHash !== resume.hash) return null;
  if (kind === "bullets") {
    // Bullets are saved as offsets; the originals are sliced from the request's (hash-verified) resume.
    const stored = StoredBulletsSchema.safeParse(json);
    return stored.success ? rehydrateBullets(stored.data, resume.text) : null;
  }
  const parsed = TailorResultSchema.safeParse(json);
  return parsed.success && parsed.data.kind === kind ? parsed.data : null;
}

export async function saveTailor(
  db: D1Database,
  row: {
    id: string;
    decodeId: string;
    userId: string;
    kind: TailorRequest["kind"];
    tone: TailorRequest["tone"];
    /** Bullets: the offset form (StoredBullets), never resume text. Other kinds: the generated result. */
    stored: object;
    /** The verified hash of the resume this was generated for; part of the cache key. */
    resumeHash: string;
    model: string;
    costMicros: number;
    at: Date;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO tailors (id, decode_id, user_id, kind, tone, output_json, model, cost_micros, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      row.id,
      row.decodeId,
      row.userId,
      row.kind,
      row.tone,
      JSON.stringify({ ...row.stored, resumeHash: row.resumeHash }),
      row.model,
      row.costMicros,
      row.at.toISOString(),
    )
    .run();
}
