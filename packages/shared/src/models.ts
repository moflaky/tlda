/**
 * Price table used for cost accounting, in micro-dollars per token
 * (i.e. USD per million tokens, since 1 USD = 1,000,000 micros).
 *
 * VERIFY against the provider's pricing page before launch and whenever MODEL_* env vars change.
 * Verified against platform.claude.com/docs/en/about-claude/pricing on 2026-12-07. Haiku 5.5 has a
 * higher tier for prompts over 100,000 tokens; our prompts are capped far below that, so the
 * table carries only the standard tier.
 */
export interface ModelPrice {
  inputPerMTok: number; // USD per 1M input tokens
  cachedInputPerMTok: number; // USD per 1M cache-read input tokens
  cacheWritePerMTok: number; // USD per 1M cache-write input tokens (5-minute TTL, 1.25x base input)
  outputPerMTok: number; // USD per 1M output tokens
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  "claude-haiku-5-5": { inputPerMTok: 0.1, cachedInputPerMTok: 0.01, cacheWritePerMTok: 0.125, outputPerMTok: 0.5 },
  "claude-sonnet-5-5": { inputPerMTok: 2.0, cachedInputPerMTok: 0.1, cacheWritePerMTok: 2.5, outputPerMTok: 10.0 },
};

export interface TokenUsage {
  /** Uncached input tokens only (the provider's `input_tokens`). */
  inputTokens: number;
  /** Cache reads (`cache_read_input_tokens`). */
  cachedInputTokens: number;
  /** Cache writes (`cache_creation_input_tokens`). Absent means 0. */
  cacheWriteTokens?: number;
  outputTokens: number;
}

/** Returns integer micro-dollars. Unknown models are priced at the most expensive known model, so accounting errs high. */
export function costMicros(model: string, u: TokenUsage): number {
  const fallback = Object.values(MODEL_PRICES).reduce((a, b) => (b.outputPerMTok > a.outputPerMTok ? b : a));
  const p = MODEL_PRICES[model] ?? fallback;
  // tokens × (USD per 1M tokens) = micro-dollars
  const micros =
    u.inputTokens * p.inputPerMTok +
    u.cachedInputTokens * p.cachedInputPerMTok +
    (u.cacheWriteTokens ?? 0) * p.cacheWritePerMTok +
    u.outputTokens * p.outputPerMTok;
  return Math.ceil(micros);
}
