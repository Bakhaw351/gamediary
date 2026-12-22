import { getIgdbToken, invalidateIgdbToken } from "../app/api/games/igdb-token.js";

/* Shared IGDB queries for the home page (SSR in app/page.js + /api/games/home).
   Everything is computed relative to "now", so sections roll over by themselves
   every time the page is revalidated. */

export const FIELDS =
  "fields name,cover.url,first_release_date,rating,total_rating_count,aggregated_rating,aggregated_rating_count," +
  "genres.name,platforms.name,summary,videos.video_id,artworks.image_id,screenshots.image_id,hypes;";

// Main games, remakes and remasters only — no DLC, bundles, ports, editions…
// themes 42 = Erotic: kept off every public list.
export const MAIN = "cover != null & game_type = (0,8,9) & version_parent = null & themes != (42)";

const DAY = 86400;

export async function igdb(body, opts = {}) {
  const { retries = 4, revalidate = 1800 } = typeof opts === "number" ? { retries: opts } : opts;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const token = await getIgdbToken();
      const res = await fetch("https://api.igdb.com/v4/games", {
        method: "POST",
        headers: {
          "Client-ID": process.env.TWITCH_CLIENT_ID,
          "Authorization": `Bearer ${token}`,
          "Content-Type": "text/plain",
        },
        body,
        next: { revalidate },
      });
      if (res.status === 401) { invalidateIgdbToken(); throw new Error("IGDB 401"); }
      if (res.status === 429 || res.status >= 500) throw new Error(`IGDB ${res.status}`);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch (e) {
      if (attempt === retries) { console.error("igdb-home:", e.message); return []; }
      await new Promise(r => setTimeout(r, 900 * (attempt + 1) + Math.random() * 600));
    }
  }
  return [];
}

/* Bayesian average: a 98% game with 20 votes shouldn't beat a 96% game with 400. */
const weighted = (g, m = 80, C = 72) => {
  const v = g.total_rating_count || 0;
  const R = g.rating || 0;
  return (v / (v + m)) * R + (m / (v + m)) * C;
};

export async function getHomeSections() {
  const now = Math.floor(Date.now() / 1000);

  // Sequential-ish (2 at a time) to stay under IGDB's 4 req/s limit
  const [yearPool, trending] = await Promise.all([
    igdb(`${FIELDS} where ${MAIN} & first_release_date > ${now - 365 * DAY} & first_release_date < ${now} & total_rating_count >= 20 & rating > 70; sort total_rating_count desc; limit 100;`),
    igdb(`${FIELDS} where ${MAIN} & first_release_date > ${now - 120 * DAY} & first_release_date < ${now} & total_rating_count > 3; sort total_rating_count desc; limit 24;`),
  ]);
  const [upcoming, gems, classics] = await Promise.all([
    igdb(`${FIELDS} where ${MAIN} & first_release_date > ${now} & first_release_date < ${now + 540 * DAY} & hypes > 5; sort hypes desc; limit 40;`),
    igdb(`${FIELDS} where cover != null & game_type = 0 & version_parent = null & themes != (42) & first_release_date > ${now - 10 * 365 * DAY} & aggregated_rating >= 82 & aggregated_rating_count >= 4 & total_rating_count >= 15 & total_rating_count <= 300; sort aggregated_rating desc; limit 24;`),
    igdb(`${FIELDS} where ${MAIN} & rating > 75 & total_rating_count > 200; sort total_rating_count desc; limit 20;`),
  ]);

  const yearBest = yearPool
    .map(g => ({ ...g, _score: weighted(g) }))
    .sort((a, b) => b._score - a._score)
    .slice(0, 10);

  const inYear = new Set(yearBest.map(g => g.id));
  return {
    yearBest,
    trending: trending.filter(g => !inYear.has(g.id)).slice(0, 20),
    upcoming: upcoming.sort((a, b) => a.first_release_date - b.first_release_date).slice(0, 24),
    gems,
    top: classics,
    generatedAt: now,
  };
}

export const sectionsAreEmpty = s =>
  !s || (s.yearBest.length === 0 && s.trending.length === 0 && s.top.length === 0);
