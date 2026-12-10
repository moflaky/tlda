import { SpinnerIcon } from "../../ui/icons";
import { FOCUS, cx } from "../../ui/cx";

const fill = (name: string) => ({ fill: `var(--brand-google-${name})` });

/** Google's multicolour "G" (colours are the named --brand-google-* tokens in styles.css). */
export function GoogleG() {
  return (
    <svg
      viewBox="0 0 48 48"
      width="18"
      height="18"
      aria-hidden="true"
      focusable="false"
      className="flex-none"
    >
      <path
        style={fill("red")}
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        style={fill("blue")}
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        style={fill("yellow")}
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        style={fill("green")}
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

/**
 * Google's neutral sign-in button (light, or Google's dark variant in dark mode): 1px outline, 18px G with a 10px
 * gap, Roboto Medium 14/20. 44px tall so it also meets our touch target.
 */
export function GoogleButton({ loading, onClick }: { loading: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={loading}
      aria-busy={loading || undefined}
      onClick={onClick}
      className={cx(
        "font-google flex min-h-touch w-full items-center justify-center gap-3 rounded-control border border-[var(--brand-google-btn-border)] bg-[var(--brand-google-btn-bg)] px-3 text-[var(--brand-google-btn-text)] disabled:cursor-default disabled:opacity-60",
        FOCUS,
      )}
    >
      {loading ? <SpinnerIcon /> : <GoogleG />}
      <span>{loading ? "Signing in…" : "Continue with Google"}</span>
    </button>
  );
}
