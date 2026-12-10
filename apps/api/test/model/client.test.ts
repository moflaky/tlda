import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { costMicros, MAX_OUTPUT_TOKENS } from "@tlda/shared";
import { callModel, thinkingOff, ModelCallError } from "../../src/model/client";
import { HttpError } from "../../src/lib/errors";

const schema = z.object({ score: z.number() });
const env = { ANTHROPIC_API_KEY: "k-test", MODEL_BASE_URL: "http://mock.local" };
const req = {
  kind: "analyze_job" as const,
  model: "claude-haiku-5-5",
  system: "SYS",
  user: "USER",
  schema,
};

const reply = (
  text: string,
  input = 100,
  output = 20,
  cacheRead = 0,
  cacheWrite = 0,
  stopReason = "end_turn",
) =>
  new Response(
    JSON.stringify({
      stop_reason: stopReason,
      content: [{ type: "text", text }],
      usage: {
        input_tokens: input,
        output_tokens: output,
        cache_read_input_tokens: cacheRead,
        cache_creation_input_tokens: cacheWrite,
      },
    }),
    { status: 200 },
  );

const mk = (...rs: (() => Response)[]) => {
  const f = vi.fn();
  rs.forEach((r) => f.mockImplementationOnce(async () => r()));
  return f;
};

describe("callModel truncation", () => {
  it("does not retry on max_tokens and bills the one attempt", async () => {
    const f = mk(
      () => reply('{"score":', 100, 700, 0, 0, "max_tokens"),
      () => reply('{"score":1}'),
    );
    const err = await callModel(req, { env, fetch: f }).catch((e) => e);
    expect(err).toBeInstanceOf(ModelCallError);
    expect(f).toHaveBeenCalledTimes(1);
    expect(err.detail).toBe("truncated (max_tokens)");
    expect(err.stopReason).toBe("max_tokens");
    expect(err.usage.outputTokens).toBe(700);
    expect(err.costMicros).toBe(costMicros(req.model, err.usage));
    expect(err.costMicros).toBeGreaterThan(0);
  });

  it("fails without a further retry when the retry itself truncates", async () => {
    const f = mk(
      () => reply("not json"),
      () => reply('{"score"', 100, 700, 0, 0, "max_tokens"),
    );
    const err = await callModel(req, { env, fetch: f }).catch((e) => e);
    expect(f).toHaveBeenCalledTimes(2);
    expect(err.detail).toBe("truncated (max_tokens)");
    expect(err.usage.outputTokens).toBe(720);
  });

  it("still retries once for ordinary invalid JSON and reports stopReason", async () => {
    const f = mk(
      () => reply("nope"),
      () => reply('{"score":2}'),
    );
    const r = await callModel(req, { env, fetch: f });
    expect(f).toHaveBeenCalledTimes(2);
    expect(r.stopReason).toBe("end_turn");
  });
});

