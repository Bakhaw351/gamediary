import { notFound } from "next/navigation";
import SeoList from "../../SeoList";
import { getBestOfGenre, GENRES } from "@/lib/igdb-seo";

export const revalidate = 86400;
export const dynamicParams = true;
export const generateStaticParams = async () => [];

export async function generateMetadata({ params }) {
  const g = GENRES[(await params).slug];
  if (!g) return {};
  const slug = (await params).slug;
  const title = `Les meilleurs ${g.long} de tous les temps`;
  const description = `Le top 50 des meilleurs ${g.long}, classés par la note des joueurs, toutes plateformes et toutes époques confondues.`;
  return { title, description, alternates: { canonical: `/genre/${slug}` }, openGraph: { title, description, url: `/genre/${slug}` } };
}

export default async function GenrePage({ params }) {
  const slug = (await params).slug;
  const g = GENRES[slug];
  if (!g) notFound();
  const games = await getBestOfGenre(g.id);
  return (
    <SeoList
      kicker={`Genre · ${g.name}`}
      title={`Les meilleurs ${g.long}`}
      intro={`Le top 50 des ${g.long}, toutes époques confondues, classés par la note des joueurs. Seuls les jeux notés par au moins 40 joueurs sont retenus.`}
      games={games}
      crumbs={[{ href: "/classements", label: "Classements" }, { href: `/genre/${slug}`, label: g.name }]}
      nav={Object.entries(GENRES).map(([s, x]) => ({ href: `/genre/${s}`, label: x.name, current: s === slug }))}
    />
  );
}
