import type { AuthResponse } from "@tlda/shared";

/** Messages the panel shows verbatim. `code` follows the ApiError convention used by errorInfo(). */
export class SignInError extends Error {
  constructor(
    readonly code: "cancelled" | "sign_in_failed" | "account_flagged" | "signup_limit",
    message: string,
  ) {
    super(message);
    this.name = "SignInError";
  }
}

const MESSAGES = {
  cancelled: "Sign-in was cancelled.",
  sign_in_failed: "Google sign-in didn't work. Try again.",
  account_flagged: "Your account is paused. Contact support.",
  signup_limit: "Too many new accounts from this network today",
} as const;

const MAX_SERVER_MESSAGE = 120;

/** The server's sentence as plain text: no control characters or markup, at most ~120 chars. */
export function plainServerMessage(raw: string | undefined, fallback: string): string {
  const text = (raw ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return fallback;
  return text.length > MAX_SERVER_MESSAGE ? `${text.slice(0, MAX_SERVER_MESSAGE - 1)}…` : text;
}

export interface IdentityApi {
  getRedirectURL(): string;
  launchWebAuthFlow(details: { url: string; interactive: boolean }): Promise<string | undefined>;
}

export interface GoogleSignInDeps {
  identity: IdentityApi;
  startUrl: (redirectUri: string) => string;
  exchange: (code: string) => Promise<AuthResponse>;
}

/** Reads `code` / `error` from the redirect the Worker sends back (#code=… or #error=…). */
export function parseAuthRedirect(redirect: string | undefined): {
  code?: string;
  error?: string;
  message?: string;
} {
  if (!redirect) return {};
  try {
    const params = new URLSearchParams(new URL(redirect).hash.slice(1));
    const code = params.get("code");
    const error = params.get("error");
    const message = params.get("message"); // URLSearchParams decodes + and %XX
    return {
      ...(code ? { code } : {}),
      ...(error ? { error } : {}),
      ...(message ? { message } : {}),
    };
  } catch {
    return {};
  }
}

export function createGoogleSignIn({ identity, startUrl, exchange }: GoogleSignInDeps) {
  return async function googleSignIn(): Promise<AuthResponse> {
    const redirectUri = identity.getRedirectURL();
    let redirect: string | undefined;
    try {
      redirect = await identity.launchWebAuthFlow({
        url: startUrl(redirectUri),
        interactive: true,
      });
    } catch {
      // Closing the window rejects ("The user did not approve access."); so does a network failure.
      throw new SignInError("cancelled", MESSAGES.cancelled);
    }
    const { code, error, message } = parseAuthRedirect(redirect);
    if (error === "cancelled") throw new SignInError("cancelled", MESSAGES.cancelled);
    if (error === "account_flagged") {
      throw new SignInError("account_flagged", MESSAGES.account_flagged);
    }
    if (error === "signup_limit") {
      throw new SignInError("signup_limit", plainServerMessage(message, MESSAGES.signup_limit));
    }
    if (!code) throw new SignInError("sign_in_failed", MESSAGES.sign_in_failed);
    return exchange(code);
  };
}
