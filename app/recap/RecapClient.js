"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { rc, coverUrl } from "@/lib/game-utils";

const SLIDE_MS = 6500;

const GENRE_FR = {
  "Role-playing (RPG)": "RPG", "Shooter": "Tir", "Adventure": "Aventure", "Platform": "Plateforme",
  "Strategy": "Stratégie", "Real Time Strategy (RTS)": "Stratégie temps réel", "Turn-based strategy (TBS)": "Tour par tour",
  "Racing": "Course", "Fighting": "Combat", "Puzzle": "Réflexion", "Simulator": "Simulation", "Sport": "Sport",
  "Hack and slash/Beat 'em up": "Beat 'em all", "Indie": "Indé", "Arcade": "Arcade", "Music": "Musique",
  "Tactical": "Tactique", "Visual Novel": "Visual novel", "Card & Board Game": "Cartes et plateau",
  "Point-and-click": "Point & click", "MOBA": "MOBA", "Quiz/Trivia": "Quiz",
};
// Genres that tag almost everything count for less, so the "genre of the year" says something.
const GENRE_WEIGHT = { "Adventure": .45, "Indie": .5, "Arcade": .7 };

const MONTHS = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];

const imageId = url => (url || "").match(/\/([a-z0-9]+)\.(?:jpg|jpeg|png|webp)$/i)?.[1] || null;
const yearOf = d => new Date(d.created_at || d.updated_at || 0).getFullYear();

function personality(avg) {
  if (avg >= 8.5) return { title: "Le bon public", text: "Tu sais ce que tu aimes, et tu l'aimes fort." };
  if (avg >= 7.2) return { title: "L'équilibré", text: "Généreux quand ça le mérite, lucide quand ça coince." };
  if (avg >= 6) return { title: "Le critique exigeant", text: "Une bonne note chez toi, ça se mérite." };
  return { title: "Le juge impitoyable", text: "Les studios tremblent quand tu lances un jeu." };
}

