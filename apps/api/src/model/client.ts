/**
 * INTERNAL: the raw model client. Routes must NOT import this. Every model call goes
 * through guardedModelCall() (P1-07), which owns the gate (flag, rate limit, quota,
 * spend breaker) and records spend. A direct import from a route is a bug.
 *
 * Never logs or persists prompt/resume text. Only token counts leave this module.
 */
import type { z } from "zod";
import { costMicros, MAX_OUTPUT_TOKENS, type CallKind, type TokenUsage } from "@tlda/shared";
import type { Env } from "../env";
import { HttpError } from "../lib/errors";

export const DEFAULT_MODEL_BASE_URL = "https://api.anthropic.com";
export const ANTHROPIC_VERSION = "2023-06-01";

export interface ModelRequest<T> {
  kind: CallKind;
  model: string;
  system: string;
  user: string;
  schema: z.ZodType<T>;
}

export interface ModelResult<T> {
  data: T;
  usage: TokenUsage;
  costMicros: number;
  model: string;
  /** Provider stop_reason of the final attempt (e.g. "end_turn", "max_tokens"). */
  stopReason: string | null;
}

export interface ModelClientDeps {
  fetch?: typeof fetch;
  env: Pick<Env, "ANTHROPIC_API_KEY" | "MODEL_BASE_URL">;
}

/**
 * Thrown when a call fails AFTER tokens may have been spent (parse/validation failure
 * after the retry). Carries the summed usage and cost so the gate can record spend even
 * on failure: those tokens were billed by the provider. Provider errors (429/5xx/auth)
 * produce a plain HttpError, since no billable completion happened.
 */
export class ModelCallError extends HttpError {
  constructor(
    message: string,
    readonly usage: TokenUsage,
    readonly costMicros: number,
    readonly model: string,
    /** Why the output was rejected (schema paths and Zod messages only, no model text). */
    readonly detail?: string,
    /** Provider stop_reason of the last attempt, when known. */
    readonly stopReason: string | null = null,
  ) {
    super("model_error", message, 502);
  }
}

const zeroUsage = (): TokenUsage => ({
  inputTokens: 0,
  cachedInputTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 0,
});

function add(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    cachedInputTokens: a.cachedInputTokens + b.cachedInputTokens,
    cacheWriteTokens: (a.cacheWriteTokens ?? 0) + (b.cacheWriteTokens ?? 0),
    outputTokens: a.outputTokens + b.outputTokens,
  };
}

const paused = () =>
  new HttpError("service_paused", "The analysis service is temporarily unavailable.", 503);

interface ProviderResponse {
  stop_reason?: string | null;
  content?: { type: string; text?: string }[];
  usage?: {
    input_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
    output_tokens?: number;
  };
}

function stripFences(text: string): string {
  const t = text.trim();
  const m = /^```(?:json)?\s*\n?([\s\S]*?)\n?\s*```$/i.exec(t);
  return (m ? m[1]! : t).trim();
}

/**
 * Thinking off for every call. Claude 5 models think by default, and thinking tokens count
 * against max_tokens and bill as output: with our tight caps they truncated the JSON. These
 * calls are extraction, not reasoning. Sonnet 5.5 rejects {type:"disabled"} (400) and turns
 * thinking off with {type:"between_tools"} instead; Haiku 5.5 accepts "disabled" at its default
 * effort.
 */
export function thinkingOff(model: string): { type: "disabled" | "between_tools" } {
  return { type: model.startsWith("claude-sonnet-5-5") ? "between_tools" : "disabled" };
}

interface Attempt {
  text: string;
  usage: TokenUsage;
  stopReason: string | null;
}

export const TRUNCATED_DETAIL = "truncated (max_tokens)";

