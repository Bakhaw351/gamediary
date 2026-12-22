import { getNews } from "@/lib/news";

export const runtime = "nodejs";

export async function GET() {
  const items = await getNews();
  return Response.json({ items }, {
    headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
  });
}
