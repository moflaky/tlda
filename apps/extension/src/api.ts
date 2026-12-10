import {
  ApiErrorSchema,
  AuthResponseSchema,
  DecodeResultSchema,
  DecodeSummarySchema,
  FollowUpSchema,
  MeResponseSchema,
  TailorRequestSchema,
  TailorResultSchema,
  type AuthResponse,
  type DecodeEvent,
  type DecodeRequest,
  type ErrorCode,
  type SetStatusRequest,
  type TailorRequest,
  type UpdateMeRequest,
  UpdateMeRequestSchema,
} from "@tlda/shared";
import type { DecodeListPage } from "./lib/messages";
import { parseDecodeStream } from "./sse";
import { chromeTokenStore, type TokenStore } from "./lib/storage";

/**
 * Production builds load VITE_API_BASE_URL from .env.production; Vite inlines it, so the local
 * fallback is folded away and never ships. Dev builds and tests fall back to wrangler dev.
 */
export const DEFAULT_API_BASE_URL: string =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8787/v1";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | "network" | "unknown",
    message: string,
    readonly resetsAt?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Anything with a Zod-style safeParse; keeps `zod` out of the extension's own dependencies. */
export interface Parser<T> {
  safeParse(input: unknown): { success: true; data: T } | { success: false };
}

const DecodeSummariesSchema = DecodeSummarySchema.array();

/** GET /decodes page: a plain wrapper around the shared summary schema. */
export const DecodeListPageSchema: Parser<DecodeListPage> = {
  safeParse(input) {
    if (typeof input !== "object" || input === null) return { success: false };
    const { items, nextCursor } = input as { items?: unknown; nextCursor?: unknown };
    if (typeof nextCursor !== "string" && nextCursor !== null) return { success: false };
    const parsed = DecodeSummariesSchema.safeParse(items);
    return parsed.success
      ? { success: true, data: { items: parsed.data, nextCursor } }
      : { success: false };
  },
};
const FollowUpsSchema = FollowUpSchema.array();

/** POST /billing/checkout → { url }. Small enough to live here rather than in shared. */
export const CheckoutResponseSchema: Parser<{ url: string }> = {
  safeParse(input) {
    const url = (input as { url?: unknown } | null)?.url;
    // Only Stripe's hosted checkout: the panel opens this URL in a new tab.
    return typeof url === "string" && url.startsWith("https://checkout.stripe.com/")
      ? { success: true, data: { url } }
      : { success: false };
  },
};

export interface ApiClientOptions {
  baseUrl?: string;
  store?: TokenStore;
  fetch?: typeof fetch;
}

