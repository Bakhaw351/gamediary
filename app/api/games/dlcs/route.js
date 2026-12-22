import { getIgdbToken } from '../igdb-token.js';

const EMPTY = { dlcs: [], series: [], editions: [] };
const post = (headers, body) => fetch('https://api.igdb.com/v4/games', { method: 'POST', headers, body, next: { revalidate: 86400 } });

function sanitizeId(id) {
  const n = parseInt(id, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const gameId = sanitizeId(searchParams.get('id'));
  if (!gameId) return Response.json({ dlcs: [], series: [], editions: [] });

  let access_token;
  try { access_token = await getIgdbToken(); } catch { return Response.json(EMPTY); }
  const headers = {
    'Client-ID': process.env.TWITCH_CLIENT_ID,
    'Authorization': `Bearer ${access_token}`,
    'Content-Type': 'text/plain',
  };

  const gameRes = await post(headers, `fields dlcs,expansions,collections; where id = ${gameId};`).catch(e => { console.error('IGDB dlcs game fetch:', e); return null; });

  if (!gameRes) return Response.json({ dlcs: [], series: [], editions: [] });
  const [gameData] = await gameRes.json().catch(() => [{}]);

  const dlcIds = [
    ...(gameData?.dlcs || []),
    ...(gameData?.expansions || []),
  ].filter(id => Number.isFinite(id) && id > 0).slice(0, 30);

  // IGDB replaced the single `collection` field by a `collections` array.
  const collectionId = (gameData?.collections || []).find(id => Number.isFinite(id)) ?? null;

  const [dlcData, seriesData, editionData] = await Promise.all([
    dlcIds.length > 0
      ? post(headers, `fields name,cover.url,first_release_date,game_type; where id = (${dlcIds.join(',')}); sort first_release_date asc; limit 20;`).then(r => r.json()).catch(() => [])
      : post(headers, `fields name,cover.url,first_release_date,game_type; where parent_game = ${gameId} & game_type = (1,2,4); sort first_release_date asc; limit 20;`).then(r => r.json()).catch(() => []),

    collectionId
      ? post(headers, `fields name,cover.url,first_release_date,rating; where collections = (${collectionId}) & id != ${gameId} & game_type = (0,8,9) & cover != null; sort first_release_date asc; limit 12;`).then(r => r.json()).catch(() => [])
      : Promise.resolve([]),

    post(headers, `fields name,cover.url,first_release_date; where version_parent = ${gameId} & cover != null; sort first_release_date asc; limit 15;`).then(r => r.json()).catch(() => []),
  ]);

  return Response.json({
    dlcs:     Array.isArray(dlcData)     ? dlcData     : [],
    series:   Array.isArray(seriesData)  ? seriesData  : [],
    editions: Array.isArray(editionData) ? editionData : [],
  });
}
