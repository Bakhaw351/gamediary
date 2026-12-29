import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { getIgdbToken } from "../../api/games/igdb-token.js";
import { fetchTop200Games, gameToSlug } from "../../../lib/igdb-top-games.js";
import { rc } from "../../../lib/game-utils.js";

// Hourly, so new member reviews show up quickly. IGDB data keeps its own 24 h fetch cache.
export const revalidate = 3600;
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

/* Member ratings and written reviews. Shows only what the app already shows publicly
   (reviews with a comment), and leaves out members whose profile is private. */
async function fetchRatings(gameId) {
  const empty = { count: 0, avg: null, reviews: [] };
  if (!gameId) return empty;
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  const { data, error } = await supabase
    .from("ratings")
    .select("user_id,user_display,rating,comment,created_at,updated_at")
    .eq("game_id", String(gameId))
    .not("rating", "is", null)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error || !data || data.length === 0) return empty;

  const avg = data.reduce((s, r) => s + r.rating, 0) / data.length;
  // Newest first, so the last row is the first rating ever given here ("Premier avis"),
  // as long as the list was not cut short.
  const pioneerId = data.length < 1000 ? data[data.length - 1].user_id : null;
  let written = data.filter(r => r.comment && r.comment.trim() && r.user_id);

  if (written.length) {
    const ids = [...new Set(written.map(r => r.user_id))];
    const { data: priv, error: privErr } = await supabase
      .from("profiles").select("id").in("id", ids).eq("is_public", false);
    // If we can't tell who is private, show no names rather than risk exposing one.
    if (privErr) written = [];
    else {
      const hidden = new Set((priv || []).map(p => p.id));
      written = written.filter(r => !hidden.has(r.user_id));
    }
  }

  const reviews = written.slice(0, 10).map(r => ({
    key: r.user_id,
    name: (r.user_display || "").trim() || "Joueur",
    rating: r.rating,
    comment: r.comment.trim(),
    date: r.updated_at || r.created_at,
    pioneer: !!pioneerId && r.user_id === pioneerId,
  }));
  return { count: data.length, avg: Math.round(avg * 10) / 10, reviews, writtenCount: written.length };
}

function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" });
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
  const [game, { count, avg, reviews, writtenCount }] = await Promise.all([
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
        .gp-reviews{display:flex;flex-direction:column;gap:12px;margin-bottom:40px;max-width:720px}
        .gp-review{border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.02);border-radius:10px;padding:16px 18px}
        .gp-rh{display:flex;align-items:baseline;gap:12px;margin-bottom:8px;flex-wrap:wrap}
        .gp-rname{font-weight:700;color:#8ea6ff;font-size:15px;overflow-wrap:anywhere}
        .gp-rnote{font-family:var(--f-mono);font-weight:700;font-size:15px}
        .gp-pioneer{font-size:11px;font-weight:700;color:#ff8a5c;background:rgba(255,107,53,.12);border:1px solid rgba(255,107,53,.35);border-radius:6px;padding:1px 8px;align-self:center}
        .gp-rdate{font-family:var(--f-mono);font-size:12px;color:rgba(255,255,255,.5);margin-left:auto}
        .gp-rtext{font-size:15px;color:rgba(255,255,255,.75);line-height:1.6;white-space:pre-line;overflow-wrap:anywhere}
        .gp-more{color:rgba(255,255,255,.7);font-size:14px;font-weight:600;text-decoration:underline;text-underline-offset:3px}
        .gp-more:hover{color:#fff}
        .gp-empty{border:1px dashed rgba(255,255,255,.14);border-radius:10px;padding:26px 22px;margin-bottom:40px;max-width:720px;display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap}
        .gp-empty p{font-size:16px;color:#fff;font-weight:600;margin:0}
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

            <Link href={`/?game=${igdbId}&rate=1`} className="gp-cta">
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

        <div className="gp-sep" />
        <h2 className="gp-h2">Avis des membres</h2>
        {reviews.length > 0 ? (
          <div className="gp-reviews">
            {reviews.map(r => (
              <article key={r.key} className="gp-review">
                <div className="gp-rh">
                  <span className="gp-rname">{r.name}</span>
                  <span className="gp-rnote" style={{ color: rc(r.rating) }}>{r.rating}<span style={{ fontSize: 12, color: "rgba(255,255,255,.4)" }}>/10</span></span>
                  {r.pioneer && <span className="gp-pioneer" title="Premier membre à avoir noté ce jeu sur JoystickLog">★ Premier avis</span>}
                  {r.date && <time className="gp-rdate" dateTime={r.date}>{formatDate(r.date)}</time>}
                </div>
                <p className="gp-rtext">{r.comment}</p>
              </article>
            ))}
            {writtenCount > reviews.length && (
              <Link href={`/?game=${igdbId}`} className="gp-more">Voir tous les avis ({writtenCount})</Link>
            )}
          </div>
        ) : (
          <div className="gp-empty">
            <p>Sois le premier à donner ton avis</p>
            <Link href={`/?game=${igdbId}&rate=1`} className="gp-cta">Donner mon avis</Link>
          </div>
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
