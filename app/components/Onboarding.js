"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { rc } from "@/lib/game-utils";

const TARGET = 10;

/**
 * First-run flow: rate well-known games one card at a time.
 * Swipe left / "Pas joué" skips, a score from 1 to 10 saves the rating.
 */
export default function Onboarding({ games, onRate, onClose, username }) {
  const [i, setI] = useState(0);
  const [rated, setRated] = useState(0);
  const [leaving, setLeaving] = useState(null); // "left" | "up"
  const [drag, setDrag] = useState(0);
  const [hover, setHover] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef(null);
  const busy = useRef(false);

  const game = games[i];
  const done = rated >= TARGET || i >= games.length;

  const next = useCallback(dir => {
    setLeaving(dir);
    setTimeout(() => { setI(x => x + 1); setLeaving(null); setDrag(0); busy.current = false; }, 260);
  }, []);

  const skip = useCallback(() => {
    if (busy.current || done) return;
    busy.current = true;
    next("left");
  }, [done, next]);

  const rate = useCallback(r => {
    if (busy.current || done || !game) return;
    busy.current = true;
    setRated(x => x + 1);
    onRate(game, r);
    next("up");
  }, [done, game, next, onRate]);

  useEffect(() => {
    const onKey = e => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" || e.key === " ") { e.preventDefault(); skip(); }
      else if (/^[0-9]$/.test(e.key)) rate(e.key === "0" ? 10 : +e.key);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose, rate, skip]);

  // Preload the next two covers so the swipe never shows an empty card.
  useEffect(() => {
    games.slice(i + 1, i + 3).forEach(g => { if (g?.cover) { const im = new Image(); im.src = g.cover; } });
  }, [games, i]);

  const onDown = e => { start.current = e.clientX; setDragging(true); e.currentTarget.setPointerCapture?.(e.pointerId); };
  const onMove = e => { if (start.current != null) setDrag(Math.min(0, e.clientX - start.current)); };
  const onUp = () => {
    if (start.current == null) return;
    start.current = null;
    setDragging(false);
    if (drag < -90) skip(); else setDrag(0);
  };

  const shown = hover || 0;
  const cardStyle = leaving === "left"
    ? { transform: "translateX(-120%) rotate(-12deg)", opacity: 0, transition: "transform .26s ease-in, opacity .26s" }
    : leaving === "up"
      ? { transform: "translateY(-30px) scale(.94)", opacity: 0, transition: "transform .26s ease-in, opacity .26s" }
      : { transform: `translateX(${drag}px) rotate(${drag / 18}deg)`, transition: dragging ? "none" : "transform .25s var(--ease)" };

  return (
    <div className="onb" role="dialog" aria-modal="true" aria-label="Premiers pas">
      <button className="onb-close" onClick={onClose} aria-label="Fermer">Plus tard</button>

      {done ? (
        <div className="onb-done fu">
          <div className="onb-big">{rated}</div>
          <h2>{rated === 0 ? "Pas de souci, tu pourras noter plus tard." : `jeu${rated > 1 ? "x" : ""} noté${rated > 1 ? "s" : ""}. Ta collection est lancée${username ? `, ${username}` : ""}.`}</h2>
          <p>Tes notes apparaissent dans ton profil. Continue en ouvrant n&apos;importe quel jeu, ou fais Ctrl+K pour en chercher un.</p>
          <button className="btn" onClick={onClose} style={{ padding:"13px 26px", fontSize:15 }}>C&apos;est parti</button>
        </div>
      ) : (
        <div className="onb-stage">
          <div className="onb-head">
            <div className="onb-kicker">Premiers pas · {Math.min(rated + 1, TARGET)}/{TARGET}</div>
            <h2>Tu y as joué ? Donne-lui une note.</h2>
            <div className="onb-bar"><span style={{ transform: `scaleX(${rated / TARGET})` }} /></div>
          </div>

          <div className="onb-cardwrap">
            {games[i + 1] && <div className="onb-card back"><img src={games[i + 1].cover} alt="" /></div>}
            {game && (
              <div key={game.id} className="onb-card" style={cardStyle}
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
                <img src={game.cover} alt={game.title} draggable="false" />
                <div className="onb-cap">
                  <div className="onb-title">{game.title}</div>
                  <div className="onb-sub">{[game.year !== "—" ? game.year : null, game.genre].filter(Boolean).join(" · ")}</div>
                </div>
                {drag < -30 && <div className="onb-skiptag" style={{ opacity: Math.min(1, -drag / 90) }}>Pas joué</div>}
              </div>
            )}
          </div>

          <div className="onb-scale" onMouseLeave={() => setHover(0)}>
            {Array.from({ length: 10 }, (_, k) => k + 1).map(n => (
              <button key={n} onClick={() => rate(n)} onMouseEnter={() => setHover(n)} aria-label={`Noter ${n} sur 10`}
                style={{ "--c": rc(n), background: shown && n <= shown ? rc(shown) : undefined, color: shown && n <= shown ? "#0c0b10" : undefined }}>
                {n}
              </button>
            ))}
          </div>
          <button className="onb-skip" onClick={skip}>Pas joué <span aria-hidden="true">←</span></button>
          <div className="onb-hint">Clavier : 1 à 9, 0 pour 10, ← pour passer</div>
        </div>
      )}
    </div>
  );
}
