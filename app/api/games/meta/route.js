import { igdb } from "@/lib/igdb-home";

// Lightweight metadata (genres, release date) for a list of IGDB ids — used by /recap.
export async function GET(request) {
  const ids = (new URL(request.url).searchParams.get("ids") || "")
    .split(",").map(x => x.trim()).filter(x => /^\d{1,9}$/.test(x)).slice(0, 300);
  if (ids.length === 0) return Response.json([]);
  const data = await igdb(
    `fields id,genres.name,first_release_date; where id = (${ids.join(",")}); limit ${ids.length};`,
    { retries: 2, revalidate: 86400 }
  );
  return Response.json(
    data.map(g => ({ id: g.id, genres: (g.genres || []).map(x => x.name), released: g.first_release_date || null })),
    { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } }
  );
}