async function once(
  req: ModelRequest<unknown>,
  user: string,
  deps: ModelClientDeps,
): Promise<Attempt> {
  const base = (deps.env.MODEL_BASE_URL || DEFAULT_MODEL_BASE_URL).replace(/\/+$/, "");
  const doFetch = deps.fetch ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`${base}/v1/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": deps.env.ANTHROPIC_API_KEY,
        "anthropic-version": ANTHROPIC_VERSION,
      },
      body: JSON.stringify({
        model: req.model,
        max_tokens: MAX_OUTPUT_TOKENS[req.kind],
        thinking: thinkingOff(req.model),
        // An array of text blocks so the stable prompt can carry a cache breakpoint. Below the
        // model's minimum cacheable length the provider ignores it silently.
        system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: user }],
      }),
    });
  } catch {
    throw paused();
  }
  // 429, 5xx (incl. 529 overloaded), auth (401/402/403) and credit/billing (a 400 whose body
  // mentions credit or balance) mean the provider side is unusable: pause. Any other 400 is
  // our own malformed request, so surface it as model_error rather than hide it as a pause.
  if (!res.ok) {
    if (res.status === 429 || res.status >= 500 || [401, 402, 403].includes(res.status))
      throw paused();
    if (res.status === 400) {
      const detail = await res.text().catch(() => "");
      if (/credit|balance|billing/i.test(detail)) throw paused();
    }
    // The status is safe to surface (no provider body, which could echo request content).
    throw new HttpError("model_error", `The model request failed (HTTP ${res.status}).`, 502);
  }
  let body: ProviderResponse;
  try {
    body = (await res.json()) as ProviderResponse;
  } catch {
    throw new HttpError("model_error", "The model returned an unreadable response.", 502);
  }
  const u = body.usage ?? {};
  const usage: TokenUsage = {
    inputTokens: u.input_tokens ?? 0,
    cachedInputTokens: u.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    outputTokens: u.output_tokens ?? 0,
  };
  const text = body.content?.find((b) => b.type === "text")?.text ?? "";
  return { text, usage, stopReason: body.stop_reason ?? null };
}

function parse<T>(
  text: string,
  schema: z.ZodType<T>,
): { ok: true; data: T } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(stripFences(text));
  } catch (e) {
    return { ok: false, error: `Response was not valid JSON: ${(e as Error).message}` };
  }
  const r = schema.safeParse(json);
  if (r.success) return { ok: true, data: r.data };
  const issues = r.error.issues
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("; ");
  return { ok: false, error: `JSON did not match the schema: ${issues}` };
}

export async function callModel<T>(
  req: ModelRequest<T>,
  deps: ModelClientDeps,
): Promise<ModelResult<T>> {
  let usage = zeroUsage();

  const first = await once(req, req.user, deps);
  usage = add(usage, first.usage);
  let p = parse(first.text, req.schema);

  const truncated = (a: Attempt) =>
    new ModelCallError(
      "The model returned invalid output.",
      usage,
      costMicros(req.model, usage),
      req.model,
      TRUNCATED_DETAIL,
      a.stopReason,
    );
  // A max_tokens stop means the cap cut the reply off. A same-cap retry would repeat that and
  // double the bill, so fail now (the spend of this attempt is still recorded by the gate).
  if (!p.ok && first.stopReason === "max_tokens") throw truncated(first);

  let last = first;
  if (!p.ok) {
    const retryUser = `${req.user}\n\nYour previous reply was rejected: ${p.error}\nReply again with only the corrected JSON object.`;
    let second: Attempt;
    try {
      second = await once(req, retryUser, deps);
    } catch (e) {
      // First attempt already billed; surface its usage even though the retry hit a provider error.
      if (e instanceof HttpError && !(e instanceof ModelCallError)) {
        throw Object.assign(e, {
          usage,
          costMicros: costMicros(req.model, usage),
          model: req.model,
        });
      }
      throw e;
    }
    usage = add(usage, second.usage);
    p = parse(second.text, req.schema);
    last = second;
    if (!p.ok && second.stopReason === "max_tokens") throw truncated(second);
    if (!p.ok) {
      throw new ModelCallError(
        "The model returned invalid output.",
        usage,
        costMicros(req.model, usage),
        req.model,
        p.error.replace(/^Response was not valid JSON: .*/s, "Response was not valid JSON"),
        second.stopReason,
      );
    }
  }

  return {
    data: p.data,
    usage,
    costMicros: costMicros(req.model, usage),
    model: req.model,
    stopReason: last.stopReason,
  };
}
