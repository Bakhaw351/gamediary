import Link from "next/link";
import { GENRES, yearWindow, monthWindow, monthSlug, MONTHS_FR } from "@/lib/igdb-seo";

export const revalidate = 86400;

export const metadata = {
  title: "Classements et calendrier des sorties jeux vidéo",
  description: "Les meilleurs jeux par année et par genre, et le calendrier des sorties jeux vidéo mois par mois.",
  alternates: { canonical: "/classements" },
};

function Section({ title, items }) {
  return (
    <section className="seo-hub">
      <h2>{title}</h2>
      <div className="seo-nav">{items.map(i => <Link key={i.href} href={i.href}>{i.label}</Link>)}</div>
    </section>
  );
}

export default function ClassementsPage() {
  return (
    <main className="seo">
      <header className="seo-top">
        <Link href="/" className="seo-logo">Joystick<span>Log</span></Link>
      </header>
      <div className="seo-wrap">
        <div className="seo-kicker">Classements</div>
        <h1>Classements et sorties</h1>
        <p className="seo-intro">Les meilleurs jeux par année et par genre, établis à partir des notes des joueurs, et le calendrier des sorties mois par mois.</p>
        <Section title="Meilleurs jeux par année" items={yearWindow().map(y => ({ href: `/meilleurs-jeux/${y}`, label: String(y) }))} />
        <Section title="Sorties par mois" items={monthWindow().map(m => ({ href: `/sorties/${monthSlug(m.year, m.month)}`, label: `${MONTHS_FR[m.month]} ${m.year}` }))} />
        <Section title="Meilleurs jeux par genre" items={Object.entries(GENRES).map(([s, g]) => ({ href: `/genre/${s}`, label: g.name }))} />
      </div>
    </main>
  );
}
