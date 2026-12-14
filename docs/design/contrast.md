# Contrast (WCAG 2.1 AA)

Every text and UI colour pair the site draws, computed from `packages/ui/tokens.css` by
`packages/ui/test/contrast.test.ts` (which fails the build if one drops below its minimum).
Regenerate with `WRITE_CONTRAST=1 pnpm --filter @tlda/ui test`. Text needs 4.5:1; UI parts and large
text need 3:1. `marker/card` means the translucent marker composited over the card.

| Pair | Used for | Needs | Light | Dark |
|---|---|---|---|---|
| `ink` on `paper` | body text and headlines on the page | 4.5:1 | 16.45 | 16.03 |
| `ink` on `card` | text in inputs and menus | 4.5:1 | 18.08 | 14.98 |
| `ink` on `frame` | text on a feature band | 4.5:1 | 14.62 | 16.79 |
| `ink-2` on `paper` | secondary text, dek | 4.5:1 | 10.34 | 11.13 |
| `ink-2` on `card` | secondary text in menus | 4.5:1 | 11.36 | 10.40 |
| `ink-2` on `frame` | secondary text on a band | 4.5:1 | 9.19 | 11.66 |
| `graphite` on `paper` | kickers, captions, axis text | 4.5:1 | 6.35 | 6.71 |
| `graphite` on `card` | captions in menus and inputs | 4.5:1 | 6.98 | 6.27 |
| `graphite` on `frame` | captions on a band | 4.5:1 | 5.64 | 7.03 |
| `graphite` on `skeleton` | meta on a tile | 4.5:1 | 5.64 | 5.66 |
| `paper` on `ink` | text on ink (focus label, dark chip) | 4.5:1 | 16.45 | 16.03 |
| `on-accent` on `accent` | text on a solid accent button | 4.5:1 | 5.26 | 6.59 |
| `accent` on `paper` | the key number and accent links on the page | 4.5:1 | 4.78 | 6.59 |
| `accent` on `card` | accent text in menus | 4.5:1 | 5.26 | 6.16 |
| `accent-ink` on `paper` | small accent text, link hover | 4.5:1 | 6.20 | 8.28 |
| `accent-ink` on `accent-soft` | text on a quiet accent wash | 4.5:1 | 5.69 | 6.91 |
| `ink` on `accent-soft` | body text on a quiet accent wash | 4.5:1 | 15.09 | 13.38 |
| `ink` on `marker/paper` | key number over the marker | 4.5:1 | 11.84 | 9.02 |
| `series` on `paper` | chart series labels on the page | 4.5:1 | 6.52 | 8.16 |
| `series-ink` on `series-soft` | label on a series wash | 4.5:1 | 7.59 | 7.36 |
| `ink` on `series-soft` | text on a series wash | 4.5:1 | 14.85 | 11.87 |
| `warn` on `paper` | notice text | 4.5:1 | 5.25 | 9.31 |
| `good` on `card` | UI: positive dot (the word beside it carries the meaning) | 3:1 | 4.95 | 8.51 |
| `accent` on `paper` | UI: bars, rules and chart dots in the accent | 3:1 | 4.78 | 6.59 |
| `series` on `paper` | UI: chart line, bars | 3:1 | 6.52 | 8.16 |
| `graphite` on `paper` | UI: icons, closed-series bars | 3:1 | 6.35 | 6.71 |
| `rule-strong` on `paper` | UI: input outline on paper | 3:1 | 3.47 | 4.12 |
| `rule-strong` on `card` | UI: input outline on a card | 3:1 | 3.81 | 3.85 |
| `ink` on `paper` | UI: focus ring | 3:1 | 16.45 | 16.03 |

Hairlines (`--tl-rule`) are gridlines and separators, not text. They carry no information on their own:
every value is also printed as text or sits in a table. `--tl-rule-strong` outlines inputs (3:1).
