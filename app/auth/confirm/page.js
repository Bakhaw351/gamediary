import ConfirmClient from "./ConfirmClient";
import "./confirm.css";

export const metadata = {
  title: "Confirmer mon compte",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export default function ConfirmPage() {
  return <ConfirmClient />;
}
