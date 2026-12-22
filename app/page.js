import HomeClient from "./HomeClient";
import { createClient } from "@supabase/supabase-js";
import { getHomeSections, sectionsAreEmpty } from "../lib/igdb-home.js";

// Home data rolls over every 30 min (new releases, ratings, upcoming dates…)
export const revalidate = 1800;

async function fetchInitialSections() {
  const sections = await getHomeSections();
  // At runtime, never cache an empty home: throwing keeps the previous good page.
  if (sectionsAreEmpty(sections) && process.env.NEXT_PHASE !== "phase-production-build") {
    throw new Error("IGDB returned no home data");
  }
  return sections;
}

async function fetchInitialNews() {
  try {
    const BASE = process.env.NEXT_PUBLIC_BASE_URL || "https://joystick-log.com";
    const res = await fetch(`${BASE}/api/gaming-news`, { next: { revalidate: 300 } });
    const d = await res.json();
    return d.items || [];
  } catch { return []; }
}

async function fetchInitialStats() {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    );
    const { data } = await supabase.rpc("get_community_stats");
    if (!data) return null;
    return { ratings: data.ratings ?? 0, tracked: data.tracked ?? 0 };
  } catch { return null; }
}

export default async function Page() {
  const [sections, newsResult, statsResult] = await Promise.all([
    fetchInitialSections(),
    Promise.allSettled([fetchInitialNews()]).then(r => r[0]),
    Promise.allSettled([fetchInitialStats()]).then(r => r[0]),
  ]);

  const initialNews     = newsResult.status === "fulfilled" ? newsResult.value : [];
  const initialStats    = statsResult.status === "fulfilled" ? statsResult.value : null;

  console.log(`[page.js SSR] year=${sections.yearBest.length} trending=${sections.trending.length} upcoming=${sections.upcoming.length} news=${initialNews.length}`);

  return (
    <HomeClient
      initialSections={sections}
      initialNews={initialNews}
      initialCommunityStats={initialStats}
    />
  );
}
