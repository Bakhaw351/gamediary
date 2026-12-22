// RSS news shared by the home page (SSR) and /api/gaming-news.

const FEEDS = [
  { url: "https://www.jeuxvideo.com/rss/rss.xml",          source: "JVC" },
  { url: "https://www.eurogamer.net/feed",                  source: "Eurogamer" },
  { url: "https://www.rockpapershotgun.com/feed",           source: "RPS" },
  { url: "https://kotaku.com/rss",                          source: "Kotaku" },
];

function parseRSS(xml, source) {
  const items = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/g) || [];
  for (const block of blocks.slice(0, 8)) {
    const get = (tag) =>
      block.match(new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>`))?.[1]?.trim() ||
      block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`))?.[1]?.trim() || "";

    const decodeHtml = (s) => s
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ""; } })
      .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch { return ""; } })
      .replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">")
      .replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#039;/g,"'");
    const title = decodeHtml(get("title"));
    // Links end up in href: only plain http(s) URLs, never javascript: or data:.
    const rawLink = (get("link") || get("guid")).replace(/&amp;/g, "&");
    const link = /^https?:\/\//i.test(rawLink) ? rawLink : "";
    const date  = get("pubDate");
    const desc  = decodeHtml(get("description").replace(/<[^>]+>/g,"")).slice(0,120);

    const image =
      block.match(/media:content[^>]*url="([^"]+)"/)?.[1] ||
      block.match(/media:thumbnail[^>]*url="([^"]+)"/)?.[1] ||
      block.match(/enclosure[^>]*url="([^"]+)"[^>]*type="image/)?.[1] ||
      block.match(/<img[^>]*src="([^"]+)"/)?.[1] || null;

    if (title && link) items.push({ title, link, date, desc, image, source });
  }
  return items;
}

export async function getNews() {
  const results = await Promise.allSettled(
    FEEDS.map(async ({ url, source }) => {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; JoystickLog/1.0; RSS reader)",
          "Accept": "application/rss+xml, application/xml, text/xml, */*",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(8000),
        next: { revalidate: 300 },
      });
      if (!res.ok) throw new Error(`${source} ${res.status}`);
      const xml = await res.text();
      return parseRSS(xml, source);
    })
  );

  const proxy = (url) => url ? `/api/img-proxy?url=${encodeURIComponent(url)}` : null;

  const items = results
    .filter(r => r.status === "fulfilled")
    .flatMap(r => r.value)
    .map(item => ({ ...item, image: proxy(item.image) }))
    .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
    .slice(0, 24);

  return items;
}
