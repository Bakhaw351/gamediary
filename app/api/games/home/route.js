import { getHomeSections, sectionsAreEmpty } from "../../../../lib/igdb-home.js";

// Revalidated every 30 min. If IGDB fails we throw, so the last good
// version keeps being served instead of caching empty sections.
export const revalidate = 1800;

export async function GET() {
  const sections = await getHomeSections();
  if (sectionsAreEmpty(sections)) throw new Error("IGDB returned no home data");
  return Response.json(sections);
}
