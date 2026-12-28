import crypto from "node:crypto";
import { igdb, MAIN } from "./igdb-home.js";
import { gameSlug } from "./game-utils.js";

/* Monthly newsletter helpers (server only). */

export const BASE_URL = "https://joystick-log.com";
export const DAILY_CAP = 250;
export const CONSENT_VERSION = "v1";
const TZ = "Europe/Paris";
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/* ── Dates, all in Paris time ─────────────────────────────────────────────── */

export function parisDate(at = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(at).filter(x => x.type !== "literal").map(x => [x.type, +x.value])
  );
  return { y: p.year, m: p.month, d: p.day };
}

// The UTC instant of 00:00 in Paris on that calendar day (handles summer/winter time).
export function parisMidnight(y, m, d) {
  let t = Date.UTC(y, m - 1, d);
  for (let i = 0; i < 2; i++) {
    const w = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(t)).reduce((o, x) => (x.type !== "literal" && (o[x.type] = +x.value), o), {});
    const wallAsUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour % 24, w.minute);
    t -= wallAsUtc - Date.UTC(y, m - 1, d);
  }
  return new Date(t);
}

export const firstSaturday = (y, m) => 1 + ((6 - new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 7) % 7);

/* Where we stand in this month's campaign. Sending starts on the first Saturday and
   carries on day after day (250 a day) until everyone who had said yes by then is done. */
export function campaignInfo(at = new Date()) {
  const { y, m, d } = parisDate(at);
  const sat = firstSaturday(y, m);
  const prev = m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
  return {
    campaign: `${y}-${String(m).padStart(2, "0")}`,
    started: d >= sat,
    firstSaturday: `${y}-${String(m).padStart(2, "0")}-${String(sat).padStart(2, "0")}`,
    // Consents given after the first Saturday wait for next month.
    consentBefore: parisMidnight(y, m, sat + 1),
    todayStart: parisMidnight(y, m, d),
    monthStart: parisMidnight(y, m, 1),
    nextMonthStart: m === 12 ? parisMidnight(y + 1, 1, 1) : parisMidnight(y, m + 1, 1),
    prevMonthStart: parisMidnight(prev.y, prev.m, 1),
    monthName: MONTHS[m - 1],
    prevMonthName: MONTHS[prev.m - 1],
  };
}

/* ── Unsubscribe links: signed, no login, no e-mail address in the URL ──── */

const sig = uid => crypto.createHmac("sha256", process.env.NEWSLETTER_SECRET || "")
  .update(`unsubscribe:${uid}`).digest("base64url").slice(0, 32);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function unsubscribeQuery(uid) {
  return `u=${encodeURIComponent(uid)}&s=${sig(uid)}`;
}

export function verifyUnsubscribe(uid, s) {
  if (!process.env.NEWSLETTER_SECRET || !UUID_RE.test(uid || "") || typeof s !== "string" || s.length !== 32) return false;
  const a = Buffer.from(sig(uid)), b = Buffer.from(s);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* ── The mail ─────────────────────────────────────────────────────────────── */

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ratingColor = r => r >= 8 ? "#5ad48f" : r >= 6 ? "#f2c04e" : "#ff6470";
const frDay = ts => new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, day: "numeric", month: "long" }).format(new Date(ts * 1000));

/**
 * @param {object} o
 * @param {string} o.username
 * @param {{title:string, rating:number}[]} o.rated  this member's ratings of last month, best first
 * @param {number} o.ratedCount
 * @param {{name:string, date:number, cover:string, url:string, platforms:string}[]} o.releases
 * @param {string} o.unsubscribeUrl
 */
