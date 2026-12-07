/**
 * Price table used for cost accounting, in micro-dollars per token
 * (i.e. USD per million tokens, since 1 USD = 1,000,000 micros).
 *
 * VERIFY against the provider's pricing page before launch and whenever MODEL_* env vars change.
 * Values below are the list prices noted at design time (Dec 2026).
 */
export interface ModelPrice {
  inputPerMTok: number; // USD per 1M input tokens
  cachedInputPerMTok: number; // USD per 1M cache-read input tokens
  outputPerMTok: number; // USD per 1M output tokens
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  "claude-haiku-5-5": { inputPerMTok: 0.1, cachedInputPerMTok: 0.01, outputPerMTok: 0.5 },
  "claude-sonnet-5-5": { inputPerMTok: 2.0, cachedInputPerMTok: 0.1, outputPerMTok: 10.0 },
};

export interface TokenUsage {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

/** Returns integer micro-dollars. Unknown models are priced at the most expensive known model, so accounting errs high. */
export function costMicros(model: string, u: TokenUsage): number {
  const fallback = Object.values(MODEL_PRICES).reduce((a, b) => (b.outputPerMTok > a.outputPerMTok ? b : a));
  const p = MODEL_PRICES[model] ?? fallback;
  // tokens × (USD per 1M tokens) = micro-dollars
  const micros =
    u.inputTokens * p.inputPerMTok + u.cachedInputTokens * p.cachedInputPerMTok + u.outputTokens * p.outputPerMTok;
  return Math.ceil(micros);
}
