import type { Plan } from "@tlda/shared";

/** 'pass' only while pass_expires_at is strictly after now. */
export function planOf(user: { pass_expires_at: string | null }, at: Date): Plan {
  if (!user.pass_expires_at) return "free";
  const exp = Date.parse(user.pass_expires_at);
  return Number.isFinite(exp) && exp > at.getTime() ? "pass" : "free";
}
