"use client";
import { useEffect, useMemo, useRef, useState } from "react";

/**
 * Ctrl/Cmd+K palette: instant game search plus a few navigation shortcuts.
 * Results come from /api/games?q= (IGDB + RAWG), formatted by the caller's formatGame.
 */
export default function CommandPalette({ onClose, onPickGame, actions = [], suggestions = [], formatGame }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Debounced search
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults([]); setLoading(false); return; }
    setLoading(true);
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      fetch(`/api/games?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
        .then(r => r.json())
        .then(data => {
          const list = (Array.isArray(data) ? data : []).map(formatGame).filter(g => g.title).slice(0, 8);
          setResults(list);
          setActive(0);
        })
        .catch(e => { if (e.name !== "AbortError") setResults([]); })
        .finally(() => setLoading(false));
    }, 180);
    return () => { clearTimeout(id); ctrl.abort(); };
  }, [q, formatGame]);

  const term = q.trim().toLowerCase();
  const items = useMemo(() => {
    const acts = actions
      .filter(a => !term || a.label.toLowerCase().includes(term))
      .map(a => ({ kind: "action", key: "a-" + a.id, ...a }));
    const games = (term.length >= 2 ? results : suggestions.slice(0, 5))
      .map(g => ({ kind: "game", key: "g-" + g.id, game: g }));
    return term.length >= 2 ? [...games, ...acts] : [...acts, ...games];
  }, [actions, results, suggestions, term]);

  const run = it => {
    if (!it) return;
    onClose();
    if (it.kind === "game") onPickGame(it.game);
    else it.run();
  };

  const onKey = e => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive(a => Math.min(items.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(a => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); run(items[active]); }
  };

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const gamesLabel = term.length >= 2 ? "Jeux" : "Populaires en ce moment";
  const firstGame = items.findIndex(i => i.kind === "game");
  const firstAction = items.findIndex(i => i.kind === "action");

  return (
    <div className="cmdk-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Recherche rapide" onKeyDown={onKey}>
        <div className="cmdk-input">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input ref={inputRef} value={q} onChange={e => setQ(e.target.value)} placeholder="Chercher un jeu, une page…"
            aria-label="Chercher un jeu" role="combobox" aria-expanded="true" aria-controls="cmdk-list"
            aria-activedescendant={items[active] ? `cmdk-${items[active].key}` : undefined} autoComplete="off" spellCheck="false" />
          {loading ? <div className="spin" style={{ width:14, height:14, borderWidth:2 }} /> : <kbd>Échap</kbd>}
        </div>
        <div className="cmdk-list" id="cmdk-list" role="listbox" ref={listRef}>
          {items.length === 0 && !loading && term.length >= 2 && (
            <div className="cmdk-empty">Aucun jeu trouvé pour « {q.trim()} »</div>
          )}
          {items.map((it, i) => (
            <div key={it.key}>
              {i === firstAction && <div className="cmdk-group">Aller à</div>}
              {i === firstGame && <div className="cmdk-group">{gamesLabel}</div>}
              <div id={`cmdk-${it.key}`} data-idx={i} role="option" aria-selected={i === active}
                className={`cmdk-item${i === active ? " on" : ""}`}
                onMouseMove={() => { if (active !== i) setActive(i); }}
                onClick={() => run(it)}>
                {it.kind === "game" ? (
                  <>
                    {it.game.cover ? <img src={it.game.cover} alt="" loading="lazy" /> : <span className="cmdk-ph" />}
                    <div style={{ minWidth:0, flex:1 }}>
                      <div className="cmdk-title">{it.game.title}</div>
                      <div className="cmdk-sub">{[it.game.year !== "—" ? it.game.year : null, it.game.platform?.split("(")[0]?.trim(), it.game.genre].filter(Boolean).join(" · ")}</div>
                    </div>
                    {it.game.rating && <span className="cmdk-score">{it.game.rating}</span>}
                  </>
                ) : (
                  <>
                    <span className="cmdk-icon" aria-hidden="true">{it.icon}</span>
                    <div className="cmdk-title" style={{ flex:1 }}>{it.label}</div>
                    {it.hint && <kbd>{it.hint}</kbd>}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="cmdk-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> naviguer</span>
          <span><kbd>↵</kbd> ouvrir</span>
          <span><kbd>Échap</kbd> fermer</span>
        </div>
      </div>
    </div>
  );
}
