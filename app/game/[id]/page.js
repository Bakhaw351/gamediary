import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { getIgdbToken } from "../../api/games/igdb-token.js";
import { fetchTop200Games, gameToSlug } from "../../../lib/igdb-top-games.js";

export const revalidate = 86400;
export const dynamicParams = true;

const BASE = "https://joystick-log.com";

/* ── helpers ─────────────────────────────────────────────────── */
function parseId(rawParam) {
  const id = parseInt(String(rawParam).split("-")[0], 10);
  return Number.isFinite(id) && id > 0 ? id : null;
}

function slugify(id, name) {
  return "/game/" + id + "-" + (name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function coverUrl(url, size = "t_1080p") {
  if (!url) return null;
  return "https:" + url.replace(/t_[a-z_]+/, size);
}

/* One IGDB call per page (shared by generateMetadata + page), retried on rate limit.
   Returns the game, null if IGDB says it doesn't exist, or TRANSIENT if IGDB kept failing. */
const TRANSIENT = Symbol("transient");
const fetchGame = cache(async (igdbId) => {
  if (!igdbId) return null;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const token = await getIgdbToken();
      const res = await fetch("https://api.igdb.com/v4/games", {
        method: "POST",
        headers: {
          "Client-ID": process.env.TWITCH_CLIENT_ID,
          "Authorization": `Bearer ${token}`,
          "Content-Type": "text/plain",
        },
        body: `fields name,cover.url,first_release_date,genres.name,platforms.name,summary,rating,total_rating_count; where id = ${igdbId}; limit 1;`,
        next: { revalidate: 86400 },
      });
      if (res.status === 429 || res.status >= 500) throw new Error("IGDB " + res.status);
      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data) ? data[0] || null : null;
    } catch {
      await new Promise(r => setTimeout(r, 1200 * (attempt + 1) + Math.random() * 800));
    }
  }
  return TRANSIENT;
});

async function fetchRatings(gameId) {
  if (!gameId) return { count: 0, avg: null };
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  const { data } = await supabase
    .from("ratings")
    .select("rating")
    .eq("game_id", String(gameId))
    .not("rating", "is", null);
  if (!data || data.length === 0) return { count: 0, avg: null };
  const avg = data.reduce((s, r) => s + r.rating, 0) / data.length;
  return { count: data.length, avg: Math.round(avg * 10) / 10 };
}

/* ── generateStaticParams ─────────────────────────────────────── */
export async function generateStaticParams() {
  try {
    const games = await fetchTop200Games();
    return games.map(g => ({ id: gameToSlug(g) }));
  } catch {
    return [];
  }
}

