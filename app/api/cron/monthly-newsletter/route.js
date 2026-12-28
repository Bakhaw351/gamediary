import { createClient } from "@supabase/supabase-js";
import {
  BASE_URL, DAILY_CAP, campaignInfo, unsubscribeQuery, buildNewsletter, sendWithBrevo,
  monthReleases, lastMonthRatings,
} from "@/lib/newsletter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CONCURRENCY = 5;
const TIME_BUDGET_MS = 45_000;
const ACCOUNT_ERRORS = [401, 402, 403, 429];

/**
 * Daily (vercel.json cron). From the first Saturday of the month, mails everyone who said
 * yes (before that day) and has a confirmed address, at most DAILY_CAP a day, until done.
 * Every recipient is written to newsletter_sends *before* the mail goes out, and the table
 * refuses a second row for the same person and month: nobody gets it twice.
 *
 * NEWSLETTER_MODE must be "live" for real sends. Anything else is test mode: nothing is
 * logged, and a mail is only sent, to NEWSLETTER_TEST_EMAIL, when called with ?send=1.
 */
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEWSLETTER_SECRET) {
    return Response.json({ error: "Missing configuration" }, { status: 500 });
  }

  const live = process.env.NEWSLETTER_MODE === "live";
  const url = new URL(request.url);

  // Test mode only: pretend it is another day, to check the schedule.
  let at = new Date();
  const fake = url.searchParams.get("date");
  if (!live && fake && /^\d{4}-\d{2}-\d{2}$/.test(fake)) at = new Date(`${fake}T12:00:00Z`);
  const info = campaignInfo(at);

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (!live) return testMode({ admin, info, send: url.searchParams.get("send") === "1" });

  if (!process.env.BREVO_API_KEY) return Response.json({ error: "Missing configuration" }, { status: 500 });
  if (!info.started) return Response.json({ ok: true, mode: "live", campaign: info.campaign, skipped: `before ${info.firstSaturday}` });

  // Daily cap, counted in the log so that extra runs on the same day can't exceed it.
  const { count: today, error: cErr } = await admin.from("newsletter_sends")
    .select("user_id", { count: "exact", head: true })
    .gte("claimed_at", info.todayStart.toISOString())
    .in("status", ["pending", "sent"]);
  if (cErr) return dbError("count", cErr);
  const room = DAILY_CAP - (today || 0);
  if (room <= 0) return Response.json({ ok: true, mode: "live", campaign: info.campaign, sentToday: today, skipped: "daily cap reached" });

  const { data: recipients, error: rErr } = await admin.rpc("newsletter_recipients", {
    p_campaign: info.campaign, p_before: info.consentBefore.toISOString(), p_limit: room,
  });
  if (rErr) return dbError("recipients", rErr);
  if (!recipients?.length) return Response.json({ ok: true, mode: "live", campaign: info.campaign, sent: 0, done: true });

  // Claim them. Only the rows this run actually inserted are ours to send.
  const { data: claimedRows, error: clErr } = await admin.from("newsletter_sends")
    .upsert(recipients.map(r => ({ user_id: r.user_id, campaign: info.campaign })), { onConflict: "user_id,campaign", ignoreDuplicates: true })
    .select("user_id");
  if (clErr) return dbError("claim", clErr);
  const claimed = new Set((claimedRows || []).map(r => r.user_id));
  const queue = recipients.filter(r => claimed.has(r.user_id));

  const [releases, ratingsByUser] = await Promise.all([
    monthReleases(info),
    lastMonthRatings(admin, queue.map(r => r.user_id), info),
  ]);

  const started = Date.now();
  let sent = 0, failed = 0, stopped = null;
  const untouched = [];
  let i = 0;

  const worker = async () => {
    while (i < queue.length) {
      const r = queue[i++];
      if (stopped || Date.now() - started > TIME_BUDGET_MS) { untouched.push(r.user_id); continue; }
      const res = await sendOne({ r, info, releases, ratings: ratingsByUser.get(r.user_id) || [] });
      if (res.ok) {
        sent++;
        await admin.from("newsletter_sends").update({ status: "sent", sent_at: new Date().toISOString(), message_id: res.messageId })
          .eq("user_id", r.user_id).eq("campaign", info.campaign);
      } else if (ACCOUNT_ERRORS.includes(res.status)) {
        // Bad key, unverified sender, quota, rate limit: Brevo refused the mail, so it
        // was not sent. Stop here and let tomorrow's run try this person again.
        stopped = `brevo ${res.status} ${res.code}`.trim();
        untouched.push(r.user_id);
      } else {
        // Refused for this address (4xx), or no clear answer (5xx, timeout: it may have
        // gone out). Either way it is not retried, so nobody can get it twice.
        failed++;
        await admin.from("newsletter_sends").update({ status: "failed" }).eq("user_id", r.user_id).eq("campaign", info.campaign);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  // Not sent (time budget, or refused by Brevo for an account reason): release them so
  // tomorrow's run picks them up.
  if (untouched.length) {
    await admin.from("newsletter_sends").delete()
      .eq("campaign", info.campaign).eq("status", "pending").in("user_id", untouched);
  }
  if (stopped) console.error("monthly-newsletter stopped:", stopped);

  return Response.json({ ok: !stopped, mode: "live", campaign: info.campaign, sent, failed, postponed: untouched.length, stopped });
}

async function testMode({ admin, info, send }) {
  const { data: wouldSend, error } = await admin.rpc("newsletter_recipient_count", {
    p_campaign: info.campaign, p_before: info.consentBefore.toISOString(),
  });
  if (error) return dbError("count", error);
  const out = {
    ok: true, mode: "test", campaign: info.campaign, firstSaturday: info.firstSaturday,
    wouldStartToday: info.started, eligibleNow: Number(wouldSend) || 0, dailyCap: DAILY_CAP, testMailSent: false,
  };
  if (!send) return Response.json(out);

  const to = process.env.NEWSLETTER_TEST_EMAIL;
  if (!to || !process.env.BREVO_API_KEY) return Response.json({ ...out, error: "NEWSLETTER_TEST_EMAIL or BREVO_API_KEY missing" }, { status: 500 });

  // Built from the test account's own data if it has one, never from someone else's.
  const { data: rows } = await admin.rpc("newsletter_user_by_email", { p_email: to });
  const me = rows?.[0] || null;
  const [releases, ratingsByUser] = await Promise.all([
    monthReleases(info),
    me ? lastMonthRatings(admin, [me.user_id], info) : new Map(),
  ]);
  const r = { user_id: me?.user_id || "00000000-0000-0000-0000-000000000000", email: to, username: me?.username || "" };
  const res = await sendOne({ r, info, releases, ratings: ratingsByUser.get(r.user_id) || [], test: true });
  return Response.json({ ...out, testMailSent: res.ok, brevo: res.ok ? "accepted" : `error ${res.status} ${res.code}`.trim() }, { status: res.ok ? 200 : 502 });
}

async function sendOne({ r, info, releases, ratings, test = false }) {
  const q = unsubscribeQuery(r.user_id);
  const rated = [...ratings].sort((a, b) => b.rating - a.rating).map(x => ({ title: x.game_title || "Sans titre", rating: x.rating }));
  const mail = buildNewsletter({
    username: r.username, rated, ratedCount: ratings.length, releases, info,
    unsubscribeUrl: `${BASE_URL}/desinscription?${q}`,
  });
  return sendWithBrevo({
    to: r.email, name: r.username, ...mail,
    subject: test ? `[TEST] ${mail.subject}` : mail.subject,
    unsubscribeApiUrl: `${BASE_URL}/api/newsletter/unsubscribe?${q}`,
    tag: test ? "newsletter-test" : `newsletter-${info.campaign}`,
  });
}

function dbError(step, e) {
  console.error(`monthly-newsletter ${step}:`, e.code || "", e.message);
  return Response.json({ error: "Database error" }, { status: 500 });
}
