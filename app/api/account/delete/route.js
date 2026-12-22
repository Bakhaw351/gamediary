import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

/**
 * Deletes the caller's account for real: every row they own or that points at them,
 * then the auth user itself (which a browser client cannot do).
 */
export async function POST(request) {
  const auth = request.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ error: "Missing configuration" }, { status: 500 });

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data: { user }, error: authErr } = await admin.auth.getUser(auth.slice(7));
  if (authErr || !user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  let body = {};
  try { body = await request.json(); } catch { /* empty body */ }
  if (body.confirm !== "SUPPRIMER") return Response.json({ error: "Confirmation missing" }, { status: 400 });

  const uid = user.id;
  const { data: lists } = await admin.from("user_lists").select("id").eq("user_id", uid);
  const listIds = (lists || []).map(l => l.id);

  const steps = [
    listIds.length ? admin.from("list_games").delete().in("list_id", listIds) : null,
    admin.from("user_lists").delete().eq("user_id", uid),
    admin.from("likes").delete().eq("user_id", uid),
    admin.from("likes").delete().eq("reviewer_id", uid),
    admin.from("reactions").delete().eq("user_id", uid),
    admin.from("reactions").delete().eq("reviewer_id", uid),
    admin.from("replies").delete().eq("user_id", uid),
    admin.from("replies").delete().eq("reviewer_user_id", uid),
    admin.from("follows").delete().eq("follower_id", uid),
    admin.from("follows").delete().eq("following_id", uid),
    admin.from("notifications").delete().eq("user_id", uid),
    admin.from("notifications").delete().eq("from_user_id", uid),
    admin.from("ratings").delete().eq("user_id", uid),
    admin.from("game_status").delete().eq("user_id", uid),
  ].filter(Boolean);

  const results = await Promise.all(steps);
  const failed = results.filter(r => r.error).map(r => r.error.message);
  if (failed.length) console.error("account delete (rows):", failed);

  const { error: pErr } = await admin.from("profiles").delete().eq("id", uid);
  if (pErr) console.error("account delete (profile):", pErr.message);

  const { error: delErr } = await admin.auth.admin.deleteUser(uid);
  if (delErr) {
    console.error("account delete (auth):", delErr.message);
    return Response.json({ error: "Delete failed" }, { status: 500 });
  }
  return Response.json({ ok: true, warnings: failed.length });
}
