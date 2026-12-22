import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { igdb } from "@/lib/igdb-home";
import { gameSlug } from "@/lib/game-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const FROM = "JoystickLog <contact@joystick-log.com>";
const BASE_URL = "https://joystick-log.com";

const esc = s => String(s || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function buildEmail(games) {
  const one = games.length === 1;
  const subject = one ? `${games[0].name} sort aujourd'hui` : `${games.length} jeux de ta liste sortent aujourd'hui`;
  const rows = games.map(g => {
    const cover = g.cover?.url ? `https:${g.cover.url.replace("t_thumb", "t_cover_big")}` : "";
    const plats = (g.platforms || []).slice(0, 3).map(p => esc(p.name)).join(", ");
    return `
      <tr><td style="padding:0 0 18px">
        <a href="${BASE_URL}${gameSlug(g)}" style="display:block;text-decoration:none;color:#fff">
          <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%"><tr>
            ${cover ? `<td style="width:72px;vertical-align:top"><img src="${cover}" width="72" height="96" alt="" style="display:block;border-radius:6px;object-fit:cover"></td>` : ""}
            <td style="padding-left:16px;vertical-align:middle">
              <div style="font-size:18px;font-weight:800;color:#fff;margin-bottom:4px">${esc(g.name)}</div>
              <div style="font-size:13px;color:rgba(255,255,255,.55)">${plats}</div>
            </td>
          </tr></table>
        </a>
      </td></tr>`;
  }).join("");

  const html = `
  <div style="background:#0c0b10;padding:32px 0;font-family:-apple-system,Segoe UI,Roboto,sans-serif">
    <div style="max-width:480px;margin:0 auto;background:#15131b;border:1px solid rgba(255,255,255,.08);border-radius:14px;overflow:hidden">
      <div style="padding:22px 28px;border-bottom:1px solid rgba(255,255,255,.07);font-size:18px;font-weight:800;color:#fff">Joystick<span style="color:#ff6b35">Log</span></div>
      <div style="padding:28px">
        <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#8ea6ff;font-weight:700;margin-bottom:10px">Sortie du jour</div>
        <div style="font-size:24px;font-weight:800;color:#fff;line-height:1.15;margin-bottom:22px">${one ? "Le jeu que tu attendais est disponible." : "Les jeux que tu attendais sont disponibles."}</div>
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%">${rows}</table>
        <a href="${BASE_URL}${gameSlug(games[0])}" style="display:inline-block;background:#ff6b35;color:#120a05;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:9px;font-size:14px;margin-top:6px">Voir la fiche</a>
      </div>
      <div style="padding:16px 28px;border-top:1px solid rgba(255,255,255,.06);font-size:12px;color:rgba(255,255,255,.4)">
        Tu reçois ce mail car ce jeu est dans ta liste « Envie de jouer ». Retire-le de la liste pour ne plus être prévenu.
      </div>
    </div>
  </div>`;
  return { subject, html };
}

/**
 * Daily (vercel.json cron): finds games released in the last 24 h, and emails every user
 * who has them in their "Envie de jouer" list. Running once a day means one mail per release.
 */
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.RESEND_API_KEY) {
    return Response.json({ error: "Missing configuration" }, { status: 500 });
  }

  const now = Math.floor(Date.now() / 1000);
  const released = await igdb(
    `fields id,name,cover.url,platforms.name,first_release_date; where first_release_date > ${now - 86400} & first_release_date <= ${now} & version_parent = null; limit 500;`,
    { retries: 3, revalidate: 0 }
  );
  if (released.length === 0) return Response.json({ ok: true, released: 0, sent: 0 });

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const ids = released.map(g => String(g.id));
  const { data: rows, error } = await admin.from("game_status")
    .select("user_id,game_id").eq("status", "wishlist").in("game_id", ids);
  if (error) {
    console.error("release-alerts:", error.message);
    return Response.json({ error: "Database error" }, { status: 500 });
  }

  const gameById = new Map(released.map(g => [String(g.id), g]));
  const perUser = new Map();
  (rows || []).forEach(r => {
    const g = gameById.get(String(r.game_id));
    if (!g) return;
    if (!perUser.has(r.user_id)) perUser.set(r.user_id, []);
    perUser.get(r.user_id).push(g);
  });

  const resend = new Resend(process.env.RESEND_API_KEY);
  let sent = 0;
  for (const [userId, games] of perUser) {
    try {
      const { data: { user } } = await admin.auth.admin.getUserById(userId);
      if (!user?.email) continue;
      await resend.emails.send({ from: FROM, to: user.email, ...buildEmail(games) });
      sent++;
    } catch (e) {
      console.error("release-alerts send:", e?.message || e);
    }
  }
  return Response.json({ ok: true, released: released.length, users: perUser.size, sent });
}
