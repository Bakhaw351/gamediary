import { campaignInfo, buildNewsletter, monthReleases } from "@/lib/newsletter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Local preview of the monthly mail, with sample member data and this month's real
   releases. Sends nothing. Not available in production. */
export async function GET(request) {
  if (process.env.NODE_ENV === "production" && process.env.NEWSLETTER_PREVIEW !== "1") {
    return new Response("Not found", { status: 404 });
  }
  const url = new URL(request.url);
  const date = url.searchParams.get("date");
  const info = campaignInfo(date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00Z`) : new Date());
  const empty = url.searchParams.get("empty") === "1";
  const sample = empty ? [] : [
    { title: "Exemple de jeu A", rating: 9 },
    { title: "Exemple de jeu B", rating: 7 },
    { title: "Exemple de jeu C", rating: 5 },
  ];
  const { html } = buildNewsletter({
    username: "Pseudo", rated: sample, ratedCount: empty ? 0 : 4, releases: await monthReleases(info), info,
    unsubscribeUrl: "https://joystick-log.com/desinscription?u=exemple&s=exemple",
  });
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" },
  });
}
