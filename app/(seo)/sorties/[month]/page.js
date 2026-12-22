import { notFound } from "next/navigation";
import SeoList from "../../SeoList";
import { getReleasesOfMonth, parseMonthSlug, monthWindow, monthSlug, MONTHS_FR, MONTHS_SHORT_FR } from "@/lib/igdb-seo";

export const revalidate = 86400;
export const dynamicParams = true;
export const generateStaticParams = async () => [];

export async function generateMetadata({ params }) {
  const p = parseMonthSlug((await params).month);
  if (!p) return {};
  const label = `${MONTHS_FR[p.month]} ${p.year}`;
  const title = `Sorties jeux vidéo de ${label} : le calendrier complet`;
  const description = `Toutes les sorties de jeux vidéo de ${label}, jour par jour : PS5, Xbox Series, Switch 2 et PC.`;
  const path = `/sorties/${monthSlug(p.year, p.month)}`;
  return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path } };
}

export default async function ReleasesPage({ params }) {
  const p = parseMonthSlug((await params).month);
  if (!p) notFound();
  const games = await getReleasesOfMonth(p.year, p.month);
  const label = `${MONTHS_FR[p.month]} ${p.year}`;
  const path = `/sorties/${monthSlug(p.year, p.month)}`;
  return (
    <SeoList
      kicker="Calendrier des sorties"
      title={`Les sorties de ${label}`}
      intro={`Les jeux qui sortent en ${label}, dans l'ordre des dates de sortie. Les dates viennent d'IGDB et peuvent encore bouger pour les jeux pas encore sortis.`}
      games={games}
      ranked={false}
      showDate
      crumbs={[{ href: "/classements", label: "Classements" }, { href: path, label }]}
      nav={monthWindow().map(m => ({ href: `/sorties/${monthSlug(m.year, m.month)}`, label: `${MONTHS_SHORT_FR[m.month]} ${m.year}`, current: m.year === p.year && m.month === p.month }))}
      empty="Aucune sortie connue pour ce mois pour l'instant."
    />
  );
}
