export const runtime = "nodejs";

const ALLOWED_HOSTS = [
  "image.jeuxvideo.com",
  "assetsio.gnwcdn.com",
  "assets1.ignimgs.com",
  "sm.ign.com",
  "imageio.forbes.com",
  "images.ctfassets.net",
  "kotaku.com",
  "cdn.vox-cdn.com",
  "www.pcgamer.com",
  "cdn.mos.cms.futurecdn.net",
];

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get("url");
  if (!url) return new Response("Missing url", { status: 400 });

  let parsed;
  try { parsed = new URL(url); } catch { return new Response("Invalid url", { status: 400 }); }

  if (!ALLOWED_HOSTS.some(h => parsed.hostname === h || parsed.hostname.endsWith("." + h))) {
    return new Response("Forbidden host", { status: 403 });
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return new Response("Invalid url", { status: 400 });
  }
  const allowed = host => ALLOWED_HOSTS.some(h => host === h || host.endsWith("." + h));

  try {
    const res = await fetch(url, {
      headers: {
        "Referer": parsed.origin,
        "User-Agent": "Mozilla/5.0 (compatible; JoystickLog/1.0)",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return new Response("Upstream error", { status: 502 });
    // A redirect must not lead us off the allow-list.
    if (res.url && !allowed(new URL(res.url).hostname)) return new Response("Forbidden host", { status: 403 });

    // Only images are relayed: an HTML page served from our origin would be an XSS vector.
    const ct = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(ct)) return new Response("Not an image", { status: 415 });
    const len = Number(res.headers.get("content-length") || 0);
    if (len > 8 * 1024 * 1024) return new Response("Too large", { status: 413 });

    const body = await res.arrayBuffer();
    if (body.byteLength > 8 * 1024 * 1024) return new Response("Too large", { status: 413 });
    return new Response(body, {
      headers: {
        "Content-Type": ct,
        "Cache-Control": "public, max-age=86400, s-maxage=604800",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new Response("Fetch failed", { status: 502 });
  }
}
