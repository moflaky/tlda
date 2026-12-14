/** Atom 1.0 writer for the company feed. Hand-rolled: a handful of elements, strict escaping. */

/** Characters XML 1.0 does not allow are dropped; the five markup characters are escaped. */
export function xmlEscape(text: string): string {
  return (
    text
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;")
  );
}

export interface AtomEntry {
  id: string;
  title: string;
  updated: string;
  link: string;
  summary: string;
}

export interface AtomFeed {
  id: string;
  title: string;
  updated: string;
  selfLink: string;
  alternateLink: string;
  entries: AtomEntry[];
}

export function renderAtom(feed: AtomFeed): string {
  const e = xmlEscape;
  const entries = feed.entries
    .map(
      (x) =>
        `  <entry>\n    <id>${e(x.id)}</id>\n    <title>${e(x.title)}</title>\n    <updated>${e(x.updated)}</updated>\n    <link rel="alternate" href="${e(x.link)}"/>\n    <summary>${e(x.summary)}</summary>\n  </entry>`,
    )
    .join("\n");
  return (
    `<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom">\n` +
    `  <id>${e(feed.id)}</id>\n  <title>${e(feed.title)}</title>\n  <updated>${e(feed.updated)}</updated>\n` +
    `  <link rel="self" href="${e(feed.selfLink)}"/>\n  <link rel="alternate" href="${e(feed.alternateLink)}"/>\n` +
    (entries ? entries + "\n" : "") +
    `</feed>\n`
  );
}
