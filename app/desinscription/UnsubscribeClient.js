"use client";

import { useEffect, useState } from "react";

const HOME = "/";

export default function UnsubscribeClient() {
  // checking → ready → sending → done | error ; invalid when the link is malformed
  const [state, setState] = useState("checking");
  const [params, setParams] = useState(null);

  useEffect(() => {
    // Opening the page changes nothing: only the button unsubscribes.
    const p = new URLSearchParams(window.location.search);
    const u = p.get("u") || "", s = p.get("s") || "";
    const ok = /^[0-9a-f-]{36}$/i.test(u) && /^[A-Za-z0-9_-]{32}$/.test(s);
    Promise.resolve().then(() => { setParams(ok ? { u, s } : null); setState(ok ? "ready" : "invalid"); });
  }, []);

  const unsubscribe = async () => {
    if (!params || state === "sending") return;
    setState("sending");
    try {
      const r = await fetch("/api/newsletter/unsubscribe", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params),
      });
      setState(r.ok ? "done" : r.status === 400 ? "invalid" : "error");
    } catch {
      setState("error");
    }
  };

  let content;
  if (state === "checking") content = <p className="cf-text" aria-busy="true">Chargement…</p>;
  else if (state === "ready" || state === "sending") content = (
    <>
      <h1 className="cf-title">Se désinscrire du mail mensuel</h1>
      <p className="cf-text">Tu ne recevras plus le mail mensuel de JoystickLog. Ton compte, tes notes et tes listes ne changent pas.</p>
      <button className="cf-btn" type="button" onClick={unsubscribe} disabled={state === "sending"}>
        {state === "sending" && <span className="cf-spin" aria-hidden="true" />}
        {state === "sending" ? "Désinscription…" : "Me désinscrire"}
      </button>
    </>
  );
  else if (state === "done") content = (
    <>
      <div className="cf-icon cf-icon-ok" aria-hidden="true">✓</div>
      <h1 className="cf-title">C’est fait</h1>
      <p className="cf-text" role="status">Tu ne recevras plus le mail mensuel. Tu peux le réactiver quand tu veux dans ton profil, onglet Confidentialité.</p>
      <a className="cf-btn" href={HOME} style={{ textDecoration: "none" }}>Aller à l’accueil</a>
    </>
  );
  else if (state === "error") content = (
    <>
      <div className="cf-icon cf-icon-err" aria-hidden="true">!</div>
      <h1 className="cf-title">Ça n’a pas marché</h1>
      <p className="cf-text">Le serveur ne répond pas pour l’instant. Réessaie dans un moment, ou désactive le mail dans ton profil, onglet Confidentialité.</p>
      <button className="cf-btn" type="button" onClick={unsubscribe}>Réessayer</button>
    </>
  );
  else content = (
    <>
      <div className="cf-icon cf-icon-err" aria-hidden="true">!</div>
      <h1 className="cf-title">Lien invalide</h1>
      <p className="cf-text">Ce lien de désinscription est incomplet ou abîmé. Ouvre-le directement depuis le mail, ou désactive le mail mensuel dans ton profil, onglet Confidentialité.</p>
    </>
  );

  return (
    <main className="cf-root">
      <div className="cf-card">
        <div className="cf-bar" />
        <div className="cf-body">
          <a href={HOME} className="cf-logo" aria-label="JoystickLog, accueil"><i />JoystickLog</a>
          {content}
          {state !== "done" && <div><a className="cf-link" href={HOME}>← Retour à l’accueil</a></div>}
        </div>
      </div>
    </main>
  );
}
