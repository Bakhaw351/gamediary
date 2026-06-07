import HomeClient from "./HomeClient";
import { getIgdbToken } from "./api/games/igdb-token.js";
import { createClient } from "@supabase/supabase-js";

export const revalidate = 3600;

const formatCover  = (url) => url ? `https:${url.replace("t_thumb", "t_cover_big_2x")}` : null;
const formatRating = (r)   => r   ? Math.min(10, Math.round(r / 10)) : null;
const formatYear   = (ts)  => ts  ? new Date(ts * 1000).getFullYear() : "—";

const TOP_BODY = "fields name,cover.url,first_release_date,rating,total_rating_count,aggregated_rating,aggregated_rating_count,genres.name,platforms.name,summary,videos.video_id; where cover != null & parent_game = null & rating > 75 & total_rating_count > 200; sort total_rating_count desc; limit 12;";

async function fetchInitialTop() {
  for (let attempt = 0; attempt <= 4; attempt++) {
    try {
      const token = await getIgdbToken();
      const res = await fetch("https://api.igdb.com/v4/games", {
        method: "POST",
        headers: {
          "Client-ID": process.env.TWITCH_CLIENT_ID,
          "Authorization": `Bearer ${token}`,
          "Content-Type": "text/plain",
        },
        body: TOP_BODY,
        next: { revalidate: 3600 },
      });
      if (res.status === 429 && attempt < 4) {
        await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
        continue;
      }
      if (!res.ok) { console.error("fetchInitialTop IGDB", res.status); return []; }
      const data = await res.json();
      if (!Array.isArray(data)) { console.error("fetchInitialTop non-array", JSON.stringify(data).slice(0, 120)); return []; }
      return data
        .map(g => ({
          id:          g.id,
          title:       g.name || "Inconnu",
          platform:    g.platforms?.[0]?.name || null,
          allPlatforms: g.platforms?.map(p => p.name) || [],
          year:        formatYear(g.first_release_date),
          genre:       g.genres?.[0]?.name || null,
          cover:       formatCover(g.cover?.url),
          rating:      formatRating(g.rating),
          pressRating: g.aggregated_rating ? Math.round(g.aggregated_rating) : null,
          pressCount:  g.aggregated_rating_count || 0,
          reviews:     g.total_rating_count || 0,
          tags:        g.genres?.map(x => x.name)?.slice(0, 4) || [],
          summary:     g.summary || "",
          videoId:     g.videos?.[0]?.video_id || null,
        }))
        .filter(g => g.cover && g.rating);
    } catch (e) {
      if (attempt === 4) { console.error("fetchInitialTop exception", e); return []; }
      await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  return [];
}

async function fetchInitialNews() {
  try {
    const BASE = process.env.NEXT_PUBLIC_BASE_URL || "https://joystick-log.com";
    const res = await fetch(`${BASE}/api/gaming-news`, { next: { revalidate: 300 } });
    const d = await res.json();
    return d.items || [];
  } catch { return []; }
}

async function fetchInitialStats() {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    );
    const { data } = await supabase.rpc("get_community_stats");
    if (!data) return null;
    return { ratings: data.ratings ?? 0, tracked: data.tracked ?? 0 };
  } catch { return null; }
}

export default async function Page() {
  const [topResult, newsResult, statsResult] = await Promise.allSettled([
    fetchInitialTop(),
    fetchInitialNews(),
    fetchInitialStats(),
  ]);

  const initialTopGames = topResult.status === "fulfilled" ? topResult.value : [];
  const initialNews     = newsResult.status === "fulfilled" ? newsResult.value : [];
  const initialStats    = statsResult.status === "fulfilled" ? statsResult.value : null;

  console.log(`[page.js SSR] topGames=${initialTopGames.length} news=${initialNews.length} stats=${JSON.stringify(initialStats)}`);

  return (
    <HomeClient
      initialTopGames={initialTopGames}
      initialNews={initialNews}
      initialCommunityStats={initialStats}
    />
  );
}
