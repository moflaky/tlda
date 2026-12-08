import { describe, expect, it, vi } from "vitest";
import {
  createGoogleSignIn,
  parseAuthRedirect,
  SignInError,
  type IdentityApi,
} from "../src/background/googleAuth";
import { createApiClient } from "../src/api";

const REDIRECT = "https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/";
const AUTH = {
  accessToken: "a",
  refreshToken: "r",
  user: {
    id: "u1",
    email: "a@example.com",
    plan: "free",
    passExpiresAt: null,
    shareOutcomes: true,
    contributor: false,
  },
};

function setup(redirect: string | Error | undefined) {
  const launch = vi.fn(async (_d: { url: string; interactive: boolean }) => {
    if (redirect instanceof Error) throw redirect;
    return redirect;
  });
  const identity: IdentityApi = { getRedirectURL: () => REDIRECT, launchWebAuthFlow: launch };
  const exchange = vi.fn(async (_code: string) => AUTH as never);
  const signIn = createGoogleSignIn({
    identity,
    startUrl: (r) => `http://localhost:8787/v1/auth/start?redirect_uri=${encodeURIComponent(r)}`,
    exchange,
  });
  return { signIn, launch, exchange };
}

describe("parseAuthRedirect", () => {
  it("reads code and error from the fragment", () => {
    expect(parseAuthRedirect(`${REDIRECT}#code=abc`)).toEqual({ code: "abc" });
    expect(parseAuthRedirect(`${REDIRECT}#error=cancelled`)).toEqual({ error: "cancelled" });
  });
  it("ignores the query string, junk and nothing", () => {
    expect(parseAuthRedirect(`${REDIRECT}?code=abc`)).toEqual({});
    expect(parseAuthRedirect("not a url")).toEqual({});
    expect(parseAuthRedirect(undefined)).toEqual({});
  });
});

describe("Google sign-in flow (chrome.identity stubbed)", () => {
  it("opens the start page with the extension redirect URL, then exchanges the code", async () => {
    const { signIn, launch, exchange } = setup(`${REDIRECT}#code=one-time`);
    expect(await signIn()).toBe(AUTH);
    expect(launch).toHaveBeenCalledWith({
      url: `http://localhost:8787/v1/auth/start?redirect_uri=${encodeURIComponent(REDIRECT)}`,
      interactive: true,
    });
    expect(exchange).toHaveBeenCalledWith("one-time");
  });

  it("closing the window is a calm 'cancelled', and nothing is exchanged", async () => {
    const { signIn, exchange } = setup(new Error("The user did not approve access."));
    await expect(signIn()).rejects.toMatchObject({
      code: "cancelled",
      message: "Sign-in was cancelled.",
    });
    expect(exchange).not.toHaveBeenCalled();
  });

  it.each([
    ["error=cancelled", "cancelled"],
    ["error=sign_in_failed", "sign_in_failed"],
    ["error=account_flagged", "account_flagged"],
    ["", "sign_in_failed"],
  ])("redirect #%s -> %s, no exchange", async (frag, code) => {
    const { signIn, exchange } = setup(`${REDIRECT}#${frag}`);
    const err = await signIn().catch((e) => e);
    expect(err).toBeInstanceOf(SignInError);
    expect(err.code).toBe(code);
    expect(exchange).not.toHaveBeenCalled();
  });

  it("signup_limit shows the server's decoded message", async () => {
    const { signIn, exchange } = setup(
      `${REDIRECT}#error=signup_limit&message=Too+many+new+accounts+from+this+network+today`,
    );
    await expect(signIn()).rejects.toMatchObject({
      code: "signup_limit",
      message: "Too many new accounts from this network today",
    });
    expect(exchange).not.toHaveBeenCalled();
  });

  it("signup_limit without a message falls back to the standard sentence", async () => {
    const { signIn } = setup(`${REDIRECT}#error=signup_limit`);
    await expect(signIn()).rejects.toMatchObject({
      message: "Too many new accounts from this network today",
    });
  });

  it("signup_limit message is plain text and capped near 120 chars", async () => {
    const long = encodeURIComponent(`<b>Slow</b>\n${"x".repeat(300)}`);
    const { signIn } = setup(`${REDIRECT}#error=signup_limit&message=${long}`);
    const err = await signIn().catch((e) => e);
    expect(err.message).not.toMatch(/[<>\n]/);
    expect(err.message.length).toBeLessThanOrEqual(120);
  });

  it("an exchange failure surfaces as-is", async () => {
    const { signIn, exchange } = setup(`${REDIRECT}#code=old`);
    exchange.mockRejectedValueOnce(
      Object.assign(new Error("Sign in again"), { code: "unauthorized" }),
    );
    await expect(signIn()).rejects.toMatchObject({ code: "unauthorized" });
  });
});

describe("api client: exchangeCode", () => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  function client(fetch: typeof globalThis.fetch) {
    const set = vi.fn(async () => undefined);
    const store = {
      getAccess: async () => null,
      getRefresh: async () => null,
      set,
      clear: async () => undefined,
    };
    return { api: createApiClient({ baseUrl: "http://x/v1", store, fetch }), set };
  }

  it("POSTs the code unauthenticated and stores the session", async () => {
    const fetch = vi.fn(async (_u: string, _i?: RequestInit) => json(200, AUTH));
    const { api, set } = client(fetch as never);
    await api.exchangeCode("c0de");
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("http://x/v1/auth/exchange");
    expect(JSON.parse(init!.body as string)).toEqual({ code: "c0de" });
    expect(new Headers(init!.headers).has("Authorization")).toBe(false);
    expect(set).toHaveBeenCalledWith(AUTH);
  });

  it("a rejected code is an ApiError and stores nothing", async () => {
    const fetch = vi.fn(async () =>
      json(401, { error: { code: "unauthorized", message: "Sign in again" } }),
    );
    const { api, set } = client(fetch as never);
    await expect(api.exchangeCode("x")).rejects.toMatchObject({
      status: 401,
      code: "unauthorized",
    });
    expect(set).not.toHaveBeenCalled();
  });

  it("builds the start URL with an encoded redirect_uri", () => {
    const { api } = client((async () => json(200, {})) as never);
    expect(api.authStartUrl(REDIRECT)).toBe(
      `http://x/v1/auth/start?redirect_uri=${encodeURIComponent(REDIRECT)}`,
    );
  });
});
