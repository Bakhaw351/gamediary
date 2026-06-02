import { getIgdbToken } from "./api/games/igdb-token.js";

const BASE = "https://joystick-log.com";

export default async function sitemap() {
  const staticUrls = [
    { url: BASE, lastModified: new Date(), changeFrequency: "daily", priority: 1 },
  ];

  try {
    const token = await getIgdbToken();
    const res = await fetch("https://api.igdb.com/v4/games", {
      method: "POST",
      headers: {
        "Client-ID": process.env.TWITCH_CLIENT_ID,
        "Authorization": `Bearer ${token}`,
        "Content-Type": "text/plain",
      },
      body: "fields id,name,first_release_date; where cover != null & rating > 75 & total_rating_count > 200 & parent_game = null; sort total_rating_count desc; limit 200;",
    });
    const games = await res.json();
    if (!Array.isArray(games)) return staticUrls;

    const gameUrls = games.map(g => ({
      url: BASE + "/game/" + g.id + "-" + (g.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
      lastModified: g.first_release_date ? new Date(g.first_release_date * 1000) : new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    }));

    return [...staticUrls, ...gameUrls];
  } catch {
    return staticUrls;
  }
}
