import type { ReactNode } from "react";
import { MonitorIcon, MoonIcon, SunIcon } from "../../ui/icons";
import { cx } from "../../ui/cx";
import { THEME_PREFS, type ThemePref } from "../../lib/theme";
import { useThemePref } from "../theme";

const OPTIONS: Record<ThemePref, { label: string; icon: ReactNode }> = {
  system: { label: "System", icon: <MonitorIcon /> },
  light: { label: "Light", icon: <SunIcon /> },
  dark: { label: "Dark", icon: <MoonIcon /> },
};

/** Settings > Appearance: System / Light / Dark. Real buttons with aria-pressed, 44px tall. */
export function ThemeSetting() {
  const { pref, resolved, choose } = useThemePref();
  return (
    <div className="flex flex-col gap-2">
      <div
        role="group"
        aria-label="Theme"
        className="grid grid-cols-3 gap-1 rounded-card border border-rule bg-paper p-1"
      >
        {THEME_PREFS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={pref === p}
            onClick={() => void choose(p)}
            className={cx(
              "inline-flex min-h-touch items-center justify-center gap-2 rounded-control font-ui text-sm font-semibold",
              "focus-visible:shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-match",
              pref === p
                ? "border border-rule-strong bg-card text-ink"
                : "border border-transparent text-ink-2 hover:bg-card",
            )}
          >
            {OPTIONS[p].icon}
            {OPTIONS[p].label}
          </button>
        ))}
      </div>
      <p className="font-ui text-xs text-graphite">
        {pref === "system"
          ? `System follows your computer's setting (now ${resolved}).`
          : `Always ${pref}.`}
      </p>
    </div>
  );
}
