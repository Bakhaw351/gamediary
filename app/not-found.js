import Link from "next/link";

export const metadata = {
  title: "Page introuvable — JoystickLog",
};

export default function NotFound() {
  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "40px 24px", background: "#0c0b10" }}>
      <style>{`
        .nf-btn{display:inline-flex;align-items:center;gap:8px;background:#ff6b35;color:#160800;font-family:var(--f-ui);font-weight:700;font-size:15px;padding:12px 22px;border-radius:8px;transition:background .15s}
        .nf-btn:hover{background:#ff7d4d}
      `}</style>
      <div style={{ maxWidth: 420 }}>
        <div style={{ fontFamily: "var(--f-mono)", fontSize: 14, color: "rgba(255,255,255,.45)", marginBottom: 14 }}>Erreur 404</div>
        <h1 style={{ fontFamily: "var(--f-display)", fontStretch: "88%", fontSize: "clamp(34px,7vw,52px)", fontWeight: 800, lineHeight: 1, letterSpacing: "-1px", color: "#fff", marginBottom: 16 }}>
          Game over pour cette page.
        </h1>
        <p style={{ fontSize: 16, color: "rgba(255,255,255,.6)", lineHeight: 1.6, marginBottom: 32 }}>
          Elle n’existe pas, ou elle a été déplacée. Le reste du journal est toujours là.
        </p>
        <Link href="/" className="nf-btn">← Retour à l’accueil</Link>
      </div>
    </main>
  );
}
