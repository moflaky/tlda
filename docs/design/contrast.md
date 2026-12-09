# Contrast (WCAG 2.1 AA)

Every text and UI colour pair the panel draws, computed from `packages/ui/tokens.css` by
`packages/ui/test/contrast.test.ts` (which fails the build if one drops below its minimum).
Regenerate with `WRITE_CONTRAST=1 pnpm --filter @tlda/ui test`. Text needs 4.5:1; UI parts and large
text need 3:1. `marker/card` means the translucent marker composited over the card.

| Pair | Used for | Needs | Light | Dark |
|---|---|---|---|---|
| `ink` on `paper` | body text on the app ground | 4.5:1 | 16.61 | 15.87 |
| `ink` on `card` | text on cards | 4.5:1 | 18.11 | 14.51 |
| `ink-2` on `paper` | secondary text | 4.5:1 | 9.38 | 10.68 |
| `ink-2` on `card` | secondary text on cards | 4.5:1 | 10.22 | 9.77 |
| `graphite` on `paper` | labels, meta | 4.5:1 | 5.88 | 6.72 |
| `graphite` on `card` | labels, meta on cards | 4.5:1 | 6.42 | 6.15 |
| `graphite` on `skeleton` | meta on a tile | 4.5:1 | 5.48 | 5.50 |
| `ink-2` on `skeleton` | score tile under 60 | 4.5:1 | 8.73 | 8.74 |
| `card` on `ink` | text on ink (pill, toast, primary button) | 4.5:1 | 18.11 | 14.51 |
| `paper` on `ink` | text on ink | 4.5:1 | 16.61 | 15.87 |
| `on-highlight` on `highlight` | text on a solid highlight (button, chip, tile) | 4.5:1 | 14.23 | 14.23 |
| `ink` on `marker/card` | key phrase over the marker | 4.5:1 | 14.23 | 5.74 |
| `ink` on `marker/paper` | key phrase over the marker, on paper | 4.5:1 | 14.23 | 6.30 |
| `ink` on `highlight-soft` | pipeline selected, nudge | 4.5:1 | 17.36 | 12.52 |
| `ink-2` on `highlight-soft` | tip cards | 4.5:1 | 9.80 | 8.43 |
| `match-ink` on `match-soft` | score tile 60+, chips | 4.5:1 | 7.59 | 8.07 |
| `match-ink` on `card` | positive gist | 4.5:1 | 8.82 | 9.14 |
| `flag-ink` on `flag-soft` | flag chip, banner | 4.5:1 | 5.72 | 7.60 |
| `flag-ink` on `card` | attention text, Ghost: high | 4.5:1 | 6.61 | 8.52 |
| `flag-ink` on `paper` | attention text on paper | 4.5:1 | 6.06 | 9.32 |
| `warn` on `card` | Ghost: med | 4.5:1 | 5.51 | 8.38 |
| `warn` on `paper` | Ghost: med on paper | 4.5:1 | 5.05 | 9.17 |
| `match` on `card` | UI: focus ring, ring value, status dot | 3:1 | 5.94 | 6.38 |
| `flag` on `card` | UI: status dot, alert rule | 3:1 | 4.30 | 6.46 |
| `good` on `card` | UI: Offer status dot | 3:1 | 3.45 | 8.19 |
| `graphite` on `card` | UI: Withdrawn dot, icons | 3:1 | 6.42 | 6.15 |

The yellow Interviewing dot is decorative (the word beside it carries the status): 1.3:1 on a white
card in light, well above 3:1 in dark. Hairlines (`--tl-rule`, `--tl-rule-strong`) are not text and
carry no information on their own; every state they separate is also stated in words or an icon.
