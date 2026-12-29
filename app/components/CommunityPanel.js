"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

const SITE = "https://joystick-log.com";

const card = { background: "rgba(255,255,255,.025)", border: "1px solid rgba(255,255,255,.07)", borderRadius: 16, padding: "18px 20px" };
const label = { fontFamily: "var(--f-ui)", fontSize: 11, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: "var(--accent-2, #8ea6ff)", marginBottom: 6 };
const title = { fontFamily: "var(--f-display)", fontWeight: 800, fontSize: 17, color: "#fff", marginBottom: 4 };
const text = { fontFamily: "var(--f-body)", fontSize: 13, color: "rgba(255,255,255,.56)", lineHeight: 1.55 };

export const inviteLink = username => `${SITE}/?ref=${encodeURIComponent(username)}`;
export const profileCardUrl = username => `/api/og/profile?u=${encodeURIComponent(username)}`;

/* Small pill shown next to the first rating ever given to a game on the site. */
export const PioneerBadge = ({ size = "sm" }) => (
  <span title="Premier membre à avoir noté ce jeu sur JoystickLog"
    style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "rgba(255,107,53,.12)", border: "1px solid rgba(255,107,53,.35)", color: "#ff8a5c", borderRadius: 6, padding: size === "sm" ? "1px 8px" : "3px 10px", fontSize: size === "sm" ? 11 : 12, fontFamily: "var(--f-ui)", fontWeight: 700, whiteSpace: "nowrap" }}>
    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17l-6.1 3.4 1.5-6.8L2.2 9l6.9-.7z" /></svg>
    Premier avis
  </span>
);

async function share({ url, file, text: msg }) {
  try {
    if (file && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: msg }); return "shared"; }
    if (navigator.share) { await navigator.share({ url, text: msg }); return "shared"; }
  } catch (e) { if (e?.name === "AbortError") return "cancelled"; }
  return "unsupported";
}

async function copy(value) {
  try { await navigator.clipboard.writeText(value); return true; } catch { return false; }
}

const InviteCard = ({ username }) => {
  const [count, setCount] = useState(null);
  const [copied, setCopied] = useState(false);
  const link = inviteLink(username);

  useEffect(() => {
    let alive = true;
    supabase.rpc("referral_count").then(({ data, error }) => { if (alive && !error && typeof data === "number") setCount(data); });
    return () => { alive = false; };
  }, []);

  const onCopy = async () => { if (await copy(link)) { setCopied(true); setTimeout(() => setCopied(false), 1800); } };
  const onShare = async () => {
    const r = await share({ url: link, text: "Je note mes jeux sur JoystickLog, rejoins-moi :" });
    if (r === "unsupported") onCopy();
  };

  return (
    <div style={card}>
      <div style={label}>Inviter des amis</div>
      <div style={title}>{count ? `${count} ami${count > 1 ? "s" : ""} inscrit${count > 1 ? "s" : ""} grâce à toi` : "Fais venir tes potes"}</div>
      <p style={{ ...text, marginBottom: 12 }}>Partage ton lien : chaque ami qui crée son compte avec s’affiche ici.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input readOnly value={link} onFocus={e => e.target.select()} aria-label="Ton lien d’invitation" className="inp"
          style={{ flex: "1 1 220px", minWidth: 0, fontSize: 12, fontFamily: "var(--f-mono)", padding: "9px 12px" }} />
        <button className="btn" onClick={onShare} style={{ padding: "9px 16px", fontSize: 13 }}>Partager</button>
        <button className="btn-ghost" onClick={onCopy} style={{ padding: "9px 14px", fontSize: 13 }}>{copied ? "Copié ✓" : "Copier"}</button>
      </div>
    </div>
  );
};

