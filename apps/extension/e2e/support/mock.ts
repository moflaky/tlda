/**
 * One tiny node:http server standing in for everything the stack would call on the internet:
 *   GET  /pages/{host}/{path}        saved job pages (the browser is routed here, see browser.ts)
 *   POST /v1/messages                Anthropic mock (MODEL_BASE_URL)
 *   GET  /ats/{provider}/...         Greenhouse / Lever / Ashby board APIs (ATS_BASE_URL_OVERRIDE)
 *   GET  /__calls?key=K              model calls seen with x-api-key K; DELETE clears them
 *
 * The provider key is the per-API-instance dummy key, so each instance's calls (and cost shape)
 * are separate without any shared mutable mode.
 */
import http from "node:http";
import { URL } from "node:url";
import { ashbyBoard, greenhouseBoard, leverBoard } from "../fixtures/boards";
import {
  analysisFor,
  HEAVY_USAGE,
  kindOf,
  MATCH,
  messageBody,
  tailorFor,
  USAGE,
  type Kind,
} from "../fixtures/model";
import { findPage } from "../fixtures/pages";

export const HEAVY_KEY_PREFIX = "e2e-heavy";

export interface ModelCall {
  key: string;
  kind: Kind;
  model: string;
}

export interface MockServer {
  port: number;
  calls: ModelCall[];
  close(): Promise<void>;
}

/** Latency per model call so the decoding screen (5) is observable before results (6). */
const DELAY_MS: Record<Kind, number> = { analyze: 900, match: 400, tailor: 400 };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let s = "";
    req.on("data", (d: Buffer) => (s += d.toString()));
    req.on("end", () => resolve(s));
    req.on("error", reject);
  });
}

function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

export async function startMockServer(port: number): Promise<MockServer> {
  const calls: ModelCall[] = [];

  const server = http.createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", "http://mock.local");
      const p = url.pathname;

      if (req.method === "POST" && p === "/v1/messages") {
        const key = String(req.headers["x-api-key"] ?? "");
        const body = JSON.parse(await readBody(req)) as {
          model: string;
          /** A string, or text blocks with cache_control (P2-09). */
          system: string | { type: string; text: string }[];
          messages: { content: string }[];
        };
        const system =
          typeof body.system === "string" ? body.system : body.system.map((b) => b.text).join(" ");
        const kind = kindOf(system);
        calls.push({ key, kind, model: body.model });
        await sleep(DELAY_MS[kind]);
        const usage = (key.startsWith(HEAVY_KEY_PREFIX) ? HEAVY_USAGE : USAGE)[kind];
        const data =
          kind === "analyze"
            ? analysisFor(body.messages[0]?.content ?? "")
            : kind === "tailor"
              ? tailorFor(system)
              : MATCH;
        return json(res, 200, messageBody(data, usage));
      }

      if (p === "/__calls") {
        const key = url.searchParams.get("key") ?? "";
        if (req.method === "DELETE") {
          for (let i = calls.length - 1; i >= 0; i--) if (calls[i]!.key === key) calls.splice(i, 1);
          return json(res, 200, { ok: true });
        }
        return json(
          res,
          200,
          calls.filter((c) => c.key === key),
        );
      }

      const page = /^\/pages\/([^/]+)(\/.*)$/.exec(p);
      if (req.method === "GET" && page) {
        const html = findPage(page[1]!, page[2]! + url.search);
        if (!html) {
          res.writeHead(404, { "content-type": "text/plain" });
          return void res.end("no such fixture page");
        }
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        return void res.end(html);
      }

      const ats = /^\/ats\/(greenhouse|lever|ashby)\/(.*)$/.exec(p);
      if (req.method === "GET" && ats) {
        const [, provider, rest] = ats;
        let board: unknown;
        if (provider === "greenhouse") {
          const m = /^v1\/boards\/([^/]+)\/jobs$/.exec(rest!);
          board = m ? greenhouseBoard(decodeURIComponent(m[1]!)) : null;
        } else if (provider === "lever") {
          const m = /^v0\/postings\/([^/]+)$/.exec(rest!);
          board = m ? leverBoard(decodeURIComponent(m[1]!)) : null;
        } else {
          const m = /^posting-api\/job-board\/([^/]+)$/.exec(rest!);
          board = m ? ashbyBoard(decodeURIComponent(m[1]!)) : null;
        }
        return board ? json(res, 200, board) : json(res, 404, { error: "board not found" });
      }

      json(res, 404, { error: "unmocked", path: p });
    })().catch((e: unknown) => json(res, 500, { error: String(e) }));
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });

  return {
    port,
    calls,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/** Test-side helpers: the mock lives in the runner process, workers reach it over HTTP. */
export async function modelCalls(mockPort: number, key: string): Promise<ModelCall[]> {
  const res = await fetch(`http://127.0.0.1:${mockPort}/__calls?key=${encodeURIComponent(key)}`);
  return (await res.json()) as ModelCall[];
}
