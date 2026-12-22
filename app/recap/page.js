import RecapClient from "./RecapClient";
import "./recap.css";

export const metadata = {
  title: "Mon année en jeux vidéo — JoystickLog",
  description: "Combien de jeux tu as notés, ton coup de cœur, ton genre de l'année : ton récap annuel JoystickLog, avec une image à partager.",
  alternates: { canonical: "/recap" },
  openGraph: { title: "Mon année en jeux vidéo — JoystickLog", url: "/recap" },
};

export default function RecapPage() {
  return <RecapClient />;
}
