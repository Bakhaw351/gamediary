import { getIgdbToken } from "../app/api/games/igdb-token.js";

export const TOP_GAMES_QUERY =
  "fields id,name,first_release_date; where cover != null & rating > 75 & total_rating_count > 200 & parent_game = null & version_parent = null; sort total_rating_count desc; limit 200;";

export async function fetchTop200Games({ retries = 4, baseDelay = 2000 } = {}) {
  const token = await getIgdbToken();
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch("https://api.igdb.com/v4/games", {
      method: "POST",
      headers: {
        "Client-ID": process.env.TWITCH_CLIENT_ID,
        "Authorization": `Bearer ${token}`,
        "Content-Type": "text/plain",
      },
      body: TOP_GAMES_QUERY,
    });
    if (res.status === 429 && attempt < retries) {
      await new Promise(r => setTimeout(r, baseDelay * (attempt + 1)));
      continue;
    }
    if (!res.ok) throw new Error(`IGDB ${res.status}`);
    const games = await res.json();
    if (!Array.isArray(games)) throw new Error(`IGDB non-array: ${JSON.stringify(games).slice(0, 120)}`);
    return games;
  }
  throw new Error("IGDB 429 after retries");
}

export function gameToSlug(g) {
  return g.id + "-" + (g.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
