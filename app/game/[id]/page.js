import { createClient } from "@supabase/supabase-js";
import { getIgdbToken } from "../../api/games/igdb-token.js";

export const revalidate = 86400;
export const dynamicParams = true;

const BASE = "https://joystick-log.com";

/* ── helpers ─────────────────────────────────────────────────── */
function parseId(rawParam) {
  return parseInt(rawParam.split("-")[0], 10);
}

function slugify(id, name) {
  return "/game/" + id + "-" + (name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function coverUrl(url, size = "t_1080p") {
  if (!url) return null;
  return "https:" + url.replace(/t_[a-z_]+/, size);
}

async function fetchGame(igdbId) {
  const token = await getIgdbToken();
  const res = await fetch("https://api.igdb.com/v4/games", {
    method: "POST",
    headers: {
      "Client-ID": process.env.TWITCH_CLIENT_ID,
      "Authorization": `Bearer ${token}`,
      "Content-Type": "text/plain",
    },
    body: `fields name,cover.url,first_release_date,genres.name,platforms.name,summary,rating,total_rating_count; where id = ${igdbId}; limit 1;`,
  });
  const data = await res.json();
  return Array.isArray(data) ? data[0] : null;
}

async function fetchRatings(gameId) {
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
    const token = await getIgdbToken();
    const res = await fetch("https://api.igdb.com/v4/games", {
      method: "POST",
      headers: {
        "Client-ID": process.env.TWITCH_CLIENT_ID,
        "Authorization": `Bearer ${token}`,
        "Content-Type": "text/plain",
      },
      body: "fields id,name; where cover != null & rating > 75 & total_rating_count > 200 & parent_game = null; sort total_rating_count desc; limit 200;",
    });
    const games = await res.json();
    if (!Array.isArray(games)) return [];
    return games.map(g => ({
      id: g.id + "-" + (g.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    }));
  } catch {
    return [];
  }
}

/* ── generateMetadata ─────────────────────────────────────────── */
export async function generateMetadata({ params }) {
  const { id } = await params;
  const igdbId = parseId(id);
  const game = await fetchGame(igdbId);
  if (!game) return { title: "Jeu introuvable — JoystickLog" };

  const title = `${game.name} — JoystickLog`;
  const description = game.summary
    ? game.summary.replace(/\n/g, " ").slice(0, 160)
    : `Découvrez ${game.name} sur JoystickLog : notes, critiques et avis de la communauté.`;
  const image = coverUrl(game.cover?.url, "t_1080p");

  return {
    title,
    description,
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

  if (!game) {
    return (
      <html lang="fr">
        <body style={{ background: "#09080e", color: "#fff", fontFamily: "sans-serif", display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", margin: 0 }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>🎮</div>
            <h1 style={{ fontSize: 24, marginBottom: 12 }}>Jeu introuvable</h1>
            <a href="/" style={{ color: "#ff6b35" }}>← Retour à JoystickLog</a>
          </div>
        </body>
      </html>
    );
  }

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
    <html lang="fr">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <style>{`
          *{box-sizing:border-box;margin:0;padding:0}
          body{background:#09080e;color:#ddd8d2;font-family:'Segoe UI',system-ui,sans-serif;min-height:100vh}
          .wrap{max-width:900px;margin:0 auto;padding:40px 20px 80px}
          .back{color:rgba(255,107,53,.8);text-decoration:none;font-size:13px;font-weight:600;letter-spacing:.5px;display:inline-flex;align-items:center;gap:6px;margin-bottom:36px;transition:color .15s}
          .back:hover{color:#ff6b35}
          .hero{display:flex;gap:36px;align-items:flex-start;margin-bottom:40px}
          .cover{flex-shrink:0;width:180px;border-radius:14px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.6);aspect-ratio:3/4;background:#1a1825}
          .cover img{width:100%;height:100%;object-fit:cover;display:block}
          .meta{flex:1;padding-top:6px}
          .tags{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
          .tag{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.09);border-radius:6px;padding:3px 10px;font-size:11px;color:rgba(255,255,255,.45);font-weight:600;letter-spacing:.3px}
          h1{font-size:clamp(22px,4vw,38px);font-weight:800;color:#fff;line-height:1.1;letter-spacing:-.5px;margin-bottom:12px}
          .year{font-size:14px;color:rgba(255,255,255,.35);margin-bottom:20px}
          .ratings{display:flex;gap:16px;flex-wrap:wrap;margin-bottom:28px}
          .rating-box{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:12px 18px;text-align:center;min-width:90px}
          .rating-val{font-size:26px;font-weight:900;color:#ff6b35;line-height:1}
          .rating-lbl{font-size:10px;color:rgba(255,255,255,.3);font-weight:600;letter-spacing:1px;text-transform:uppercase;margin-top:4px}
          .summary{font-size:14px;color:rgba(255,255,255,.55);line-height:1.7;margin-bottom:32px;max-width:620px}
          .platforms{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:32px}
          .platform{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07);border-radius:8px;padding:5px 12px;font-size:11px;color:rgba(255,255,255,.4);font-weight:600}
          .cta{display:inline-flex;align-items:center;gap:10px;background:linear-gradient(135deg,#ff6b35,#ffd166);color:#0a0600;font-weight:800;text-decoration:none;padding:14px 28px;border-radius:12px;font-size:15px;transition:opacity .18s;letter-spacing:-.1px}
          .cta:hover{opacity:.88}
          .divider{height:1px;background:rgba(255,255,255,.06);margin:40px 0}
          .section-title{font-size:11px;font-weight:700;color:rgba(255,107,53,.6);letter-spacing:3px;text-transform:uppercase;margin-bottom:16px}
          @media(max-width:580px){.hero{flex-direction:column}.cover{width:140px}}
        `}</style>
      </head>
      <body>
        <div className="wrap">
          <a href="/" className="back">← JoystickLog</a>

          <div className="hero">
            {coverThumb && (
              <div className="cover">
                <img src={coverThumb} alt={game.name} width="180" height="240" />
              </div>
            )}
            <div className="meta">
              {genres.length > 0 && (
                <div className="tags">
                  {genres.map(g => <span key={g} className="tag">{g}</span>)}
                </div>
              )}
              <h1>{game.name}</h1>
              {year && <div className="year">{year}</div>}

              <div className="ratings">
                {count > 0 && (
                  <div className="rating-box">
                    <div className="rating-val">{avg}/10</div>
                    <div className="rating-lbl">JoystickLog</div>
                    <div style={{ fontSize: 10, color: "rgba(255,255,255,.2)", marginTop: 4 }}>{count} note{count > 1 ? "s" : ""}</div>
                  </div>
                )}
                {igdbRating && (
                  <div className="rating-box">
                    <div className="rating-val" style={{ color: "#ffd166" }}>{igdbRating}</div>
                    <div className="rating-lbl">IGDB</div>
                    {game.total_rating_count && (
                      <div style={{ fontSize: 10, color: "rgba(255,255,255,.2)", marginTop: 4 }}>{game.total_rating_count} votes</div>
                    )}
                  </div>
                )}
              </div>

              <a href={`/?game=${igdbId}`} className="cta">
                Voir les avis →
              </a>
            </div>
          </div>

          {game.summary && (
            <>
              <div className="divider" />
              <div className="section-title">À propos</div>
              <p className="summary">{game.summary}</p>
            </>
          )}

          {platforms.length > 0 && (
            <>
              <div className="section-title">Plateformes</div>
              <div className="platforms">
                {platforms.map(p => <span key={p} className="platform">{p}</span>)}
              </div>
            </>
          )}
        </div>
      </body>
    </html>
  );
}
