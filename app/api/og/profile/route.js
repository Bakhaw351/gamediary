import { ImageResponse } from "@vercel/og";
import { createClient } from "@supabase/supabase-js";
import { pioneerGameIds } from "../../../../lib/pioneer.js";

export const runtime = "edge";

async function loadFont(weight, text) {
  try {
    const q = `family=Archivo:wght@${weight}&text=${encodeURIComponent(text)}`;
    const css = await (await fetch(`https://fonts.googleapis.com/css2?${q}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 6.1) AppleWebKit/534.30 (KHTML, like Gecko) Safari/534.30" },
    })).text();
    const url = css.match(/src: url\((.+?)\) format\('(?:woff|truetype|opentype)'\)/)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch { return null; }
}

const clean = (v, max) => String(v || "").replace(/[<>]/g, "").trim().slice(0, max);

// Covers are stored as IGDB urls: keep only those, at a size fit for the card.
function coverUrl(c) {
  if (!c || typeof c !== "string") return null;
  const u = c.startsWith("//") ? `https:${c}` : c;
  try {
    const url = new URL(u);
    if (url.hostname !== "images.igdb.com") return null;
    return u.replace(/\/t_[a-z0-9_]+\//, "/t_cover_big/");
  } catch { return null; }
}

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=300" } });

// Shareable profile card, 1080×1350 (Instagram / TikTok portrait).
// Built from the database, never from the query string, so nobody can fake someone's stats.
export async function GET(request) {
  const username = clean(new URL(request.url).searchParams.get("u"), 50);
  if (!username) return notFound();

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const { data: prof } = await supabase.from("profiles").select("id,username,is_public").eq("username", username).limit(1).maybeSingle();
  // Private profiles get no card: their stats are not public on the site either.
  if (!prof?.id || prof.is_public === false) return notFound();

  const { data: ratings } = await supabase.from("ratings")
    .select("game_id,rating,game_title,game_cover,created_at")
    .eq("user_id", prof.id).not("rating", "is", null).limit(1000);
  const list = ratings || [];
  const n = list.length;
  const avg = n ? (list.reduce((s, r) => s + r.rating, 0) / n).toFixed(1).replace(".", ",") : "";
  const top = [...list]
    .sort((a, b) => b.rating - a.rating || String(a.created_at).localeCompare(String(b.created_at)))
    .slice(0, 3)
    .map(r => ({ title: clean(r.game_title, 40) || "Sans titre", rating: r.rating, cover: coverUrl(r.game_cover) }));
  const pioneer = (await pioneerGameIds(supabase, prof.id, list.map(r => r.game_id)))?.length || 0;
  const name = clean(prof.username, 30);

  const words = `JoystickLog${name}${n}${avg}${pioneer}${top.map(t => t.title + t.rating).join("")}Le journal de jeux de jeu noté jeux notés note moyenne premier avis premiers avis Son top 3 Rejoins-moi sur joystick-log.com/10 0123456789,`;
  // The label is drawn in capitals, so ask for those glyphs too.
  const glyphs = [...new Set(words + words.toUpperCase())].join("");
  const [bold, regular] = await Promise.all([loadFont(800, glyphs), loadFont(400, glyphs)]);
  const fonts = [
    bold && { name: "Archivo", data: bold, weight: 800, style: "normal" },
    regular && { name: "Archivo", data: regular, weight: 400, style: "normal" },
  ].filter(Boolean);

  const stat = (value, label, color = "#fff") => (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <div style={{ fontSize: 96, fontWeight: 800, color, lineHeight: 1, letterSpacing: -3 }}>{value}</div>
      <div style={{ fontSize: 26, color: "rgba(255,255,255,.6)", marginTop: 10 }}>{label}</div>
    </div>
  );

  return new ImageResponse(
    (
      <div style={{ width: 1080, height: 1350, display: "flex", flexDirection: "column", background: "#09080e", padding: "72px 80px", fontFamily: fonts.length ? "Archivo" : "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 46, height: 46, borderRadius: 11, background: "#ff6b35", display: "flex" }} />
          <div style={{ fontSize: 30, fontWeight: 800, color: "#fff", display: "flex" }}>Joystick<span style={{ color: "#ff6b35" }}>Log</span></div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", marginTop: 64 }}>
          <div style={{ fontSize: 30, color: "#8ea6ff", letterSpacing: 6, textTransform: "uppercase", fontWeight: 700 }}>Le journal de jeux de</div>
          <div style={{ fontSize: name.length > 14 ? 96 : 140, fontWeight: 800, color: "#fff", lineHeight: 1.05, letterSpacing: -5, marginTop: 10 }}>{name}</div>
        </div>

        <div style={{ display: "flex", gap: 30, marginTop: 56 }}>
          {stat(String(n), n === 1 ? "jeu noté" : "jeux notés")}
          {avg ? stat(avg, "note moyenne", "#ffd166") : null}
          {pioneer ? stat(String(pioneer), pioneer === 1 ? "premier avis" : "premiers avis", "#ff6b35") : null}
        </div>

        {top.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 64 }}>
            <div style={{ fontSize: 28, color: "rgba(255,255,255,.55)", marginBottom: 22 }}>Son top 3</div>
            <div style={{ display: "flex", gap: 28 }}>
              {top.map((g, i) => (
                <div key={i} style={{ display: "flex", flexDirection: "column", width: 280 }}>
                  {g.cover
                    ? <img src={g.cover} width={280} height={373} style={{ width: 280, height: 373, objectFit: "cover", borderRadius: 16 }} />
                    : <div style={{ width: 280, height: 373, borderRadius: 16, background: "#1a1822", display: "flex" }} />}
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, fontSize: 24, color: "#fff" }}>
                    <span style={{ maxWidth: 200, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{g.title}</span>
                    <span style={{ color: g.rating >= 8 ? "#4ade80" : g.rating >= 6 ? "#ffd166" : "#ff6b6b", fontWeight: 800 }}>{g.rating}/10</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", borderTop: "2px solid rgba(255,255,255,.1)", paddingTop: 30 }}>
          <div style={{ fontSize: 30, color: "#fff", display: "flex" }}>Rejoins-moi sur <span style={{ color: "#ff6b35", marginLeft: 12, fontWeight: 800 }}>joystick-log.com</span></div>
        </div>
      </div>
    ),
    { width: 1080, height: 1350, ...(fonts.length ? { fonts } : {}), headers: { "Cache-Control": "public, max-age=600, s-maxage=3600" } }
  );
}
