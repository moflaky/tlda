import { z } from "zod";

/* ───────────── ATS ───────────── */

export const AtsProviderSchema = z.enum(["greenhouse", "lever", "ashby"]);
export type AtsProvider = z.infer<typeof AtsProviderSchema>;

/* ───────────── Errors ───────────── */

export const ErrorCodeSchema = z.enum([
  "not_found",
  "rate_limited",
  "bad_request",
  "service_paused",
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    resetsAt: z.string().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
