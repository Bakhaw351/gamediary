import { fetchTop200Games, gameToSlug } from "../lib/igdb-top-games.js";

export const revalidate = 86400;

const BASE = "https://joystick-log.com";

export default async function sitemap() {
  const home = { url: BASE, lastModified: new Date(), changeFrequency: "daily", priority: 1 };

  try {
    const games = await fetchTop200Games();
    const gameUrls = games.map(g => ({
      url: `${BASE}/game/${gameToSlug(g)}`,
      lastModified: g.first_release_date ? new Date(g.first_release_date * 1000) : new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    }));
    return [home, ...gameUrls];
  } catch (e) {
    console.error("sitemap: fetchTop200Games failed", e);
    return [home];
  }
}
