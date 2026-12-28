import UnsubscribeClient from "./UnsubscribeClient";
import "./unsubscribe.css";

export const metadata = {
  title: "Se désinscrire du mail mensuel",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export default function UnsubscribePage() {
  return <UnsubscribeClient />;
}
