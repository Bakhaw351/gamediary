import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";

export const runtime = "nodejs";

const FROM = "JoystickLog <contact@joystick-log.com>";
const BASE_URL = "https://joystick-log.com";

// Everything that goes into the mail is escaped: names and titles come from users.
const esc = s => String(s || "").slice(0, 120).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const shell = (kicker, line, sub, href, cta) => `
  <div style="background:#0c0b10;padding:32px 0;font-family:-apple-system,Segoe UI,Roboto,sans-serif">
    <div style="max-width:480px;margin:0 auto;background:#15131b;border:1px solid rgba(255,255,255,.08);border-radius:14px;overflow:hidden">
      <div style="padding:22px 28px;border-bottom:1px solid rgba(255,255,255,.07);font-size:18px;font-weight:800;color:#fff">Joystick<span style="color:#ff6b35">Log</span></div>
      <div style="padding:28px">
        <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#8ea6ff;font-weight:700;margin-bottom:10px">${kicker}</div>
        <p style="font-size:17px;line-height:1.5;color:#e4e0da;margin:0 0 10px">${line}</p>
        <p style="font-size:14px;color:rgba(255,255,255,.55);margin:0 0 24px">${sub}</p>
        <a href="${href}" style="display:inline-block;background:#ff6b35;color:#120a05;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:9px;font-size:14px">${cta}</a>
      </div>
      <div style="padding:16px 28px;border-top:1px solid rgba(255,255,255,.06);font-size:12px;color:rgba(255,255,255,.4)">Tu reçois ce mail car tu as un compte JoystickLog.</div>
    </div>
  </div>`;

function buildEmail(type, fromUser, gameTitle, gameId) {
  const who = `<strong style="color:#fff">${esc(fromUser)}</strong>`;
  const game = `<strong style="color:#fff">${esc(gameTitle)}</strong>`;
  if (type === "like") return {
    subject: `${String(fromUser).slice(0, 50)} a aimé ton avis`,
    html: shell("Nouveau like", `${who} a aimé ton avis sur ${game}.`, "Va voir ce qui se passe sur ton profil.", `${BASE_URL}/?tab=profile`, "Voir mon profil"),
  };
  if (type === "reply") return {
    subject: `${String(fromUser).slice(0, 50)} a répondu à ton avis`,
    html: shell("Nouvelle réponse", `${who} a répondu à ton avis sur ${game}.`, "Regarde ce qu'il a écrit.", `${BASE_URL}/?game=${encodeURIComponent(gameId || "")}`, "Voir la réponse"),
  };
  if (type === "follow") return {
    subject: `${String(fromUser).slice(0, 50)} te suit maintenant`,
    html: shell("Nouvel abonné", `${who} te suit maintenant sur JoystickLog.`, "Regarde son profil et suis-le en retour si tu veux.", `${BASE_URL}/?user=${encodeURIComponent(fromUser || "")}`, "Voir son profil"),
  };
  return null;
}

export async function POST(request) {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data: { user }, error: authErr } = await admin.auth.getUser(authHeader.slice(7));
  if (authErr || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body;
  try { body = await request.json(); } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { type, to_user_id } = body;
  if (!["like", "reply", "follow"].includes(type) || typeof to_user_id !== "string") {
    return Response.json({ error: "Missing fields" }, { status: 400 });
  }
  if (to_user_id === user.id) return Response.json({ ok: true });

  // Only mail about something that really happened: the sender, the game and the title
  // are read from the database, never taken from the request body.
  let fromUser = "", gameTitle = "", gameId = null;
  const { data: profile } = await admin.from("profiles").select("username").eq("id", user.id).maybeSingle();
  fromUser = profile?.username || user.user_metadata?.username || "Quelqu'un";

  if (type === "follow") {
    const { data } = await admin.from("follows").select("follower_id")
      .eq("follower_id", user.id).eq("following_id", to_user_id).limit(1);
    if (!data?.length) return Response.json({ ok: true });
  } else {
    gameId = body.game_id != null ? String(body.game_id).slice(0, 40) : null;
    if (!gameId) return Response.json({ ok: true });
    const table = type === "like" ? "likes" : "replies";
    const col = type === "like" ? "reviewer_id" : "reviewer_user_id";
    const { data } = await admin.from(table).select("game_id")
      .eq("user_id", user.id).eq(col, to_user_id).eq("game_id", gameId).limit(1);
    if (!data?.length) return Response.json({ ok: true });
    const { data: review } = await admin.from("ratings").select("game_title")
      .eq("user_id", to_user_id).eq("game_id", gameId).maybeSingle();
    gameTitle = review?.game_title || "un jeu";
  }

  // Like → unlike → like must not send three mails: one per sender, type and game per day.
  let dup = admin.from("notifications").select("id", { count: "exact", head: true })
    .eq("user_id", to_user_id).eq("from_user_id", user.id).eq("type", type)
    .gte("created_at", new Date(Date.now() - 86400000).toISOString());
  if (gameId) dup = dup.eq("game_id", gameId);
  const { count } = await dup;
  if ((count || 0) > 1) return Response.json({ ok: true, skipped: "duplicate" });

  const { data: { user: target } } = await admin.auth.admin.getUserById(to_user_id);
  if (!target?.email) return Response.json({ ok: true });

  const email = buildEmail(type, fromUser, gameTitle, gameId);
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    await resend.emails.send({ from: FROM, to: target.email, ...email });
  } catch (e) {
    console.error("resend error:", e);
  }
  return Response.json({ ok: true });
}
