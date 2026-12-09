import { createRoot } from "react-dom/client";
import App from "./App";
import { AppProvider } from "./state/store";
import { LanguageProvider } from "./i18n";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <LanguageProvider>
    <AppProvider>
      <App />
    </AppProvider>
  </LanguageProvider>
);

// PWA: register the offline app-shell worker. Failure is non-fatal — the app
// simply behaves like a normal website if service workers are unavailable.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}
