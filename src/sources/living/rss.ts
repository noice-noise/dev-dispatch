export interface FeedItem {
  title: string;
  link: string;
  published: Date | null;
  summary: string;
}

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", ntilde: "ñ", eacute: "é",
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/** Element text: CDATA unwrapped, entities decoded (twice, for feeds that double-escape), tags stripped. */
function text(raw: string): string {
  const unwrapped = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  const once = decodeEntities(unwrapped).replace(/<[^>]*>/g, " ");
  return decodeEntities(once).replace(/\s+/g, " ").trim();
}

function tag(block: string, name: string): string {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? text(m[1]) : "";
}

/** RSS 2.0 items. Anything that is not RSS yields no items. */
export function parseRss(xml: string): FeedItem[] {
  return [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/g)].map(([block]) => {
    const date = tag(block, "pubDate");
    const published = date ? new Date(date) : null;
    return {
      title: tag(block, "title"),
      link: tag(block, "link"),
      published: published && !Number.isNaN(published.getTime()) ? published : null,
      summary: tag(block, "description"),
    };
  });
}
