/**
 * Runs the real Worker (`wrangler dev`, local D1) for e2e, with a generated wrangler config so
 * nothing from apps/api/.dev.vars (which may hold a real provider key) is ever read: wrangler
 * looks for .dev.vars next to the config file it is given, and ours lives under e2e/.state.
 */
import fs from "node:fs";
import path from "node:path";
import { API_DIR, STATE_DIR } from "./paths";
import { freePort, startManaged, waitFor, type Managed } from "./proc";

/** apps/api's own wrangler (package "exports" hide bin/, so address the file directly). */
const WRANGLER_JS = path.join(API_DIR, "node_modules", "wrangler", "bin", "wrangler.js");

export const TEMPLATE_DIR = path.join(STATE_DIR, "template");

export interface ApiVars {
  FREE_DAILY_BUDGET_MICROS?: string;
  PAID_DAILY_BUDGET_MICROS?: string;
  /** Provider key the mock sees; keys starting with "e2e-heavy" get expensive usage numbers. */
  ANTHROPIC_API_KEY?: string;
  CLOCK_OFFSET_DAYS?: string;
  FAKE_NOW?: string;
}

export interface ApiOptions {
  name: string;
  mockPort: number;
  vars?: ApiVars;
}

/** `pnpm e2e:live`: the Worker talks to the real Anthropic API and the real ATS boards. */
export const LIVE = process.env.E2E_LIVE === "1";

function liveKey(): string {
  const key = process.env.E2E_ANTHROPIC_API_KEY;
  if (!key)
    throw new Error(
      "e2e:live needs E2E_ANTHROPIC_API_KEY in the environment (never read from .dev.vars).",
    );
  return key;
}

const posix = (p: string) => p.replace(/\\/g, "/");

function modelNames(): { cheap: string; premium: string } {
  const toml = fs.readFileSync(path.join(API_DIR, "wrangler.toml"), "utf8");
  const get = (k: string) => new RegExp(`^${k}\\s*=\\s*"([^"]+)"`, "m").exec(toml)?.[1] ?? "";
  return { cheap: get("MODEL_CHEAP"), premium: get("MODEL_PREMIUM") };
}

function configToml(opts: ApiOptions, vars: ApiVars): string {
  const { cheap, premium } = modelNames();
  const v: Record<string, string> = {
    MODEL_CHEAP: cheap,
    MODEL_PREMIUM: premium,
    FREE_DAILY_BUDGET_MICROS: "2000000",
    PAID_DAILY_BUDGET_MICROS: "15000000",
    ALLOW_DEV_AUTH: "true",
    // Dummy secrets: the mock provider never checks them.
    ANTHROPIC_API_KEY: LIVE ? liveKey() : `e2e-key-${opts.name}`,
    JWT_SECRET: "e2e-jwt-secret-not-a-real-secret-0123456789",
    IP_HASH_SALT: "e2e-salt",
    // Live: the real provider and the real ATS boards, so no overrides.
    ...(LIVE
      ? {}
      : {
          MODEL_BASE_URL: `http://127.0.0.1:${opts.mockPort}`,
          ATS_BASE_URL_OVERRIDE: `http://127.0.0.1:${opts.mockPort}/ats`,
        }),
    ...Object.fromEntries(Object.entries(vars).filter(([, x]) => x !== undefined)),
  } as Record<string, string>;
  const lines = Object.entries(v).map(([k, x]) => `${k} = ${JSON.stringify(x)}`);
  return `name = "tlda-api-e2e"
main = ${JSON.stringify(posix(path.join(API_DIR, "src", "index.ts")))}
compatibility_date = "2026-12-01"
compatibility_flags = ["nodejs_compat"]

[[d1_databases]]
binding = "DB"
database_name = "tlda"
database_id = "e2e-local"
migrations_dir = ${JSON.stringify(posix(path.join(API_DIR, "migrations")))}

[vars]
${lines.join("\n")}
`;
}

function runWrangler(args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const m = startManaged(process.execPath, [WRANGLER_JS, ...args], { cwd, env: wranglerEnv() });
    m.child.once("exit", (code) => {
      m.stop();
      if (code === 0) resolve();
      else
        reject(new Error(`wrangler ${args.slice(0, 3).join(" ")} exited ${code}\n${m.output()}`));
    });
  });
}

function wranglerEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    WRANGLER_SEND_METRICS: "false",
    WRANGLER_LOG_PATH: path.join(STATE_DIR, "wrangler-logs"),
    NO_COLOR: "1",
    CI: "1",
  };
}