export function createApiClient(opts: ApiClientOptions = {}) {
  const baseUrl = (opts.baseUrl ?? DEFAULT_API_BASE_URL).replace(/\/+$/, "");
  const store = opts.store ?? chromeTokenStore;
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  let refreshing: Promise<boolean> | null = null;

  async function toError(res: Response): Promise<ApiError> {
    try {
      const parsed = ApiErrorSchema.safeParse(await res.json());
      if (parsed.success) {
        const { code, message, resetsAt } = parsed.data.error;
        return new ApiError(res.status, code, message, resetsAt);
      }
    } catch {
      /* fall through */
    }
    return new ApiError(res.status, "unknown", `Request failed (${res.status})`);
  }

  /** Rotates the refresh token once; concurrent callers share one attempt. */
  function refresh(): Promise<boolean> {
    refreshing ??= (async () => {
      try {
        const refreshToken = await store.getRefresh();
        if (!refreshToken) return false;
        let res: Response;
        try {
          res = await doFetch(`${baseUrl}/auth/refresh`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ refreshToken }),
          });
        } catch {
          // Offline mid-request: the session is fine, so do not sign the user out over it.
          throw new ApiError(0, "network", "Could not reach tl;da. Check your connection.");
        }
        if (!res.ok) {
          // A server hiccup is not a refusal: keep the tokens and let the caller retry later.
          if (res.status >= 500 || res.status === 429) {
            throw new ApiError(
              res.status,
              "network",
              "tl;da is unavailable right now. Try again in a moment.",
            );
          }
          await store.clear();
          return false;
        }
        const auth = AuthResponseSchema.safeParse(await res.json());
        if (!auth.success) return false;
        await store.set(auth.data);
        return true;
      } catch (e) {
        if (e instanceof ApiError) throw e;
        return false;
      }
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function send(path: string, init: RequestInit, auth: boolean): Promise<Response> {
    const attempt = async () => {
      const headers = new Headers(init.headers);
      if (init.body !== undefined && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
      if (auth) {
        const token = await store.getAccess();
        if (token) headers.set("Authorization", `Bearer ${token}`);
      }
      try {
        return await doFetch(`${baseUrl}${path}`, { ...init, headers });
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") throw e;
        throw new ApiError(0, "network", "Could not reach tl;da. Check your connection.");
      }
    };
    let res = await attempt();
    if (res.status === 401 && auth && (await refresh())) res = await attempt();
    if (!res.ok) throw await toError(res);
    return res;
  }

  /** Every response is checked against a shared schema; a mismatch is a clean ApiError. */
  async function json<T>(
    schema: Parser<T>,
    path: string,
    init: RequestInit = {},
    auth = true,
  ): Promise<T> {
    const res = await send(path, init, auth);
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      body = undefined;
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(res.status, "model_error", "tl;da sent back something unexpected.");
    }
    return parsed.data;
  }

  return {
    request: json,
    me: () => json(MeResponseSchema, "/me"),
    /** PATCH /me: the sharing toggle. Replies with the fresh MeResponse. */
    updateMe: (req: UpdateMeRequest) =>
      json(MeResponseSchema, "/me", {
        method: "PATCH",
        body: JSON.stringify(UpdateMeRequestSchema.parse(req)),
      }),
    listDecodes: (qs: string) => json(DecodeListPageSchema, `/decodes${qs ? `?${qs}` : ""}`),
    getDecode: (id: string) => json(DecodeResultSchema, `/decodes/${encodeURIComponent(id)}`),
    followUps: () => json(FollowUpsSchema, "/followups"),
    /** POST /billing/checkout: a Stripe Checkout URL for the Job Hunt Pass. */
    checkout: () => json(CheckoutResponseSchema, "/billing/checkout", { method: "POST" }),
    /** POST /decodes/:id/tailor (Pass). `regenerate: false` returns the saved result without a charge. */
    tailor: (decodeId: string, req: TailorRequest) =>
      json(TailorResultSchema, `/decodes/${encodeURIComponent(decodeId)}/tailor`, {
        method: "POST",
        body: JSON.stringify(TailorRequestSchema.parse(req)),
      }),
    demo: () => json(DecodeResultSchema, "/demo", {}, false),
    /** Where launchWebAuthFlow opens: the Worker-hosted sign-in page (Turnstile + Google). */
    authStartUrl: (redirectUri: string) =>
      `${baseUrl}/auth/start?redirect_uri=${encodeURIComponent(redirectUri)}`,
    /** POST /auth/exchange: trade the one-time code from the sign-in redirect for a session. */
    async exchangeCode(code: string): Promise<AuthResponse> {
      const auth = await json(
        AuthResponseSchema,
        "/auth/exchange",
        { method: "POST", body: JSON.stringify({ code }) },
        false,
      );
      await store.set(auth);
      return auth;
    },
    async devSignIn(email: string, pass?: boolean): Promise<AuthResponse> {
      const auth = await json(
        AuthResponseSchema,
        "/auth/dev",
        { method: "POST", body: JSON.stringify({ email, pass }) },
        false,
      );
      await store.set(auth);
      return auth;
    },
    /** POST /decodes/:id/status (SPEC §8). Schedules follow-ups when the status is `applied`. */
    setStatus: (decodeId: string, req: SetStatusRequest) =>
      json(DecodeSummarySchema, `/decodes/${encodeURIComponent(decodeId)}/status`, {
        method: "POST",
        body: JSON.stringify(req),
      }),
    /** DELETE /decodes/:id → 204 (SPEC §7). 404 means it is already gone, which is what the caller wanted. */
    async deleteDecode(decodeId: string): Promise<void> {
      try {
        await send(`/decodes/${encodeURIComponent(decodeId)}`, { method: "DELETE" }, true);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return;
        throw e;
      }
    },
    /** DELETE /decodes → 204: every decode of the signed-in user, with its status events and tailors. */
    async clearDecodes(): Promise<void> {
      await send("/decodes", { method: "DELETE" }, true);
    },
    /**
     * Sign out: revoke the refresh token on the server (best effort, a failure or being offline
     * must not trap the user in), then clear the tokens locally.
     */
    async signOut(): Promise<void> {
      try {
        const refreshToken = await store.getRefresh();
        if (refreshToken) {
          await send(
            "/auth/logout",
            { method: "POST", body: JSON.stringify({ refreshToken }) },
            false,
          );
        }
      } catch {
        /* sign out locally regardless */
      } finally {
        await store.clear();
      }
    },
    /** DELETE /me → 204. Tokens are cleared only once the server confirmed the deletion. */
    async deleteAccount(): Promise<void> {
      await send("/me", { method: "DELETE" }, true);
      await store.clear();
    },
    /** GET /decodes/export.csv (Pass only; free gets 403 plan_required). */
    async exportCsv(): Promise<string> {
      return (await send("/decodes/export.csv", { headers: { Accept: "text/csv" } }, true)).text();
    },
    isSignedIn: async () => (await store.getRefresh()) !== null,
    /** POST /decode as SSE. Errors before the stream starts throw ApiError. */
    async *decode(req: DecodeRequest, signal?: AbortSignal): AsyncGenerator<DecodeEvent> {
      const res = await send(
        "/decode",
        {
          method: "POST",
          body: JSON.stringify(req),
          headers: { Accept: "text/event-stream" },
          signal,
        },
        true,
      );
      if (!res.body) throw new ApiError(res.status, "unknown", "Empty response stream");
      yield* parseDecodeStream(res.body);
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** Shared client for the service worker. */
export const api = createApiClient({ baseUrl: DEFAULT_API_BASE_URL });