describe("callModel", () => {
  it("succeeds and prices usage", async () => {
    const f = mk(() => reply('{"score":7}', 100, 20, 50));
    const r = await callModel(req, { env, fetch: f });
    expect(r.data).toEqual({ score: 7 });
    expect(r.usage).toEqual({
      inputTokens: 100,
      cachedInputTokens: 50,
      cacheWriteTokens: 0,
      outputTokens: 20,
    });
    expect(r.costMicros).toBe(costMicros(req.model, r.usage));
    expect(Number.isInteger(r.costMicros)).toBe(true);
    expect(r.model).toBe(req.model);
  });

  it("keeps cache writes out of inputTokens and prices each bucket separately", async () => {
    const f = mk(() => reply('{"score":7}', 40, 20, 300, 1_000));
    const r = await callModel(req, { env, fetch: f });
    expect(r.usage).toEqual({
      inputTokens: 40,
      cachedInputTokens: 300,
      cacheWriteTokens: 1_000,
      outputTokens: 20,
    });
    // haiku micros per token: input 0.1, read 0.01, write 0.125, output 0.5
    // 40*0.1 + 300*0.01 + 1000*0.125 + 20*0.5 = 4 + 3 + 125 + 10 = 142
    expect(r.costMicros).toBe(142);
    expect(Number.isInteger(r.costMicros)).toBe(true);
  });

  it("sums cache read and write across the retry", async () => {
    const f = mk(
      () => reply("not json", 40, 10, 0, 1_000),
      () => reply('{"score":1}', 40, 10, 1_000, 0),
    );
    const r = await callModel(req, { env, fetch: f });
    expect(r.usage).toEqual({
      inputTokens: 80,
      cachedInputTokens: 1_000,
      cacheWriteTokens: 1_000,
      outputTokens: 20,
    });
    expect(r.costMicros).toBe(costMicros(req.model, r.usage));
  });

  it("treats missing cache fields as zero", async () => {
    const f = mk(
      () =>
        new Response(
          JSON.stringify({
            content: [{ type: "text", text: '{"score":1}' }],
            usage: { input_tokens: 5, output_tokens: 2 },
          }),
          { status: 200 },
        ),
    );
    const r = await callModel(req, { env, fetch: f });
    expect(r.usage).toEqual({
      inputTokens: 5,
      cachedInputTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 2,
    });
  });

  it("sends the right request", async () => {
    const f = mk(() => reply('{"score":1}'));
    await callModel(req, { env, fetch: f });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe("http://mock.local/v1/messages");
    expect(init.headers["x-api-key"]).toBe("k-test");
    expect(init.headers["anthropic-version"]).toBeTruthy();
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      model: "claude-haiku-5-5",
      max_tokens: MAX_OUTPUT_TOKENS.analyze_job,
      system: [{ type: "text", text: "SYS", cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: "USER" }],
    });
    // Claude 5 models answer 400 "`temperature` is deprecated for this model".
    expect(body).not.toHaveProperty("temperature");
    // Thinking tokens count against max_tokens; with thinking on, the JSON was truncated.
    expect(body.thinking).toEqual({ type: "disabled" });
  });

  it("turns thinking off the way each model accepts", () => {
    expect(thinkingOff("claude-haiku-5-5")).toEqual({ type: "disabled" });
    // Sonnet 5.5 answers 400 to {type:"disabled"}.
    expect(thinkingOff("claude-sonnet-5-5")).toEqual({ type: "between_tools" });
  });

  it("defaults the base URL", async () => {
    const f = mk(() => reply('{"score":1}'));
    await callModel(req, { env: { ANTHROPIC_API_KEY: "k" }, fetch: f });
    expect(f.mock.calls[0]![0]).toBe("https://api.anthropic.com/v1/messages");
  });

  it("strips code fences", async () => {
    const f = mk(() => reply('```json\n{"score":3}\n```'));
    expect((await callModel(req, { env, fetch: f })).data).toEqual({ score: 3 });
  });

  it("retries once with the error appended, then succeeds, summing usage", async () => {
    const f = mk(
      () => reply('{"score":"x"}', 100, 20),
      () => reply('{"score":5}', 130, 25),
    );
    const r = await callModel(req, { env, fetch: f });
    expect(f).toHaveBeenCalledTimes(2);
    expect(r.data).toEqual({ score: 5 });
    expect(r.usage).toEqual({
      inputTokens: 230,
      cachedInputTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 45,
    });
    expect(r.costMicros).toBe(costMicros(req.model, r.usage));
    const retryBody = JSON.parse(f.mock.calls[1]![1].body);
    expect(retryBody.messages[0].content).toContain("USER");
    expect(retryBody.messages[0].content).toContain("score");
  });

  it("retry-then-fail throws model_error carrying summed usage and cost", async () => {
    const f = mk(
      () => reply("not json", 100, 20),
      () => reply("still not", 130, 25),
    );
    const err = await callModel(req, { env, fetch: f }).catch((e) => e);
    expect(f).toHaveBeenCalledTimes(2);
    expect(err).toBeInstanceOf(ModelCallError);
    expect(err.code).toBe("model_error");
    expect(err.usage).toEqual({
      inputTokens: 230,
      cachedInputTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 45,
    });
    expect(err.costMicros).toBe(costMicros(req.model, err.usage));
  });

  it("provider error on the retry still reports first-attempt usage", async () => {
    const f = mk(
      () => reply("bad", 100, 20),
      () => new Response("", { status: 529 }),
    );
    const err = await callModel(req, { env, fetch: f }).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.code).toBe("service_paused");
    expect(err.usage.inputTokens).toBe(100);
  });

  it.each([429, 500, 503, 529, 401, 402])(
    "provider %i -> service_paused 503, no retry",
    async (status) => {
      const f = mk(() => new Response("{}", { status }));
      const err = await callModel(req, { env, fetch: f }).catch((e) => e);
      expect(err).toBeInstanceOf(HttpError);
      expect(err.code).toBe("service_paused");
      expect(err.status).toBe(503);
      expect(f).toHaveBeenCalledTimes(1);
    },
  );

  it("400 low credit -> service_paused; other 400 -> model_error", async () => {
    const credit = JSON.stringify({
      type: "error",
      error: { type: "invalid_request_error", message: "Your credit balance is too low." },
    });
    const bad = JSON.stringify({
      type: "error",
      error: { type: "invalid_request_error", message: "max_tokens: must be positive" },
    });
    const paused = await callModel(req, {
      env,
      fetch: mk(() => new Response(credit, { status: 400 })),
    }).catch((e) => e);
    expect(paused.code).toBe("service_paused");
    const ours = await callModel(req, {
      env,
      fetch: mk(() => new Response(bad, { status: 400 })),
    }).catch((e) => e);
    expect(ours.code).toBe("model_error");
    expect(ours.status).toBe(502);
    expect(ours.usage).toBeUndefined();
  });

  it("costs a known call in exact micros", async () => {
    const r = await callModel(req, { env, fetch: mk(() => reply('{"score":1}', 5000, 1000)) });
    expect(r.costMicros).toBe(1000);
  });

  it("network failure -> service_paused", async () => {
    const f = vi.fn().mockRejectedValue(new Error("boom"));
    const err = await callModel(req, { env, fetch: f }).catch((e) => e);
    expect(err.code).toBe("service_paused");
  });

  it("does not leak prompt text into errors or logs", async () => {
    const spy = vi.spyOn(console, "log");
    const f = mk(
      () => reply("x"),
      () => reply("y"),
    );
    const err = await callModel({ ...req, user: "SECRET-RESUME" }, { env, fetch: f }).catch(
      (e) => e,
    );
    expect(String(err.message)).not.toContain("SECRET-RESUME");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
