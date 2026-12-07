import {
  ApiErrorSchema,
  type AuthResponse,
  type DecodeEvent,
  type DecodeRequest,
  type DecodeSummary,
  type ErrorCode,
  type MeResponse,
  type SetStatusRequest,
} from "@tlda/shared";
import { parseDecodeStream } from "./sse";
import { chromeTokenStore, type TokenStore } from "./lib/storage";

export const DEFAULT_API_BASE_URL = "http://localhost:8787/v1";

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
        const res = await doFetch(`${baseUrl}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) {
          await store.clear();
          return false;
        }
        const auth = (await res.json()) as AuthResponse;
        await store.set(auth);
        return true;
      } catch {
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

  async function json<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
    const res = await send(path, init, auth);
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  }

  return {
    request: json,
    get: <T>(path: string) => json<T>(path),
    post: <T>(path: string, body?: unknown) =>
      json<T>(path, {
        method: "POST",
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    me: () => json<MeResponse>("/me"),
    async devSignIn(email: string, pass?: boolean): Promise<AuthResponse> {
      const auth = await json<AuthResponse>(
        "/auth/dev",
        { method: "POST", body: JSON.stringify({ email, pass }) },
        false,
      );
      await store.set(auth);
      return auth;
    },
    /** POST /decodes/:id/status (SPEC §8). Schedules follow-ups when the status is `applied`. */
    setStatus: (decodeId: string, req: SetStatusRequest) =>
      json<DecodeSummary>(`/decodes/${encodeURIComponent(decodeId)}/status`, {
        method: "POST",
        body: JSON.stringify(req),
      }),
    signOut: () => store.clear(),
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

const envBase = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
  ?.VITE_API_BASE_URL;

/** Shared client for the service worker. */
export const api = createApiClient({ baseUrl: envBase || DEFAULT_API_BASE_URL });