/* ── generateMetadata ─────────────────────────────────────────── */
export async function generateMetadata({ params }) {
  const { id } = await params;
  const igdbId = parseId(id);
  const game = await fetchGame(igdbId);
  if (!game) return { title: "Jeu introuvable" };
  if (game === TRANSIENT) return { title: "Fiche jeu" };

  const title = `${game.name} : avis, notes et infos`;
  const description = game.summary
    ? game.summary.replace(/\n/g, " ").slice(0, 160)
    : `Découvrez ${game.name} sur JoystickLog : notes, critiques et avis de la communauté.`;
  const image = coverUrl(game.cover?.url, "t_1080p");

  return {
    title,
    description,
    alternates: { canonical: slugify(igdbId, game.name) },
    openGraph: {
      title,
      description,
      url: `${BASE}${slugify(igdbId, game.name)}`,
      siteName: "JoystickLog",
      type: "website",
      ...(image ? { images: [{ url: image, width: 1080, height: 1440, alt: game.name }] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
  };
}

/* ── page ─────────────────────────────────────────────────────── */
export default async function GamePage({ params }) {
  const { id } = await params;
  const igdbId = parseId(id);
  const [game, { count, avg }] = await Promise.all([
    fetchGame(igdbId),
    fetchRatings(igdbId),
  ]);

  if (!game) notFound();
  if (game === TRANSIENT) {
    // At runtime, throwing keeps the last good cached page (ISR) instead of caching a broken one.
    if (process.env.NEXT_PHASE !== "phase-production-build") throw new Error(`IGDB unavailable for game ${igdbId}`);
    return (
      <main className="gp-wrap" style={{ padding: "80px 22px", textAlign: "center" }}>
        <p>Impossible de charger ce jeu pour le moment.</p>
        <p><Link href={`/?game=${igdbId}`}>Ouvrir la fiche sur JoystickLog</Link></p>
      </main>
    );
  }
  // One URL per game: /game/72-anything → /game/72-portal-2
  if (String(id) !== slugify(igdbId, game.name).slice("/game/".length)) permanentRedirect(slugify(igdbId, game.name));

  const cover = coverUrl(game.cover?.url, "t_1080p");
  const coverThumb = coverUrl(game.cover?.url, "t_cover_big");
  const year = game.first_release_date
    ? new Date(game.first_release_date * 1000).getFullYear()
    : null;
  const platforms = game.platforms?.map(p => p.name).slice(0, 5) || [];
  const genres = game.genres?.map(g => g.name) || [];
  const igdbRating = game.rating ? Math.round(game.rating) : null;

  /* JSON-LD — AggregateRating only if real ratings exist */
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "VideoGame",
    "name": game.name,
    "description": game.summary || undefined,
    "url": `${BASE}${slugify(igdbId, game.name)}`,
    ...(cover ? { "image": cover } : {}),
    ...(year ? { "datePublished": String(year) } : {}),
    ...(platforms.length ? { "gamePlatform": platforms } : {}),
    ...(genres.length ? { "genre": genres } : {}),
    ...(count > 0 ? {
      "aggregateRating": {
        "@type": "AggregateRating",
        "ratingValue": avg,
        "ratingCount": count,
        "bestRating": 10,
        "worstRating": 1,
      }
    } : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <style>{`
        body{background:#0c0b10;color:#e4e0da;min-height:100vh}
        .gp-wrap{max-width:920px;margin:0 auto;padding:28px 22px 80px;font-family:var(--f-body)}
        .gp-back{color:rgba(255,255,255,.7);font-size:14px;font-weight:600;display:inline-flex;align-items:center;gap:8px;margin-bottom:40px;transition:color .15s}
        .gp-back:hover{color:#fff}
        .gp-logo{font-family:var(--f-display);font-weight:800;font-size:19px;font-stretch:88%;color:#fff}
        .gp-logo span{color:#ff6b35}
        .gp-hero{display:flex;gap:36px;align-items:flex-start;margin-bottom:44px}
        .gp-cover{flex-shrink:0;width:200px;border-radius:10px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.6);aspect-ratio:3/4;background:#16141c;border:1px solid rgba(255,255,255,.08)}
        .gp-cover img{width:100%;height:100%;object-fit:cover;display:block}
        .gp-meta{flex:1;padding-top:4px;min-width:0}
        .gp-sub{font-family:var(--f-mono);font-size:13px;color:rgba(255,255,255,.6);margin-bottom:12px}
        .gp-wrap h1{font-family:var(--f-display);font-stretch:88%;font-size:clamp(30px,5vw,52px);font-weight:800;color:#fff;line-height:1.02;letter-spacing:-.8px;margin-bottom:24px;text-wrap:balance}
        .gp-ratings{display:flex;gap:28px;flex-wrap:wrap;margin-bottom:30px}
        .gp-rv{font-family:var(--f-mono);font-size:28px;font-weight:700;color:#fff;line-height:1}
        .gp-rl{font-size:13px;color:rgba(255,255,255,.45);margin-top:6px}
        .gp-cta{display:inline-flex;align-items:center;gap:8px;background:#ff6b35;color:#160800;font-weight:700;padding:13px 24px;border-radius:8px;font-size:15px;transition:background .15s}
        .gp-cta:hover{background:#ff7d4d}
        .gp-h2{font-family:var(--f-display);font-stretch:88%;font-size:22px;font-weight:800;color:#fff;margin:0 0 14px}
        .gp-summary{font-size:16px;color:rgba(255,255,255,.72);line-height:1.7;margin-bottom:40px;max-width:680px}
        .gp-chips{display:flex;gap:8px;flex-wrap:wrap}
        .gp-chip{border:1px solid rgba(255,255,255,.1);border-radius:6px;padding:5px 12px;font-size:13px;color:rgba(255,255,255,.7);font-weight:500}
        .gp-sep{height:1px;background:rgba(255,255,255,.07);margin:0 0 36px}
        @media(max-width:600px){.gp-hero{flex-direction:column;gap:24px}.gp-cover{width:150px}}
      `}</style>
      <main className="gp-wrap">
        <Link href="/" className="gp-back">
          <span aria-hidden="true">←</span>
          <span className="gp-logo">Joystick<span>Log</span></span>
        </Link>

        <div className="gp-hero">
          {coverThumb && (
            <div className="gp-cover">
              <img src={coverThumb} alt={game.name} width="200" height="267" />
            </div>
          )}
          <div className="gp-meta">
            <div className="gp-sub">{[year, ...genres.slice(0, 3)].filter(Boolean).join("  ·  ")}</div>
            <h1>{game.name}</h1>

            {(count > 0 || igdbRating) && (
              <div className="gp-ratings">
                {count > 0 && (
                  <div>
                    <div className="gp-rv">{avg}<span style={{ fontSize: 15, color: "rgba(255,255,255,.4)" }}>/10</span></div>
                    <div className="gp-rl">JoystickLog · {count} note{count > 1 ? "s" : ""}</div>
                  </div>
                )}
                {igdbRating && (
                  <div>
                    <div className="gp-rv">{igdbRating}<span style={{ fontSize: 15, color: "rgba(255,255,255,.4)" }}>/100</span></div>
                    <div className="gp-rl">IGDB{game.total_rating_count ? ` · ${game.total_rating_count} votes` : ""}</div>
                  </div>
                )}
              </div>
            )}

            <Link href={`/?game=${igdbId}`} className="gp-cta">
              Noter ce jeu
            </Link>
          </div>
        </div>

        {game.summary && (
          <>
            <div className="gp-sep" />
            <h2 className="gp-h2">À propos</h2>
            <p className="gp-summary">{game.summary}</p>
          </>
        )}

        {platforms.length > 0 && (
          <>
            <h2 className="gp-h2">Plateformes</h2>
            <div className="gp-chips">
              {platforms.map(p => <span key={p} className="gp-chip">{p}</span>)}
            </div>
          </>
        )}
      </main>
    </>
  );
}
