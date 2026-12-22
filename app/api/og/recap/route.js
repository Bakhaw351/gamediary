import { ImageResponse } from "@vercel/og";

export const runtime = "edge";

// Bold display font for the card (the built-in one only has a regular weight).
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

const clean = (v, max) => String(v || "").replace(/[<>]/g, "").slice(0, max);

// Shareable "Mon année" card, 1080×1350 (Instagram portrait). Everything comes from the query string.
export async function GET(request) {
  const p = new URL(request.url).searchParams;
  const year = clean(p.get("y"), 4) || String(new Date().getFullYear());
  const name = clean(p.get("name"), 30);
  const n = clean(p.get("n"), 5) || "0";
  const avg = clean(p.get("avg"), 4);
  const done = clean(p.get("done"), 5);
  const genre = clean(p.get("genre"), 30);
  const top = clean(p.get("top"), 60);
  const covers = (p.get("covers") || "").split(",").filter(id => /^[a-z0-9]{3,40}$/i.test(id)).slice(0, 6);

  // Only the glyphs actually drawn are requested, which keeps the font download tiny.
  const glyphs = [...new Set(`JoystickLog${year}${name}${n}${avg}${done}${genre}${top}L'année de Mon année jeux notés de moyenne terminés Coup de cœur Genre de l'année joystick-log.com0123456789,`.toUpperCase() + `JoystickLog${year}${name}${n}${avg}${done}${genre}${top}L'année de Mon année jeux notés de moyenne terminés Coup de cœur Genre de l'année joystick-log.com`)].join("");
  const [bold, regular] = await Promise.all([loadFont(800, glyphs), loadFont(400, glyphs)]);
  const fonts = [
    bold && { name: "Archivo", data: bold, weight: 800, style: "normal" },
    regular && { name: "Archivo", data: regular, weight: 400, style: "normal" },
  ].filter(Boolean);

  const stat = (value, label) => (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <div style={{ fontSize: 84, fontWeight: 800, color: "#fff", lineHeight: 1, letterSpacing: -3 }}>{value}</div>
      <div style={{ fontSize: 26, color: "rgba(255,255,255,.6)", marginTop: 10 }}>{label}</div>
    </div>
  );

  return new ImageResponse(
    (
      <div style={{ width: 1080, height: 1350, display: "flex", flexDirection: "column", background: "#0c0b10", padding: "72px 80px", fontFamily: fonts.length ? "Archivo" : "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 46, height: 46, borderRadius: 11, background: "#ff6b35", display: "flex" }} />
          <div style={{ fontSize: 30, fontWeight: 800, color: "#fff", display: "flex" }}>Joystick<span style={{ color: "#ff6b35" }}>Log</span></div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", marginTop: 70 }}>
          <div style={{ fontSize: 30, color: "#8ea6ff", letterSpacing: 6, textTransform: "uppercase", fontWeight: 700 }}>{name ? `L'année de ${name}` : "Mon année"}</div>
          <div style={{ fontSize: 230, fontWeight: 800, color: "#ff6b35", lineHeight: 1, letterSpacing: -12, marginTop: 6 }}>{year}</div>
        </div>

        <div style={{ display: "flex", gap: 16, marginTop: 40, height: 290 }}>
          {covers.map((id, i) => (
            <img key={id} src={`https://images.igdb.com/igdb/image/upload/t_cover_big/${id}.jpg`} width={140} height={187}
              style={{ width: 140, height: 187, objectFit: "cover", borderRadius: 12, marginTop: i % 2 ? 60 : 0, boxShadow: "0 20px 40px rgba(0,0,0,.5)" }} />
          ))}
        </div>

        <div style={{ display: "flex", gap: 30, marginTop: 30 }}>
          {stat(n, "jeux notés")}
          {avg ? stat(avg, "de moyenne") : null}
          {done ? stat(done, "terminés") : null}
        </div>

        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", borderTop: "2px solid rgba(255,255,255,.1)", paddingTop: 34, gap: 14 }}>
          {top ? <div style={{ fontSize: 34, color: "#fff", display: "flex" }}><span style={{ color: "rgba(255,255,255,.55)", marginRight: 14 }}>Coup de cœur</span>{top}</div> : null}
          {genre ? <div style={{ fontSize: 34, color: "#fff", display: "flex" }}><span style={{ color: "rgba(255,255,255,.55)", marginRight: 14 }}>Genre de l&apos;année</span>{genre}</div> : null}
          <div style={{ fontSize: 26, color: "rgba(255,255,255,.45)", marginTop: 8 }}>joystick-log.com</div>
        </div>
      </div>
    ),
    { width: 1080, height: 1350, ...(fonts.length ? { fonts } : {}), headers: { "Cache-Control": "public, max-age=86400, immutable" } }
  );
}
