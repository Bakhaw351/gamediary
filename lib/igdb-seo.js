import { igdb, FIELDS, MAIN } from "./igdb-home.js";

/* Data for the static SEO pages (/meilleurs-jeux, /sorties, /genre). Cached one day. */

const OPTS = { retries: 5, revalidate: 86400 };

export const MONTHS_SHORT_FR = ["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."];
export const MONTHS_FR = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];

export const GENRES = {
  "rpg":             { id: 12, name: "RPG", long: "jeux de rôle (RPG)" },
  "tir":             { id: 5,  name: "Tir", long: "jeux de tir (FPS et TPS)" },
  "aventure":        { id: 31, name: "Aventure", long: "jeux d'aventure" },
  "plateforme":      { id: 8,  name: "Plateforme", long: "jeux de plateforme" },
  "strategie":       { id: 15, name: "Stratégie", long: "jeux de stratégie" },
  "course":          { id: 10, name: "Course", long: "jeux de course" },
  "combat":          { id: 4,  name: "Combat", long: "jeux de combat" },
  "reflexion":       { id: 9,  name: "Réflexion", long: "jeux de réflexion et puzzle games" },
  "simulation":      { id: 13, name: "Simulation", long: "jeux de simulation" },
  "sport":           { id: 14, name: "Sport", long: "jeux de sport" },
  "independant":     { id: 32, name: "Indé", long: "jeux indépendants" },
  "beat-em-all":     { id: 25, name: "Beat 'em all", long: "beat 'em all et hack and slash" },
  "tactique":        { id: 24, name: "Tactique", long: "jeux tactiques" },
  "tour-par-tour":   { id: 16, name: "Tour par tour", long: "jeux de stratégie au tour par tour" },
  "point-and-click": { id: 2,  name: "Point & click", long: "point & click" },
  "visual-novel":    { id: 34, name: "Visual novel", long: "visual novels" },
  "cartes":          { id: 35, name: "Cartes et plateau", long: "jeux de cartes et de plateau" },
  "musique":         { id: 7,  name: "Musique", long: "jeux de rythme et de musique" },
};

// Bayesian average: a 9/10 from 15 people should not beat an 8.8/10 from 3 000.
const weighted = g => {
  const v = g.total_rating_count || 0, R = g.rating || 0, m = 80, C = 72;
  return (v / (v + m)) * R + (m / (v + m)) * C;
};

export const currentYear = () => new Date().getFullYear();

export async function getBestOfYear(year) {
  const from = Math.floor(Date.UTC(year, 0, 1) / 1000), to = Math.floor(Date.UTC(year + 1, 0, 1) / 1000);
  const pool = await igdb(
    `${FIELDS} where ${MAIN} & first_release_date >= ${from} & first_release_date < ${to} & total_rating_count >= 10 & rating > 60; sort total_rating_count desc; limit 200;`,
    OPTS
  );
  return pool.sort((a, b) => weighted(b) - weighted(a)).slice(0, 50);
}

export async function getReleasesOfMonth(year, month) {
  const from = Math.floor(Date.UTC(year, month, 1) / 1000), to = Math.floor(Date.UTC(year, month + 1, 1) / 1000);
  const list = await igdb(
    `${FIELDS} where ${MAIN} & first_release_date >= ${from} & first_release_date < ${to} & (hypes > 2 | total_rating_count > 2); sort first_release_date asc; limit 200;`,
    OPTS
  );
  // IGDB uses Dec 31 as a "sometime this year" placeholder: keep those out of the December page.
  const isPlaceholder = g => { const d = new Date(g.first_release_date * 1000); return d.getUTCMonth() === 11 && d.getUTCDate() === 31; };
  return list.filter(g => !isPlaceholder(g)).slice(0, 80);
}

export async function getBestOfGenre(genreId) {
  const now = Math.floor(Date.now() / 1000);
  const pool = await igdb(
    `${FIELDS} where ${MAIN} & genres = (${genreId}) & first_release_date < ${now} & total_rating_count >= 40 & rating > 70; sort total_rating_count desc; limit 200;`,
    OPTS
  );
  return pool.sort((a, b) => weighted(b) - weighted(a)).slice(0, 50);
}

export function parseMonthSlug(slug) {
  const m = /^(\d{4})-(\d{2})$/.exec(slug || "");
  if (!m) return null;
  const y = +m[1], mo = +m[2] - 1;
  if (mo < 0 || mo > 11 || y < 2000 || y > currentYear() + 3) return null;
  return { year: y, month: mo };
}

export const monthSlug = (y, m) => `${y}-${String(m + 1).padStart(2, "0")}`;

/** Months shown in the hub and sitemap: 3 back, 8 ahead. */
export function monthWindow() {
  const d = new Date();
  const out = [];
  for (let k = -3; k <= 8; k++) {
    const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + k, 1));
    out.push({ year: x.getUTCFullYear(), month: x.getUTCMonth() });
  }
  return out;
}

export function yearWindow() {
  const y = currentYear();
  return Array.from({ length: 12 }, (_, i) => y - i);
}

