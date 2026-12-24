"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "../../../lib/supabase";

// Where the person lands after confirming. Fixed on purpose: never taken from the URL,
// so a crafted link can't bounce someone to another site.
const HOME = "/";
const ALLOWED_TYPES = new Set(["email", "signup"]);
// Supabase token hashes are hex; stay a little lenient but refuse anything odd.
const TOKEN_RE = /^[A-Za-z0-9_-]{16,256}$/;

function readParams() {
  const p = new URLSearchParams(window.location.search);
  const tokenHash = p.get("token_hash") || "";
  const type = p.get("type") || "";
  if (!TOKEN_RE.test(tokenHash) || !ALLOWED_TYPES.has(type)) return null;
  return { tokenHash, type };
}

function Turnstile({ onToken }) {
  const ref = useRef(null);
  const idRef = useRef(null);
  const cbRef = useRef(onToken);
  useEffect(() => { cbRef.current = onToken; }, [onToken]);

  useEffect(() => {
    const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    if (!sitekey) return;
    let timer;
    const render = () => {
      if (!window.turnstile || !ref.current || idRef.current) return;
      try {
        idRef.current = window.turnstile.render(ref.current, {
          sitekey,
          theme: "dark",
          callback: t => cbRef.current(t),
          "expired-callback": () => cbRef.current(""),
          "error-callback": () => cbRef.current(""),
        });
      } catch { /* widget failed to render: the send button stays disabled */ }
    };
    if (window.turnstile) render();
    else {
      if (!document.querySelector('script[src*="challenges.cloudflare.com/turnstile"]')) {
        const s = document.createElement("script");
        s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
        s.async = true; s.defer = true;
        document.head.appendChild(s);
      }
      timer = setInterval(() => { if (window.turnstile) { clearInterval(timer); render(); } }, 100);
    }
    return () => {
      clearInterval(timer);
      if (idRef.current && window.turnstile) { try { window.turnstile.remove(idRef.current); } catch {} }
      idRef.current = null;
    };
  }, []);

  return <div ref={ref} className="cf-captcha" />;
}

function ResendForm() {
  const [email, setEmail] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sent, setSent] = useState(false);
  const needsCaptcha = !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  const resetCaptcha = () => { setCaptcha(""); setCaptchaKey(k => k + 1); };

  const send = async e => {
    e.preventDefault();
    const addr = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) { setErr("Entre une adresse e-mail valide."); return; }
    if (needsCaptcha && !captcha) { setErr("Coche la case anti-robot pour continuer."); return; }
    setBusy(true); setErr("");
    try {
      if (needsCaptcha) {
        const r = await fetch("/api/verify-captcha", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: captcha }),
        });
        const { success } = await r.json().catch(() => ({}));
        if (!success) { setErr("La vérification anti-robot a échoué, réessaie."); resetCaptcha(); setBusy(false); return; }
      }
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: addr,
        options: { emailRedirectTo: "https://joystick-log.com" },
      });
      if (error) {
        if (error.status === 429 || /security purposes|rate limit/i.test(error.message || "")) {
          setErr("Un mail vient déjà de partir. Attends une minute avant d’en demander un autre.");
        } else {
          setErr("Impossible d’envoyer le mail pour l’instant. Réessaie dans un moment.");
        }
        resetCaptcha();
        setBusy(false);
        return;
      }
      setSent(true);
    } catch {
      setErr("Connexion impossible. Vérifie ton réseau et réessaie.");
      resetCaptcha();
    }
    setBusy(false);
  };

  if (sent) {
    return (
      <p className="cf-msg cf-ok" role="status">
        C’est envoyé. Si un compte en attente existe pour cette adresse, un nouveau lien vient de partir. Pense à regarder dans les spams.
      </p>
    );
  }

  return (
    <form onSubmit={send} noValidate>
      <p className="cf-small">Recevoir un nouveau lien de confirmation :</p>
      <label htmlFor="cf-email" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Adresse e-mail</label>
      <input id="cf-email" className="cf-inp" type="email" name="email" autoComplete="email" inputMode="email"
        placeholder="ton@email.com" value={email} onChange={e => setEmail(e.target.value)} />
      {needsCaptcha && <Turnstile key={captchaKey} onToken={setCaptcha} />}
      {err && <p className="cf-msg cf-err" role="alert">{err}</p>}
      <button className="cf-btn" type="submit" disabled={busy}>
        {busy && <span className="cf-spin" aria-hidden="true" />}
        {busy ? "Envoi…" : "Renvoyer le mail"}
      </button>
    </form>
  );
}

