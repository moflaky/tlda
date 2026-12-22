# Contrast (WCAG 2.1 AA)

Every text and UI colour pair the site draws, computed from `packages/ui/tokens.css` by
`packages/ui/test/contrast.test.ts` (which fails the build if one drops below its minimum).
Regenerate with `WRITE_CONTRAST=1 pnpm --filter @tlda/ui test`. Text needs 4.5:1; UI parts and large
text need 3:1. `a/b` means a composited over b.

| Pair | Used for | Needs | Light | Dark |
|---|---|---|---|---|
| `ink` on `paper` | body text and headlines on the page | 4.5:1 | 17.08 | 17.16 |
| `ink` on `card` | text in inputs, menus and the segmented control | 4.5:1 | 17.79 | 15.62 |
| `ink` on `paper-2` | text in a hovered table row | 4.5:1 | 15.81 | 14.28 |
| `ink` on `accent-soft` | text in the active suggestion or selected row | 4.5:1 | 15.17 | 12.39 |
| `ink-2` on `paper` | secondary text, sub line, table company names | 4.5:1 | 8.19 | 10.31 |
| `ink-2` on `card` | secondary text in menus and the segmented control | 4.5:1 | 8.53 | 9.38 |
| `ink-2` on `paper-2` | secondary text in a hovered table row | 4.5:1 | 7.58 | 8.58 |
| `ink-2` on `accent-soft` | secondary text in the active suggestion | 4.5:1 | 7.27 | 7.44 |
| `ink-3` on `paper` | table headings, times, axis text, not-listed tag | 4.5:1 | 6.59 | 7.76 |
| `ink-3` on `card` | placeholder and hints in inputs | 4.5:1 | 6.87 | 7.07 |
| `ink-3` on `paper-2` | 'not listed' tag, headings in a hovered row | 4.5:1 | 6.10 | 6.46 |
| `paper` on `ink` | text on the primary button and the active segment | 4.5:1 | 17.08 | 17.16 |
| `accent` on `paper` | links and the more link | 4.5:1 | 6.25 | 9.21 |
| `accent` on `card` | links in menus | 4.5:1 | 6.52 | 8.38 |
| `new` on `new-bg` | age pill under 1 month, pay tag | 4.5:1 | 5.04 | 7.04 |
| `mid` on `mid-bg` | age pill 1 to 3 months | 4.5:1 | 5.21 | 6.85 |
| `old` on `old-bg` | age pill 3 to 12 months | 4.5:1 | 5.37 | 7.51 |
| `long` on `long-bg` | age pill over 1 year | 4.5:1 | 5.41 | 6.12 |
| `repost` on `repost-bg` | reposted tag | 4.5:1 | 5.55 | 6.64 |
| `new` on `paper` | opened figures, pay share, median pay | 4.5:1 | 5.44 | 9.50 |
| `long` on `paper` | closed figures, net down | 4.5:1 | 6.15 | 7.96 |
| `repost` on `paper` | reposted marks on the page | 4.5:1 | 6.13 | 8.65 |
| `new` on `paper-2` | opened figures in a hovered row | 4.5:1 | 5.04 | 7.90 |
| `long` on `paper-2` | closed figures in a hovered row | 4.5:1 | 5.70 | 6.62 |
| `new` on `accent-soft` | UI: bar fill on a selected row | 3:1 | 4.84 | 6.86 |
| `accent` on `paper` | UI: focus ring, chart line, search focus border | 3:1 | 6.25 | 9.21 |
| `new` on `paper-2` | UI: bar fill, young postings | 3:1 | 5.04 | 7.90 |
| `mid` on `paper-2` | UI: bar fill, 1 to 3 months | 3:1 | 5.26 | 7.58 |
| `old` on `paper-2` | UI: bar fill, 3 to 12 months | 3:1 | 5.46 | 8.51 |
| `long` on `paper-2` | UI: bar fill, over 1 year; closed bars | 3:1 | 5.70 | 6.62 |
| `accent` on `paper-2` | UI: bar fill in the accent | 3:1 | 5.79 | 7.66 |
| `ink-3` on `paper-2` | UI: neutral bar fill | 3:1 | 6.10 | 6.46 |
| `new` on `paper` | UI: opened bars and dots, pay median marker | 3:1 | 5.44 | 9.50 |
| `line` on `paper` | UI: input outline on paper | 3:1 | 3.51 | 3.79 |
| `line` on `card` | UI: input outline on a card | 3:1 | 3.66 | 3.45 |
| `ink` on `paper` | UI: segmented control border and active fill | 3:1 | 17.08 | 17.16 |
| `accent` on `paper-2` | links on a quiet chip or a hovered row | 4.5:1 | 5.79 | 7.66 |
| `accent` on `accent-soft` | links in the active suggestion | 4.5:1 | 5.56 | 6.65 |
| `on-coral` on `coral` | hero headline and text, logo, buttons, price tag | 4.5:1 | 6.62 | 5.48 |
| `on-coral` on `ray/coral` | hero headline and text where a sunburst ray passes under it | 4.5:1 | 7.48 | 6.17 |
| `ink` on `glass/coral` | header links over the coral field | 4.5:1 | 12.32 | 10.34 |
| `ink` on `glass/slip` | header links over white stickers and the receipt | 4.5:1 | 17.15 | 5.70 |
| `ink` on `glass/band` | header links over a dark band or button | 4.5:1 | 7.94 | 16.07 |
| `ink` on `glass/ink` | header links over large text | 4.5:1 | 7.94 | 6.01 |
| `edge` on `paper` | UI: border and solid edge of the filter bar and job cards | 3:1 | 13.30 | 3.34 |
| `edge` on `card` | UI: border of the filter bar and job cards, seen from inside | 3:1 | 13.85 | 3.04 |
| `on-coral` on `tile-1` | company monogram, tile 1 | 4.5:1 | 8.73 | 8.73 |
| `on-coral` on `tile-2` | company monogram, tile 2 | 4.5:1 | 9.57 | 9.57 |
| `on-coral` on `tile-3` | company monogram, tile 3 | 4.5:1 | 9.25 | 9.25 |
| `on-coral` on `tile-4` | company monogram, tile 4 | 4.5:1 | 8.77 | 8.77 |
| `on-coral` on `tile-5` | company monogram, tile 5 | 4.5:1 | 8.96 | 8.96 |
| `on-coral` on `tile-6` | company monogram, tile 6 | 4.5:1 | 8.66 | 8.66 |
| `on-coral` on `slip` | text in the hero search box | 4.5:1 | 17.70 | 17.70 |
| `slip-2` on `slip` | placeholder in the hero search box, receipt small print | 4.5:1 | 7.29 | 7.29 |
| `slip-ink` on `slip` | receipt text | 4.5:1 | 16.90 | 16.90 |
| `slip` on `band` | text on the hero search button | 4.5:1 | 17.29 | 14.73 |
| `on-band` on `band` | text on the dark band and the footer | 4.5:1 | 17.08 | 13.48 |
| `on-band-2` on `band` | secondary text on the dark band and the footer | 4.5:1 | 9.50 | 8.09 |
| `on-band` on `band` | UI: focus ring on a dark band | 3:1 | 17.08 | 13.48 |
| `coral` on `band` | UI: price tag and buttons on the dark band | 3:1 | 6.47 | 4.56 |
| `on-coral` on `coral` | UI: focus ring on the coral hero and its buttons | 3:1 | 6.62 | 5.48 |
| `ink` on `paper-2` | UI: range-bar offer dot on its track | 3:1 | 15.81 | 14.28 |

Hairlines (`--tl-rule`) are gridlines and separators, not text. They carry no information on their own:
every value is also printed as text or sits in a table. `--tl-rule-strong` outlines inputs (3:1).
