# Accessibility checklist (P3-03)

Automated: `pnpm e2e -- a11y.spec.ts` (axe-core, WCAG 2.x A/AA and best practices, light and dark;
the accessibility tree of every key state; keyboard paths). `A11Y_DUMP=1` writes the trees to
`docs/design/a11y-tree/`. Contrast: `contrast.md`, `contrast-ui-parts.md`.

## Done and checked by tests

- [x] **Keyboard, every screen.** Real buttons, links and inputs only; Tab order follows reading
  order; no trap (e2e walks welcome, job, results, tracker, settings).
- [x] **Menus** (Filter, row actions, status): menu-button pattern. ArrowDown/ArrowUp open, arrows
  move (wrapping), Home/End, one item in the Tab order (roving tabindex), Escape closes and returns
  focus to the trigger, Tab closes without dropping focus to the page.
- [x] **Focus ring** visible in light and dark (`match`, 5.1 to 7.0:1 on every surface it sits on;
  `card` on the ink toast and Undo bar).
- [x] **Screen change moves focus to the screen's `h1`** (`tabIndex -1`, no ring), only after the
  user has acted in the panel and only when the panel document has focus. Opening the panel, a pill
  click or a decode finishing on its own never pulls focus off the job page.
- [x] **Sheets** (How we check, How response rates unlock) take focus on open, close on Escape and
  give focus back to the link that opened them.
- [x] **One polite live region** (`data-testid="announcer"`): "Decode ready, fit score 74", "Decode
  ready" (no resume), "Deleted {title}. Undo is available." Not per SSE section. Errors use the
  banner's `role="alert"`; the offline line and session-ended notice are `role="status"`.
- [x] **Names, roles, states:** every icon button has `aria-label`; toggles are `role="switch"`;
  stage and theme buttons use `aria-pressed`; rows use `aria-expanded`; menus use `menuitem*` with
  `aria-checked`. e2e fails on any unnamed control.
- [x] **Touch targets** 44px (states audit).
- [x] **Contrast:** all text pairs 4.5:1 (3:1 large) and all non-text UI 3:1 in both themes.
- [x] **On-page pill and toast** (Shadow DOM): the pill is a labelled button, last in the page's Tab
  order, never takes focus; the toast never takes focus, is reachable with Tab, Escape inside it
  dismisses it and returns focus to the page element that had it.
- [x] **Reduced motion** respected (motion spec).
- [x] **Long text** truncates with the full text in `title` (Recent decodes included).

## Needs a human pass (not verifiable here)

- [ ] **NVDA + Chrome (Windows)** and **ChromeVox (Chromebook)**: walk welcome -> resume -> job ->
  decode -> results -> tracker -> settings. Listen for: heading read on each screen change; the
  announcer line read once, not twice with the focus move; "Applied to {company}?" toast read when
  it appears (it is a `role="status"` inserted with its text; some readers skip those, if so
  the toast needs a pre-existing region); menu items read with their checked state; the status
  chip and row actions read sensibly.
- [ ] **Side panel focus on open** with a real screen reader: confirm nothing is read twice.
- [ ] **Windows High Contrast / forced colors:** focus ring is a box-shadow (hidden in forced
  colors); the pipeline and theme buttons rely on it. Check an outline fallback is wanted.
- [ ] **200% zoom and 320px width** by hand (the states audit covers 320 px layout only).
