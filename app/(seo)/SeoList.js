import Link from "next/link";
import { gameSlug, rc, coverUrl } from "@/lib/game-utils";
import { MONTHS_FR, MONTHS_SHORT_FR } from "@/lib/igdb-seo";

const fmtDate = ts => {
  const d = new Date(ts * 1000);
  return `${d.getUTCDate()} ${MONTHS_FR[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

/** Server-rendered ranked/ordered list of games, shared by every SEO page. */
export default function SeoList({ kicker, title, intro, games, ranked = true, showDate = false, nav = [], crumbs = [], empty }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: title,
    itemListElement: games.slice(0, 50).map((g, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `https://joystick-log.com${gameSlug(g)}`,
      name: g.name,
    })),
  };

  return (
    <main className="seo">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <header className="seo-top">
        <Link href="/" className="seo-logo">Joystick<span>Log</span></Link>
        <Link href="/classements" className="seo-toplink">Tous les classements</Link>
      </header>

      <div className="seo-wrap">
        <nav className="seo-crumbs" aria-label="Fil d'Ariane">
          <Link href="/">Accueil</Link>
          {crumbs.map(c => <span key={c.href}> / <Link href={c.href}>{c.label}</Link></span>)}
        </nav>
        <div className="seo-kicker">{kicker}</div>
        <h1>{title}</h1>
        <p className="seo-intro">{intro}</p>

        {nav.length > 0 && (
          <div className="seo-nav">
            {nav.map(n => n.current
              ? <span key={n.href} className="on" aria-current="page">{n.label}</span>
              : <Link key={n.href} href={n.href}>{n.label}</Link>)}
          </div>
        )}

        {games.length === 0 ? <p className="seo-empty">{empty || "Rien à afficher pour le moment."}</p> : (
          <ol className="seo-list">
            {games.map((g, i) => {
              const r = g.rating ? Math.round(g.rating / 10) : null;
              const plats = (g.platforms || []).slice(0, 4).map(p => p.name.split("(")[0].trim()).join(", ");
              return (
                <li key={g.id}>
                  <Link href={gameSlug(g)} className="seo-row">
                    {ranked && <span className={`seo-rank${i < 3 ? " top" : ""}`}>{i + 1}</span>}
                    {showDate && g.first_release_date && (
                      <span className="seo-date"><b>{new Date(g.first_release_date * 1000).getUTCDate()}</b>{MONTHS_SHORT_FR[new Date(g.first_release_date * 1000).getUTCMonth()].replace(".", "")}</span>
                    )}
                    {g.cover?.url
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={coverUrl(g.cover.url)} alt={`Jaquette de ${g.name}`} width="66" height="88" loading={i < 6 ? "eager" : "lazy"} />
                      : <span className="seo-ph" />}
                    <div className="seo-body">
                      <h2>{g.name}</h2>
                      <div className="seo-meta">
                        {[!showDate && g.first_release_date ? fmtDate(g.first_release_date) : null, plats, g.genres?.[0]?.name].filter(Boolean).join(" · ")}
                      </div>
                      {g.summary && <p>{g.summary.length > 180 ? g.summary.slice(0, 180).trim() + "…" : g.summary}</p>}
                    </div>
                    {r ? <span className="seo-score" style={{ color: rc(r), borderColor: rc(r) }}>{r}</span> : null}
                  </Link>
                </li>
              );
            })}
          </ol>
        )}

        <div className="seo-cta">
          <div>
            <h3>Garde une trace de tout ce que tu joues</h3>
            <p>Note tes jeux, écris tes avis et retrouve ta ludothèque au même endroit.</p>
          </div>
          <Link href="/" className="seo-btn">Créer mon journal</Link>
        </div>
      </div>
    </main>
  );
}
