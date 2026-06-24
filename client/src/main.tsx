import "./ui/styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { applyTheme, loadThemeId } from "./lib/theme.js";

applyTheme(loadThemeId());

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
