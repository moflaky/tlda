/** Join class names, dropping falsy values. */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/** Visible keyboard focus. The ring lives on the element so it also works inside a Shadow root. */
export const FOCUS = "focus-visible:outline-none focus-visible:shadow-focus";
