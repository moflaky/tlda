/** Queue consumer: one message = one board. Never throws; retries only 429 / 5xx / timeouts. */
import { CRAWL, CrawlMessageSchema } from "@tlda/shared";
import type { Env } from "../env";
import { now } from "../lib/clock";
import { COMPANY_COLUMNS, crawlCompany, type CompanyRow, type CrawlDeps } from "./crawl";
import { runPayRound } from "./pay";
import { runTagRound } from "./tag";

export type ConsumerDeps = Partial<Omit<CrawlDeps, "db">>;

export async function handleCrawlBatch(
  batch: MessageBatch<unknown>,
  env: Env,
  deps: ConsumerDeps = {},
): Promise<void> {
  for (const message of batch.messages) {
    try {
      const parsed = CrawlMessageSchema.safeParse(message.body);
      if (!parsed.success) {
        message.ack();
        continue;
      }
      const company = await env.DB.prepare(`SELECT ${COMPANY_COLUMNS} FROM companies WHERE id = ?`)
        .bind(parsed.data.companyId)
        .first<CompanyRow>();
      if (!company || company.retired_at !== null) {
        message.ack();
        continue;
      }
      const crawl: CrawlDeps = {
        db: env.DB,
        fetch: deps.fetch ?? ((input, init) => fetch(input, init)),
        now: deps.now ?? now,
        baseUrl: deps.baseUrl ?? env.ATS_BASE_URL_OVERRIDE,
        signal: deps.signal ?? (() => AbortSignal.timeout(CRAWL.fetchTimeoutMs)),
        maxBytes: deps.maxBytes,
        maxJobs: deps.maxJobs,
        chunkJobs: deps.chunkJobs,
        enqueue: deps.enqueue ?? ((m) => env.CRAWL_QUEUE.send(m)),
        detailBudget: deps.detailBudget,
        detailConcurrency: deps.detailConcurrency,
        textChars: deps.textChars,
        tagBatch: deps.tagBatch,
      };
      if (parsed.data.pay !== undefined) {
        // Never retried: what a round leaves unchecked is picked up after the board's next daily crawl.
        await runPayRound(crawl, company, parsed.data.runId, parsed.data.pay);
        message.ack();
        continue;
      }
      if (parsed.data.tag !== undefined) {
        // Never retried either: pending postings are picked up after the board's next daily crawl.
        await runTagRound(crawl, company, parsed.data.runId, parsed.data.tag);
        message.ack();
        continue;
      }
      const result = await crawlCompany(crawl, company, parsed.data.runId, {
        finalAttempt: message.attempts > CRAWL.maxRetries,
        after: parsed.data.after,
        chunk: parsed.data.chunk,
      });
      if (result.retry) message.retry({ delaySeconds: CRAWL.retryDelaySeconds });
      else message.ack();
    } catch {
      // Unreachable in practice (crawlCompany never throws); keep the invariant anyway.
      if (message.attempts <= CRAWL.maxRetries) {
        message.retry({ delaySeconds: CRAWL.retryDelaySeconds });
      } else message.ack();
    }
  }
}