export default function RecapClient() {
  // In January, the recap still covers the year that just ended.
  const now = new Date();
  const YEAR = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();

  const [state, setState] = useState("loading"); // loading | anon | empty | ready
  const [data, setData] = useState(null);
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [copied, setCopied] = useState(false);
  const holdRef = useRef(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) { if (alive) setState("anon"); return; }

      const [rRes, sRes, pRes, lRes] = await Promise.all([
        supabase.from("ratings").select("*").eq("user_id", user.id),
        supabase.from("game_status").select("*").eq("user_id", user.id),
        supabase.from("profiles").select("username").eq("id", user.id).maybeSingle(),
        supabase.from("likes").select("game_id", { count: "exact", head: true }).eq("reviewer_id", user.id),
      ]);
      const ratings = (rRes.data || []).filter(d => yearOf(d) === YEAR && d.rating);
      if (!alive) return;
      if (ratings.length === 0) { setState("empty"); return; }

      const statuses = (sRes.data || []).filter(d => !(d.created_at || d.updated_at) || yearOf(d) === YEAR);
      const name = pRes.data?.username || user.user_metadata?.username || user.email?.split("@")[0] || "";

      let meta = [];
      try {
        const ids = ratings.map(r => r.game_id).filter(id => /^\d+$/.test(String(id)));
        if (ids.length) meta = await (await fetch(`/api/games/meta?ids=${ids.slice(0, 300).join(",")}`)).json();
      } catch { /* genres are optional */ }
      if (!alive) return;

      const byId = new Map((Array.isArray(meta) ? meta : []).map(m => [String(m.id), m]));
      const sorted = [...ratings].sort((a, b) => b.rating - a.rating || new Date(a.created_at) - new Date(b.created_at));
      const avg = ratings.reduce((s, r) => s + r.rating, 0) / ratings.length;

      const genreScore = {};
      ratings.forEach(r => (byId.get(String(r.game_id))?.genres || []).forEach(g => {
        genreScore[g] = (genreScore[g] || 0) + (GENRE_WEIGHT[g] ?? 1);
      }));
      const genres = Object.entries(genreScore).sort((a, b) => b[1] - a[1]).slice(0, 4)
        .map(([g, v]) => ({ name: GENRE_FR[g] || g, value: v }));

      const months = Array(12).fill(0);
      ratings.forEach(r => { months[new Date(r.created_at || r.updated_at).getMonth()]++; });
      const bestMonth = months.indexOf(Math.max(...months));

      const reviews = ratings.filter(r => (r.comment || "").trim().length > 0);
      const longest = [...reviews].sort((a, b) => b.comment.length - a.comment.length)[0] || null;
      const releasedThisYear = ratings.filter(r => {
        const ts = byId.get(String(r.game_id))?.released;
        return ts && new Date(ts * 1000).getFullYear() === YEAR;
      }).length;

      setData({
        name, count: ratings.length, avg: Math.round(avg * 10) / 10,
        top: sorted[0], low: sorted.length >= 3 && sorted.at(-1).rating < sorted[0].rating ? sorted.at(-1) : null,
        covers: sorted.slice(0, 6), genres, months, bestMonth,
        done: statuses.filter(s => s.status === "completed").length,
        playing: statuses.filter(s => s.status === "playing").length,
        wishlist: statuses.filter(s => s.status === "wishlist").length,
        reviews: reviews.length, longest, likes: lRes.count || 0, releasedThisYear,
      });
      setState("ready");
    })().catch(() => { if (alive) setState("empty"); });
    return () => { alive = false; };
  }, [YEAR]);

  const slides = useMemo(() => {
    if (!data) return [];
    const s = ["intro", "count"];
    s.push("avg");
    s.push("top");
    if (data.low) s.push("low");
    if (data.genres.length) s.push("genre");
    s.push("months");
    if (data.reviews > 0) s.push("words");
    s.push("share");
    return s;
  }, [data]);

  const last = slides.length - 1;
  const go = useCallback(i => setIdx(Math.max(0, Math.min(last, i))), [last]);

  useEffect(() => {
    const onKey = e => {
      if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); go(idx + 1); }
      else if (e.key === "ArrowLeft") go(idx - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, idx]);

  const shareUrl = useMemo(() => {
    if (!data) return "";
    const q = new URLSearchParams({
      y: String(YEAR), name: data.name, n: String(data.count), avg: String(data.avg).replace(".", ","),
      done: data.done ? String(data.done) : "", genre: data.genres[0]?.name || "", top: data.top?.game_title || "",
      covers: data.covers.map(c => imageId(c.game_cover)).filter(Boolean).join(","),
    });
    return `/api/og/recap?${q}`;
  }, [data, YEAR]);

  const share = async () => {
    try {
      const blob = await (await fetch(shareUrl)).blob();
      const file = new File([blob], `joysticklog-${YEAR}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `Mon année ${YEAR} sur JoystickLog`, text: `Mon année ${YEAR} en jeux vidéo 🎮 joystick-log.com/recap` });
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) { if (e?.name !== "AbortError") console.warn("share:", e); }
  };

  const copyLink = async () => {
    try { await navigator.clipboard.writeText("https://joystick-log.com/recap"); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* ignore */ }
  };

  if (state !== "ready") {
    return (
      <main className="rc-shell">
        <div className="rc-msg">
          {state === "loading" && <div className="spin" style={{ width:22, height:22, borderWidth:2 }} />}
          {state === "anon" && <>
            <div className="rc-kicker">Mon année {YEAR}</div>
            <h1>Ton année en jeux vidéo, en une minute.</h1>
            <p>Connecte-toi pour voir combien de jeux tu as notés, ton coup de cœur, ton genre préféré, et repartir avec une image à partager.</p>
            <Link href="/?auth=1" className="rc-btn">Se connecter</Link>
          </>}
          {state === "empty" && <>
            <div className="rc-kicker">Mon année {YEAR}</div>
            <h1>Pas encore de note en {YEAR}.</h1>
            <p>Note quelques jeux auxquels tu as joué cette année, et ton récap se remplira tout seul.</p>
            <Link href="/" className="rc-btn">Noter des jeux</Link>
          </>}
        </div>
      </main>
    );
  }

  const d = data;
  const slide = slides[idx];
  const pers = personality(d.avg);
  const maxMonth = Math.max(...d.months, 1);

  return (
    <main className="rc-shell">
      <div className="rc-story" onPointerDown={() => { holdRef.current = setTimeout(() => setPaused(true), 180); }}
        onPointerUp={e => {
          clearTimeout(holdRef.current);
          if (paused) { setPaused(false); return; }
          if (e.target.closest("button,a")) return;
          const r = e.currentTarget.getBoundingClientRect();
          go(e.clientX - r.left < r.width * .32 ? idx - 1 : idx + 1);
        }}
        onPointerLeave={() => { clearTimeout(holdRef.current); setPaused(false); }}>

        <div className="rc-bars">
          {slides.map((s, i) => (
            <span key={s}>
              {i < idx && <i style={{ transform: "none" }} />}
              {i === idx && i !== last && <i key={idx} className="run" style={{ animationPlayState: paused ? "paused" : "running" }} onAnimationEnd={() => go(idx + 1)} />}
              {i === idx && i === last && <i style={{ transform: "none" }} />}
            </span>
          ))}
        </div>
        <Link href="/" className="rc-close" aria-label="Fermer">✕</Link>

        <div key={slide} className={`rc-slide rc-${slide}`}>
          {slide === "intro" && <>
            <div className="rc-kicker">{d.name ? `L'année de ${d.name}` : "Ton année"}</div>
            <div className="rc-year">{YEAR}</div>
            <p className="rc-lead">Une année manette en main. On fait le bilan&nbsp;?</p>
            <div className="rc-tap">Touche pour continuer →</div>
          </>}

          {slide === "count" && <>
            <div className="rc-kicker">Cette année, tu as noté</div>
            <div className="rc-num">{d.count}</div>
            <div className="rc-h">jeu{d.count > 1 ? "x" : ""}</div>
            <div className="rc-chips">
              {d.done > 0 && <span><b>{d.done}</b> terminé{d.done > 1 ? "s" : ""}</span>}
              {d.playing > 0 && <span><b>{d.playing}</b> en cours</span>}
              {d.wishlist > 0 && <span><b>{d.wishlist}</b> en envie</span>}
              {d.releasedThisYear > 0 && <span><b>{d.releasedThisYear}</b> sorti{d.releasedThisYear > 1 ? "s" : ""} en {YEAR}</span>}
            </div>
            <div className="rc-strip">
              {d.covers.map((c, i) => c.game_cover && <img key={c.game_id} src={coverUrl(c.game_cover)} alt="" style={{ animationDelay: `${.15 + i * .07}s` }} />)}
            </div>
          </>}

          {slide === "avg" && <>
            <div className="rc-kicker">Ta note moyenne</div>
            <div className="rc-num" style={{ WebkitTextStrokeColor: rc(d.avg) }}>{String(d.avg).replace(".", ",")}</div>
            <div className="rc-h">{pers.title}</div>
            <p className="rc-lead">{pers.text}</p>
          </>}

          {slide === "top" && d.top && <>
            <div className="rc-kicker">Ton coup de cœur</div>
            {d.top.game_cover && <img className="rc-hero" src={coverUrl(d.top.game_cover)} alt="" />}
            <div className="rc-h">{d.top.game_title}</div>
            <div className="rc-score" style={{ color: rc(d.top.rating) }}>{d.top.rating}/10</div>
            {d.top.comment && <p className="rc-quote">« {d.top.comment.slice(0, 160)}{d.top.comment.length > 160 ? "…" : ""} »</p>}
          </>}

          {slide === "low" && d.low && <>
            <div className="rc-kicker">La douche froide</div>
            {d.low.game_cover && <img className="rc-hero small" src={coverUrl(d.low.game_cover)} alt="" />}
            <div className="rc-h">{d.low.game_title}</div>
            <div className="rc-score" style={{ color: rc(d.low.rating) }}>{d.low.rating}/10</div>
            <p className="rc-lead">Celui-là, il ne repassera pas dans ta console.</p>
          </>}

          {slide === "genre" && <>
            <div className="rc-kicker">Ton genre de l&apos;année</div>
            <div className="rc-h big">{d.genres[0].name}</div>
            <div className="rc-genres">
              {d.genres.map((g, i) => (
                <div key={g.name} className="rc-genre">
                  <span>{g.name}</span>
                  <div><i style={{ transform: `scaleX(${g.value / d.genres[0].value})`, animationDelay: `${.2 + i * .1}s`, background: i === 0 ? "var(--accent)" : "var(--accent-2)" }} /></div>
                </div>
              ))}
            </div>
          </>}

          {slide === "months" && <>
            <div className="rc-kicker">Ton mois le plus joueur</div>
            <div className="rc-h big">{MONTHS[d.bestMonth]}</div>
            <div className="rc-months">
              {d.months.map((m, i) => (
                <div key={i} className={i === d.bestMonth ? "on" : ""}>
                  <i style={{ height: `${Math.max(4, (m / maxMonth) * 100)}%`, animationDelay: `${.1 + i * .04}s` }} />
                  <span>{MONTHS[i][0].toUpperCase()}</span>
                </div>
              ))}
            </div>
          </>}

          {slide === "words" && <>
            <div className="rc-kicker">Tu as pris la plume</div>
            <div className="rc-num">{d.reviews}</div>
            <div className="rc-h">avis écrit{d.reviews > 1 ? "s" : ""}{d.likes > 0 ? `, ${d.likes} like${d.likes > 1 ? "s" : ""} reçu${d.likes > 1 ? "s" : ""}` : ""}</div>
            {d.longest && <p className="rc-quote">« {d.longest.comment.slice(0, 200)}{d.longest.comment.length > 200 ? "…" : ""} »<br /><span>— sur {d.longest.game_title}</span></p>}
          </>}

          {slide === "share" && <>
            <div className="rc-kicker">Ton année {YEAR}</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="rc-card" src={shareUrl} alt={`Récap ${YEAR} de ${d.name}`} />
            <div className="rc-actions">
              <button className="rc-btn" onClick={share}>Partager l&apos;image</button>
              <button className="rc-btn ghost" onClick={copyLink}>{copied ? "Lien copié" : "Copier le lien"}</button>
              <button className="rc-btn ghost" onClick={() => go(0)}>Revoir</button>
            </div>
          </>}
        </div>
      </div>
    </main>
  );
}