const ShareCard = ({ username }) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [stamp, setStamp] = useState(0);
  const [failed, setFailed] = useState(false);
  const src = `${profileCardUrl(username)}&v=${stamp}`;

  const getFile = async () => {
    const r = await fetch(src);
    if (!r.ok) throw new Error(String(r.status));
    return new File([await r.blob()], `joysticklog-${username}.png`, { type: "image/png" });
  };
  const onShare = async () => {
    setBusy(true); setMsg("");
    try {
      const res = await share({ file: await getFile(), url: inviteLink(username), text: `Mon journal de jeux sur JoystickLog : ${inviteLink(username)}` });
      if (res === "unsupported") setMsg("Ton navigateur ne permet pas le partage direct : télécharge l’image puis poste-la.");
    } catch { setMsg("Impossible de préparer l’image pour le moment."); }
    setBusy(false);
  };
  const onDownload = async () => {
    setBusy(true); setMsg("");
    try {
      const file = await getFile();
      const url = URL.createObjectURL(file);
      const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch { setMsg("Impossible de télécharger l’image pour le moment."); }
    setBusy(false);
  };

  return (
    <div style={card}>
      <div style={label}>Carte de profil</div>
      <div style={title}>Montre ta ludothèque</div>
      <p style={{ ...text, marginBottom: 12 }}>Une image prête à poster sur TikTok ou Instagram, avec tes stats et ton top 3.</p>
      <button className="btn" onClick={() => { setStamp(Date.now()); setFailed(false); setMsg(""); setOpen(true); }} style={{ padding: "9px 16px", fontSize: 13 }}>Créer ma carte</button>

      {open && (
        <div onClick={() => setOpen(false)} role="dialog" aria-modal="true" aria-label="Ta carte de profil"
          style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(6,5,9,.88)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, animation: "fadeIn .2s" }}>
          <div onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth: 380, display: "flex", flexDirection: "column", gap: 12 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {failed
              ? <p style={{ ...text, textAlign: "center", padding: "40px 10px", background: "#16141c", borderRadius: 16 }}>Impossible de créer ta carte pour le moment. Vérifie que ton profil est public, puis réessaie.</p>
              : <img src={src} alt={`Carte de profil de ${username}`} width={1080} height={1350} onError={() => setFailed(true)}
                  style={{ width: "auto", maxWidth: "100%", height: "auto", maxHeight: "calc(100dvh - 190px)", aspectRatio: "1080 / 1350", alignSelf: "center", borderRadius: 16, background: "#16141c", border: "1px solid rgba(255,255,255,.08)" }} />}
            {msg && <p style={{ ...text, color: "#ffd166", textAlign: "center" }}>{msg}</p>}
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn" disabled={busy || failed} onClick={onShare} style={{ flex: 1, padding: "11px", fontSize: 14 }}>{busy ? "…" : "Partager"}</button>
              <button className="btn-ghost" disabled={busy || failed} onClick={onDownload} style={{ flex: 1, padding: "11px", fontSize: 14 }}>Télécharger</button>
            </div>
            <button onClick={() => setOpen(false)} style={{ background: "none", border: "none", color: "rgba(255,255,255,.45)", cursor: "pointer", fontFamily: "var(--f-ui)", fontSize: 13, padding: 6 }}>Fermer</button>
          </div>
        </div>
      )}
    </div>
  );
};

/* Own profile: invite link + share card. Needs a pseudo (both use it). */
export default function CommunityPanel({ username, userId }) {
  const [isPublic, setIsPublic] = useState(true);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    supabase.from("profiles").select("is_public").eq("id", userId).maybeSingle()
      .then(({ data }) => { if (alive && data) setIsPublic(data.is_public !== false); });
    return () => { alive = false; };
  }, [userId]);
  if (!username) return null;
  return (
    <div className="community-panel" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12, marginBottom: 28 }}>
      <InviteCard username={username} />
      {isPublic
        ? <ShareCard username={username} />
        : <div style={card}><div style={label}>Carte de profil</div><p style={text}>Ton profil est privé : passe-le en public dans tes réglages pour créer ta carte.</p></div>}
    </div>
  );
}
