// "Premier avis": the member who rated a game first on JoystickLog (earliest created_at).
// Re-rating keeps created_at, so the badge stays with whoever really came first.

/** Game ids (strings) among `gameIds` that `userId` rated first. null if the lookup failed. */
export async function pioneerGameIds(supabase, userId, gameIds) {
  const ids = [...new Set((gameIds || []).map(String))].slice(0, 300);
  if (!userId || ids.length === 0) return [];
  const first = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from("ratings")
      .select("game_id,user_id,created_at")
      .in("game_id", ids.slice(i, i + 100))
      .not("rating", "is", null)
      .order("created_at", { ascending: true })
      .limit(1000);
    if (error) return null;
    // Oldest first: the first row seen for a game is its first rating. If the server cut
    // the list short, the games left out are simply not counted (never wrongly credited).
    for (const r of data || []) if (!first.has(String(r.game_id))) first.set(String(r.game_id), r.user_id);
  }
  return ids.filter(id => first.get(id) === userId);
}

/** The user_id of whoever rated this game first, or null. */
export async function firstRaterOf(supabase, gameId) {
  if (!gameId) return null;
  const { data, error } = await supabase.from("ratings")
    .select("user_id")
    .eq("game_id", String(gameId))
    .not("rating", "is", null)
    .order("created_at", { ascending: true })
    .limit(1);
  if (error) return null;
  return data?.[0]?.user_id || null;
}
