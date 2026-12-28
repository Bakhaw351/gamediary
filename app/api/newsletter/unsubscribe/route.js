import { createClient } from "@supabase/supabase-js";
import { verifyUnsubscribe } from "@/lib/newsletter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Unsubscribe without signing in. The link is signed (HMAC of the account id), so it
   can't be guessed for someone else, and it carries no e-mail address.
   - POST: Gmail/Outlook "Unsubscribe" button (RFC 8058) and the button on /desinscription.
   - GET: a plain open of the link only shows the confirmation page, it changes nothing,
     because some mail scanners open every link. */

async function readParams(request) {
  const url = new URL(request.url);
  let u = url.searchParams.get("u"), s = url.searchParams.get("s");
  if ((!u || !s) && request.headers.get("content-type")?.includes("application/json")) {
    const body = await request.json().catch(() => ({}));
    u = u || body?.u; s = s || body?.s;
  }
  return { u: typeof u === "string" ? u : "", s: typeof s === "string" ? s : "" };
}

export async function POST(request) {
  const { u, s } = await readParams(request);
  if (!verifyUnsubscribe(u, s)) return Response.json({ error: "Lien invalide" }, { status: 400 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ error: "Missing configuration" }, { status: 500 });

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await admin.from("newsletter_consent")
    .update({ opted_in: false, source: "unsubscribe" })
    .eq("user_id", u);
  if (error) {
    console.error("newsletter unsubscribe:", error.code || "", error.message);
    return Response.json({ error: "Database error" }, { status: 500 });
  }
  return Response.json({ ok: true });
}

export async function GET(request) {
  const url = new URL(request.url);
  const q = new URLSearchParams({ u: url.searchParams.get("u") || "", s: url.searchParams.get("s") || "" });
  return Response.redirect(new URL(`/desinscription?${q}`, url.origin), 303);
}