export function buildNewsletter({ username, rated, ratedCount, releases, unsubscribeUrl, info }) {
  const name = esc(username || "");
  const subject = ratedCount > 0
    ? `Ton mois de ${info.prevMonthName} sur JoystickLog`
    : `Les sorties de ${info.monthName} sur JoystickLog`;

  const intro = ratedCount > 0
    ? `En ${info.prevMonthName}, tu as noté <b style="color:#fff">${ratedCount} jeu${ratedCount > 1 ? "x" : ""}</b>.${rated.length ? " Tes meilleures notes :" : ""}`
    : `Tu n’as rien noté en ${info.prevMonthName}. Un jeu en cours ou fini récemment ? Il suffit de 10 secondes pour le noter.`;

  const ratedRows = rated.slice(0, 3).map(r => `
    <tr><td style="padding:7px 0;border-bottom:1px solid rgba(255,255,255,.06);font-size:15px;color:#e4e0da">${esc(r.title)}</td>
        <td style="padding:7px 0;border-bottom:1px solid rgba(255,255,255,.06);text-align:right;font-weight:800;font-size:15px;color:${ratingColor(r.rating)};white-space:nowrap">${esc(r.rating)}/10</td></tr>`).join("");

  const releaseRows = releases.slice(0, 5).map(g => `
    <tr><td style="padding:0 0 14px">
      <a href="${esc(g.url)}" style="text-decoration:none;color:#fff;display:block">
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%"><tr>
          ${g.cover ? `<td style="width:54px;vertical-align:top"><img src="${esc(g.cover)}" width="54" height="72" alt="" style="display:block;border-radius:6px"></td>` : ""}
          <td style="padding-left:14px;vertical-align:middle">
            <div style="font-size:12px;font-weight:700;color:#8ea6ff;text-transform:uppercase;letter-spacing:.08em;margin-bottom:3px">${esc(frDay(g.date))}</div>
            <div style="font-size:16px;font-weight:800;color:#fff;margin-bottom:2px">${esc(g.name)}</div>
            <div style="font-size:13px;color:rgba(255,255,255,.55)">${esc(g.platforms)}</div>
          </td>
        </tr></table>
      </a>
    </td></tr>`).join("");

  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#0c0b10">
  <div style="background:#0c0b10;padding:32px 12px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
    <div style="max-width:520px;margin:0 auto;background:#15131b;border:1px solid rgba(255,255,255,.08);border-radius:14px;overflow:hidden">
      <div style="height:3px;background:#ff6b35"></div>
      <div style="padding:22px 28px;border-bottom:1px solid rgba(255,255,255,.07);font-size:18px;font-weight:800;color:#fff">Joystick<span style="color:#ff6b35">Log</span></div>
      <div style="padding:28px">
        <div style="font-size:24px;font-weight:800;color:#fff;line-height:1.2;margin-bottom:14px">Salut${name ? " " + name : ""} 👋</div>
        <div style="font-size:15px;line-height:1.6;color:rgba(255,255,255,.7);margin-bottom:${ratedRows ? 12 : 22}px">${intro}</div>
        ${ratedRows ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:24px">${ratedRows}</table>` : ""}
        <a href="${BASE_URL}/" style="display:inline-block;background:#ff6b35;color:#160800;font-weight:700;text-decoration:none;padding:13px 24px;border-radius:9px;font-size:15px">Noter mes jeux</a>
        ${releaseRows ? `
        <div style="height:1px;background:rgba(255,255,255,.07);margin:30px 0 24px"></div>
        <div style="font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#8ea6ff;font-weight:700;margin-bottom:16px">Sorties de ${esc(info.monthName)}</div>
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%">${releaseRows}</table>` : ""}
      </div>
      <div style="padding:18px 28px;border-top:1px solid rgba(255,255,255,.06);font-size:12px;line-height:1.6;color:rgba(255,255,255,.45)">
        Tu reçois ce mail une fois par mois parce que tu l’as demandé sur JoystickLog.<br>
        <a href="${esc(unsubscribeUrl)}" style="color:rgba(255,255,255,.7)">Se désinscrire</a> · tu peux aussi le désactiver dans ton profil, onglet Confidentialité.
      </div>
    </div>
  </div>
</body></html>`;

  const text = [
    `Salut${username ? " " + username : ""},`,
    "",
    ratedCount > 0
      ? `En ${info.prevMonthName}, tu as noté ${ratedCount} jeu${ratedCount > 1 ? "x" : ""}.` + (rated.length ? "\n" + rated.slice(0, 3).map(r => `- ${r.title} : ${r.rating}/10`).join("\n") : "")
      : `Tu n'as rien noté en ${info.prevMonthName}. Un jeu en cours ou fini récemment ? Note-le en 10 secondes.`,
    "",
    `Noter mes jeux : ${BASE_URL}/`,
    ...(releases.length ? ["", `Sorties de ${info.monthName} :`, ...releases.slice(0, 5).map(g => `- ${frDay(g.date)} : ${g.name}${g.platforms ? " (" + g.platforms + ")" : ""}`)] : []),
    "",
    "Tu reçois ce mail une fois par mois parce que tu l'as demandé sur JoystickLog.",
    `Se désinscrire : ${unsubscribeUrl}`,
  ].join("\n");

  return { subject, html, text };
}

/* ── Brevo ────────────────────────────────────────────────────────────────── */

export async function sendWithBrevo({ to, name, subject, html, text, unsubscribeApiUrl, tag }) {
  try {
    return await brevoRequest({ to, name, subject, html, text, unsubscribeApiUrl, tag });
  } catch {
    // Timeout or network error: Brevo may or may not have accepted it.
    return { ok: false, status: 0, code: "network" };
  }
}

async function brevoRequest({ to, name, subject, html, text, unsubscribeApiUrl, tag }) {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "JoystickLog", email: process.env.NEWSLETTER_SENDER_EMAIL || "contact@joystick-log.com" },
      to: [{ email: to, ...(name ? { name: String(name).slice(0, 60) } : {}) }],
      subject,
      htmlContent: html,
      textContent: text,
      headers: {
        // One-click unsubscribe from Gmail / Outlook / Apple Mail (RFC 8058).
        "List-Unsubscribe": `<${unsubscribeApiUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
      tags: [tag],
    }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, status: res.status, code: body?.code || "" };
  return { ok: true, messageId: body?.messageId || null };
}

/* ── Data for the mail ────────────────────────────────────────────────────── */

export async function monthReleases(info) {
  const from = Math.floor(info.monthStart.getTime() / 1000);
  const to = Math.floor(info.nextMonthStart.getTime() / 1000);
  const games = await igdb(
    `fields name,cover.url,first_release_date,platforms.name,hypes; where ${MAIN} & first_release_date >= ${from} & first_release_date < ${to} & hypes > 0; sort hypes desc; limit 5;`,
    { retries: 3, revalidate: 3600 }
  );
  return games
    .sort((a, b) => a.first_release_date - b.first_release_date)
    .map(g => ({
      name: g.name,
      date: g.first_release_date,
      cover: g.cover?.url ? `https:${g.cover.url.replace("t_thumb", "t_cover_small")}` : "",
      url: BASE_URL + gameSlug(g),
      platforms: (g.platforms || []).slice(0, 3).map(p => p.name).join(", "),
    }));
}

export async function lastMonthRatings(admin, ids, info) {
  const map = new Map();
  for (let k = 0; k < ids.length; k += 100) {
    const { data } = await admin.from("ratings")
      .select("user_id,game_title,rating")
      .in("user_id", ids.slice(k, k + 100))
      .gte("created_at", info.prevMonthStart.toISOString())
      .lt("created_at", info.monthStart.toISOString())
      .limit(5000);
    for (const row of data || []) {
      if (!map.has(row.user_id)) map.set(row.user_id, []);
      map.get(row.user_id).push(row);
    }
  }
  return map;
}
