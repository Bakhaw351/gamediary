import { notFound } from "next/navigation";
import SeoList from "../../SeoList";
import { getBestOfYear, yearWindow, currentYear } from "@/lib/igdb-seo";

export const revalidate = 86400;
export const dynamicParams = true;
export const generateStaticParams = async () => [];

const parseYear = y => {
  const n = Number(y);
  return Number.isInteger(n) && n >= 1980 && n <= currentYear() ? n : null;
};

export async function generateMetadata({ params }) {
  const year = parseYear((await params).year);
  if (!year) return {};
  const title = `Les meilleurs jeux de ${year} — classement des joueurs`;
  const description = `Le classement des meilleurs jeux vidéo sortis en ${year}, établi à partir des notes des joueurs : RPG, action, aventure, indés… toutes plateformes.`;
  return { title, description, alternates: { canonical: `/meilleurs-jeux/${year}` }, openGraph: { title, description, url: `/meilleurs-jeux/${year}` } };
}

export default async function BestOfYearPage({ params }) {
  const year = parseYear((await params).year);
  if (!year) notFound();
  const games = await getBestOfYear(year);
  const inProgress = year === currentYear();
  return (
    <SeoList
      kicker="Classement"
      title={`Les meilleurs jeux de ${year}`}
      intro={`${inProgress ? `L'année ${year} n'est pas terminée : ce classement bouge au fil des sorties et des notes. ` : ""}Les jeux sortis en ${year}, classés par la note des joueurs. La note est pondérée par le nombre de votes, pour qu'un jeu noté par une poignée de fans ne passe pas devant un jeu noté par des milliers de joueurs.`}
      games={games}
      crumbs={[{ href: "/classements", label: "Classements" }, { href: `/meilleurs-jeux/${year}`, label: String(year) }]}
      nav={yearWindow().map(y => ({ href: `/meilleurs-jeux/${y}`, label: String(y), current: y === year }))}
      empty="Pas assez de notes pour établir un classement cette année."
    />
  );
}
