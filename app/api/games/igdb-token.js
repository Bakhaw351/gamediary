// Module-level token cache — survives across requests in the same server instance.
let cached = null;
let pending = null;

/** Forget the cached token (call it when IGDB answers 401). */
export function invalidateIgdbToken() { cached = null; }

export async function getIgdbToken() {
  const now = Date.now();
  if (cached && cached.expiresAt > now + 60_000) return cached.token;
  // Concurrent requests share one token fetch instead of each asking Twitch.
  if (pending) return pending;
  pending = (async () => {
    // Credentials go in the body, not the URL: URLs end up in logs and error messages.
    const res = await fetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.TWITCH_CLIENT_ID || '',
        client_secret: process.env.TWITCH_CLIENT_SECRET || '',
        grant_type: 'client_credentials',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) throw new Error(`Twitch token ${res.status}`);
    cached = { token: data.access_token, expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000 };
    return cached.token;
  })();
  try { return await pending; } finally { pending = null; }
}
