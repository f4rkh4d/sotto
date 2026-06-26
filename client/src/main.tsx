import "./ui/styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { applyTheme, loadThemeId } from "./lib/theme.js";

applyTheme(loadThemeId());

// Register the service worker so Sotto is installable (PWA) and can receive
// background push. Best effort - failures are non-fatal.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => { /* noop */ }); });
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
