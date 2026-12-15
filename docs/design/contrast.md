# Contrast (WCAG 2.1 AA)

Every text and UI colour pair the site draws, computed from `packages/ui/tokens.css` by
`packages/ui/test/contrast.test.ts` (which fails the build if one drops below its minimum).
Regenerate with `WRITE_CONTRAST=1 pnpm --filter @tlda/ui test`. Text needs 4.5:1; UI parts and large
text need 3:1. `a/b` means a composited over b.

| Pair | Used for | Needs | Light | Dark |
|---|---|---|---|---|
| `ink` on `paper` | body text and headlines on the page | 4.5:1 | 16.13 | 16.04 |
| `ink` on `card` | text in inputs, menus and the segmented control | 4.5:1 | 16.70 | 15.19 |
| `ink` on `paper-2` | text in a hovered table row | 4.5:1 | 15.31 | 14.86 |
| `ink` on `accent-soft` | text in the active suggestion or selected row | 4.5:1 | 14.57 | 12.26 |
| `ink-2` on `paper` | secondary text, sub line, table company names | 4.5:1 | 6.81 | 8.91 |
| `ink-2` on `card` | secondary text in menus and the segmented control | 4.5:1 | 7.04 | 8.43 |
| `ink-2` on `paper-2` | secondary text in a hovered table row | 4.5:1 | 6.46 | 8.25 |
| `ink-2` on `accent-soft` | secondary text in the active suggestion | 4.5:1 | 6.15 | 6.81 |
| `ink-3` on `paper` | table headings, times, axis text, not-listed tag | 4.5:1 | 5.73 | 6.64 |
| `ink-3` on `card` | placeholder and hints in inputs | 4.5:1 | 5.93 | 6.28 |
| `ink-3` on `paper-2` | 'not listed' tag, headings in a hovered row | 4.5:1 | 5.44 | 6.15 |
| `paper` on `ink` | text on the primary button and the active segment | 4.5:1 | 16.13 | 16.04 |
| `accent` on `paper` | links and the more link | 4.5:1 | 4.89 | 7.70 |
| `accent` on `card` | links in menus | 4.5:1 | 5.06 | 7.29 |
| `new` on `new-bg` | age pill under 1 month, pay tag | 4.5:1 | 5.04 | 7.04 |
| `mid` on `mid-bg` | age pill 1 to 3 months | 4.5:1 | 5.21 | 6.85 |
| `old` on `old-bg` | age pill 3 to 12 months | 4.5:1 | 5.37 | 7.51 |
| `long` on `long-bg` | age pill over 1 year | 4.5:1 | 5.41 | 6.12 |
| `repost` on `repost-bg` | reposted tag | 4.5:1 | 5.55 | 6.64 |
| `new` on `paper` | opened figures, pay share, median pay | 4.5:1 | 5.42 | 9.41 |
| `long` on `paper` | closed figures, net down | 4.5:1 | 6.12 | 7.89 |
| `repost` on `paper` | reposted marks on the page | 4.5:1 | 6.10 | 8.57 |
| `new` on `paper-2` | opened figures in a hovered row | 4.5:1 | 5.14 | 8.72 |
| `long` on `paper-2` | closed figures in a hovered row | 4.5:1 | 5.81 | 7.31 |
| `new` on `accent-soft` | UI: bar fill on a selected row | 3:1 | 4.90 | 7.19 |
| `accent` on `paper` | UI: focus ring, chart line, search focus border | 3:1 | 4.89 | 7.70 |
| `new` on `paper-2` | UI: bar fill, young postings | 3:1 | 5.14 | 8.72 |
| `mid` on `paper-2` | UI: bar fill, 1 to 3 months | 3:1 | 5.36 | 8.37 |
| `old` on `paper-2` | UI: bar fill, 3 to 12 months | 3:1 | 5.57 | 9.38 |
| `long` on `paper-2` | UI: bar fill, over 1 year; closed bars | 3:1 | 5.81 | 7.31 |
| `accent` on `paper-2` | UI: bar fill in the accent | 3:1 | 4.64 | 7.13 |
| `ink-3` on `paper-2` | UI: neutral bar fill | 3:1 | 5.44 | 6.15 |
| `new` on `paper` | UI: opened bars and dots, pay median marker | 3:1 | 5.42 | 9.41 |
| `line` on `paper` | UI: input outline on paper | 3:1 | 3.48 | 3.78 |
| `line` on `card` | UI: input outline on a card | 3:1 | 3.60 | 3.58 |
| `ink` on `paper` | UI: segmented control border and active fill | 3:1 | 16.13 | 16.04 |

Hairlines (`--tl-rule`) are gridlines and separators, not text. They carry no information on their own:
every value is also printed as text or sits in a table. `--tl-rule-strong` outlines inputs (3:1).