export default function ConfirmClient() {
  // checking → ready → verifying → done | expired | failed ; or invalid when the link is malformed
  const [state, setState] = useState("checking");
  const [signedIn, setSignedIn] = useState(false);
  const paramsRef = useRef(null);
  const verifyingRef = useRef(false);

  useEffect(() => {
    // Only reads the URL and the local session. Nothing is sent to Supabase here:
    // mail scanners that open the link must not be able to consume it.
    paramsRef.current = readParams();
    supabase.auth.getSession()
      .catch(() => ({}))
      .then(res => {
        setSignedIn(!!res?.data?.session?.user);
        setState(paramsRef.current ? "ready" : "invalid");
      });
  }, []);

  useEffect(() => {
    if (state !== "done") return;
    const t = setTimeout(() => window.location.replace(HOME), 1600);
    return () => clearTimeout(t);
  }, [state]);

  const confirm = async () => {
    const p = paramsRef.current;
    if (!p || verifyingRef.current) return;
    verifyingRef.current = true;
    setState("verifying");
    try {
      const { data, error } = await supabase.auth.verifyOtp({ token_hash: p.tokenHash, type: p.type });
      if (error || !data?.session) {
        // 5xx or no status = server or network trouble: the link may still be good.
        const transient = !error || !error.status || error.status >= 500;
        setState(transient ? "failed" : "expired");
      } else {
        setState("done");
      }
    } catch {
      setState("failed");
    }
    verifyingRef.current = false;
  };

  let content;
  if (state === "checking") {
    content = <p className="cf-text" aria-busy="true">Chargement…</p>;
  } else if (state === "ready" || state === "verifying") {
    content = (
      <>
        <h1 className="cf-title">Bienvenue sur JoystickLog</h1>
        <p className="cf-text">Plus qu’une étape : confirme ton adresse e-mail pour activer ton compte et commencer ton journal.</p>
        <button className="cf-btn" type="button" onClick={confirm} disabled={state === "verifying"} autoFocus>
          {state === "verifying" && <span className="cf-spin" aria-hidden="true" />}
          {state === "verifying" ? "Confirmation…" : "Confirmer mon compte"}
        </button>
      </>
    );
  } else if (state === "done") {
    content = (
      <>
        <div className="cf-icon cf-icon-ok" aria-hidden="true">✓</div>
        <h1 className="cf-title">Compte confirmé</h1>
        <p className="cf-text" role="status">Tu es connecté·e. On te ramène sur l’accueil…</p>
        <a className="cf-btn" href={HOME} style={{ textDecoration: "none" }}>Aller à l’accueil</a>
      </>
    );
  } else if (state === "failed") {
    content = (
      <>
        <div className="cf-icon cf-icon-err" aria-hidden="true">!</div>
        <h1 className="cf-title">Ça n’a pas marché</h1>
        <p className="cf-text">Impossible de joindre le serveur pour l’instant. Ton lien est peut-être encore valable : réessaie dans un instant.</p>
        <button className="cf-btn" type="button" onClick={confirm}>Réessayer</button>
        <div className="cf-divider" />
        <ResendForm />
      </>
    );
  } else {
    content = (
      <>
        <div className="cf-icon cf-icon-err" aria-hidden="true">!</div>
        <h1 className="cf-title">{state === "invalid" ? "Lien incomplet" : "Lien expiré"}</h1>
        <p className="cf-text">
          {state === "invalid"
            ? "Ce lien de confirmation est incomplet ou mal copié. Ouvre-le directement depuis le mail, ou demande-en un nouveau."
            : "Ce lien a expiré ou a déjà servi. Si ton compte est déjà confirmé, connecte-toi depuis l’accueil. Sinon, demande un nouveau lien."}
        </p>
        <ResendForm />
      </>
    );
  }

  return (
    <main className="cf-root">
      <div className="cf-card">
        <div className="cf-bar" />
        <div className="cf-body">
          <a href={HOME} className="cf-logo" aria-label="JoystickLog, accueil"><i />JoystickLog</a>
          {content}
          {signedIn && state !== "done" && (
            <div><a className="cf-link" href={HOME}>Tu es déjà connecté·e sur ce navigateur → aller à l’accueil</a></div>
          )}
          {state !== "done" && !signedIn && (
            <div><a className="cf-link" href={HOME}>← Retour à l’accueil</a></div>
          )}
        </div>
      </div>
    </main>
  );
}
