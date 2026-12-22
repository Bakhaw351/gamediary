import { fetchTop200Games, gameToSlug } from "../lib/igdb-top-games.js";
import { GENRES, yearWindow, monthWindow, monthSlug } from "../lib/igdb-seo.js";

export const revalidate = 86400;

const BASE = "https://joystick-log.com";

export default async function sitemap() {
  const home = { url: BASE, lastModified: new Date(), changeFrequency: "daily", priority: 1 };
  const now = new Date();
  const seo = [
    { url: `${BASE}/classements`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${BASE}/recap`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    ...yearWindow().map(y => ({ url: `${BASE}/meilleurs-jeux/${y}`, lastModified: now, changeFrequency: y === now.getFullYear() ? "daily" : "monthly", priority: 0.8 })),
    ...monthWindow().map(m => ({ url: `${BASE}/sorties/${monthSlug(m.year, m.month)}`, lastModified: now, changeFrequency: "daily", priority: 0.8 })),
    ...Object.keys(GENRES).map(s => ({ url: `${BASE}/genre/${s}`, lastModified: now, changeFrequency: "weekly", priority: 0.7 })),
  ];

  try {
    const games = await fetchTop200Games();
    const gameUrls = games.map(g => ({
      url: `${BASE}/game/${gameToSlug(g)}`,
      lastModified: g.first_release_date ? new Date(g.first_release_date * 1000) : new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    }));
    return [home, ...seo, ...gameUrls];
  } catch (e) {
    console.error("sitemap: fetchTop200Games failed", e);
    return [home, ...seo];
  }
}
