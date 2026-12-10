# Contrast: non-text UI parts (WCAG 1.4.11, 3:1)

Extends `contrast.md` (text pairs, generated from `packages/ui/test/contrast.test.ts`; regenerating
that file does not touch this one). Checked by `apps/extension/test/contrastParts.test.ts`, and for
rendered text by `apps/extension/e2e/specs/contrast.spec.ts`.

| Part | Against | Used for | Light | Dark |
|---|---|---|---|---|
| `match` | `card` | focus ring on cards and buttons | 5.94 | 6.38 |
| `match` | `paper` | focus ring on the app ground | 5.45 | 6.98 |
| `match` | `highlight-soft` | focus ring inside the selected pipeline stage | 5.69 | 5.51 |
| `match` | `skeleton` | focus ring on a tile | 5.07 | 5.71 |
| `card` | `ink` | focus ring on the ink toast and the Undo bar | 18.11 | 14.51 |
| `graphite` | `card` | text field border, Interviewing dot edge, icons | 6.42 | 6.15 |
| `graphite` | `paper` | text field border on the app ground, icons | 5.88 | 6.72 |
| `flag` | `card` | Rejected dot | 4.30 | 6.46 |
| `good` | `card` | Offer dot | 3.45 | 8.19 |
| `match` | `card` | Applied dot | 5.94 | 6.38 |

## Fixed in P3-03

- **Interviewing dot (light):** `highlight` on a white card is 1.27:1. The dot keeps its yellow fill
  (mockup look) and gets a 1px `graphite` ring (6.42:1 on card), so its shape meets 3:1. The word
  beside it still carries the status. (`STATUS_DOT.interviewing` in `src/ui/StatusMenu.tsx`.)
- **Text fields** (tracker search, resume paste, cover letter, Confirm fields, dev email): the
  border was `rule` / `rule-strong` (1.3 to 1.5:1). It is now `graphite`.
- **Focus ring on ink surfaces:** the blue ring on the ink toast is 2.27:1 in dark. The Undo
  button and the on-page toast buttons ring in `card` instead (14.5 to 18.1:1). The on-page pill
  has a `card` halo between it and the blue ring, so the ring holds on any page colour.
- **Selected pipeline stage:** was a pale yellow fill only; the label is now also bold and `ink`.

## Not held to 3:1 (and why)

- Hairlines and card borders (`rule`, `rule-strong`): decoration; every state they separate is
  also in words or an icon.
- Button and chip borders where a text label names the control (Filter, Settings buttons).
- The score ring's track (`rule`): the number beside it states the score.
- Pipeline stage fill (`highlight-soft`): selection is also stated by `aria-pressed`, a bold label
  and the underline.
