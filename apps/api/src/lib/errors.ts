import type { Context } from "hono";
import type { ApiError, ErrorCode } from "@tlda/shared";

export function errorBody(code: ErrorCode, message: string, resetsAt?: string): ApiError {
  return { error: resetsAt ? { code, message, resetsAt } : { code, message } };
}

export type ErrorStatus = 400 | 401 | 402 | 403 | 404 | 409 | 413 | 422 | 429 | 500 | 502 | 503;

export function apiError(
  c: Context,
  code: ErrorCode,
  message: string,
  status: ErrorStatus,
  resetsAt?: string,
): Response {
  return c.json(errorBody(code, message, resetsAt), status);
}

/** Throwable form for helpers below the route layer. */
export class HttpError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status: ErrorStatus,
    readonly resetsAt?: string,
  ) {
    super(message);
  }
}