/** Once per run: migrate and seed a template D1 that every instance copies, so starts stay fast. */
export async function buildTemplate(mockPort: number): Promise<void> {
  fs.rmSync(TEMPLATE_DIR, { recursive: true, force: true });
  fs.mkdirSync(TEMPLATE_DIR, { recursive: true });
  const config = path.join(TEMPLATE_DIR, "wrangler.toml");
  fs.writeFileSync(config, configToml({ name: "template", mockPort }, {}));
  const persist = path.join(TEMPLATE_DIR, "persist");
  const common = ["--local", "--config", config, "--persist-to", persist];
  await runWrangler(["d1", "migrations", "apply", "tlda", ...common], TEMPLATE_DIR);
  await runWrangler(
    ["d1", "execute", "tlda", ...common, "--file", path.join(API_DIR, "scripts", "seed.sql")],
    TEMPLATE_DIR,
  );
}

export class ApiInstance {
  readonly dir: string;
  port = 0;
  private proc: Managed | null = null;
  private vars: ApiVars;

  constructor(private readonly opts: ApiOptions) {
    this.dir = path.join(STATE_DIR, `api-${opts.name}`);
    this.vars = opts.vars ?? {};
  }

  get baseUrl() {
    return `http://127.0.0.1:${this.port}`;
  }
  get v1() {
    return `${this.baseUrl}/v1`;
  }
  /** The provider key this instance sends, i.e. its identity in the mock's call log. */
  get modelKey() {
    return this.vars.ANTHROPIC_API_KEY ?? `e2e-key-${this.opts.name}`;
  }

  /** Fresh persist dir copied from the template, then start. */
  async start(): Promise<void> {
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(this.dir, { recursive: true });
    fs.cpSync(path.join(TEMPLATE_DIR, "persist"), path.join(this.dir, "persist"), {
      recursive: true,
    });
    this.port = await freePort();
    await this.launch();
  }

  /** Same data and port, new vars (clock offset, budget). Used for the "+7 days" step. */
  async restart(vars: ApiVars): Promise<void> {
    this.stop();
    this.vars = { ...this.vars, ...vars };
    await this.launch();
  }

  private async launch(): Promise<void> {
    const config = path.join(this.dir, "wrangler.toml");
    fs.writeFileSync(config, configToml(this.opts, this.vars));
    const inspector = await freePort();
    this.proc = startManaged(
      process.execPath,
      [
        WRANGLER_JS,
        "dev",
        "--config",
        config,
        "--ip",
        "127.0.0.1",
        "--port",
        String(this.port),
        "--inspector-port",
        String(inspector),
        "--persist-to",
        path.join(this.dir, "persist"),
        "--log-level",
        "warn",
      ],
      { cwd: this.dir, env: wranglerEnv() },
    );
    const proc = this.proc;
    let exited = false;
    proc.child.once("exit", () => (exited = true));
    await waitFor(
      `wrangler dev (${this.opts.name}) on :${this.port}`,
      async () => {
        if (exited) throw new Error(`wrangler exited early\n${proc.output()}`);
        const res = await fetch(`${this.v1}/health`);
        return res.ok;
      },
      { timeoutMs: 90_000, onFail: () => proc.output() },
    );
  }

  stop(): void {
    this.proc?.stop();
    this.proc = null;
  }

  output(): string {
    return this.proc?.output() ?? "";
  }
}

/* ───────── node-side API client (setup and assertions; the UI does the real flows) ───────── */

export interface Session {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string; plan: string };
}

export async function devLogin(api: ApiInstance, email: string, pass = false): Promise<Session> {
  const res = await fetch(`${api.v1}/auth/dev`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, pass }),
  });
  if (!res.ok) throw new Error(`dev login failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as Session;
}

export async function apiGet<T>(api: ApiInstance, token: string, route: string): Promise<T> {
  const res = await fetch(`${api.v1}${route}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`GET ${route} failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

export interface SseEvent {
  event: string;
  data: any; // eslint-disable-line @typescript-eslint/no-explicit-any -- test-side, shapes asserted per use
}

/** POST /decode and collect every SSE event until the stream closes. */
export async function apiDecode(
  api: ApiInstance,
  token: string,
  body: unknown,
): Promise<{ status: number; events: SseEvent[]; error?: unknown }> {
  const res = await fetch(`${api.v1}/decode`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) return { status: res.status, events: [], error: await res.json().catch(() => null) };
  const text = await res.text();
  const events: SseEvent[] = [];
  for (const block of text.replace(/\r\n/g, "\n").split(/\n\n+/)) {
    const ev = /^event: (.+)$/m.exec(block)?.[1];
    const data = /^data: (.+)$/m.exec(block)?.[1];
    if (ev && data) events.push({ event: ev, data: JSON.parse(data) });
  }
  return { status: res.status, events };
}
