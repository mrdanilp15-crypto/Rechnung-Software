import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./i18n";
// Schrift wird mit der App ausgeliefert (nicht von Google geladen - Datenschutz)
import "@fontsource-variable/inter";
import "./index.css";
import App from "./App";
import { ToastProvider } from "./components/Toast";
import { installNumberInputHelpers } from "./numberInputs";
import { applyAppearance, cachedAppearance } from "./theme/appearance";

installNumberInputHelpers();
applyAppearance(cachedAppearance());

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <App />
      </ToastProvider>
    </BrowserRouter>
  </React.StrictMode>
);

// Macht die App auf dem Handy "installierbar" (Zum Home-Bildschirm hinzufügen) und
// cacht das App-Shell für schnelleres Laden - siehe public/sw.js. Nur in der Produktions-
// Auslieferung (import.meta.env.PROD), damit der Vite-Dev-Server nicht mitgecacht wird.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
// Tipp auf eine Push-Nachricht bei schon offener App: der Service Worker schickt die Zieladresse, die App springt dorthin
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", (e) => {
    const url = e.data && e.data.type === "open" && typeof e.data.url === "string" ? e.data.url : null;
    if (!url || !url.startsWith("/")) return;
    window.history.pushState({}, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}
