import type { HeaderProps } from "../../ui";
import type { AppState, AppStore } from "../../state/store";

const DAY_MS = 86_400_000;

export function daysLeft(passExpiresAt: string | null, now: Date): number | undefined {
  if (!passExpiresAt) return undefined;
  return Math.max(0, Math.ceil((new Date(passExpiresAt).getTime() - now.getTime()) / DAY_MS));
}

/** Wordmark + plan badge + History + Settings. */
export function brandHeader(s: AppState, app: AppStore): HeaderProps {
  const pass = s.me?.user.plan === "pass";
  return {
    variant: "brand",
    plan: pass
      ? { plan: "pass", daysLeft: daysLeft(s.me?.user.passExpiresAt ?? null, new Date()) }
      : { plan: "free" },
    onHistory: () => void app.openTracker(),
    onSettings: () => app.openSettings(),
  };
}
