import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";
import { App } from "./App";
import { initTheme } from "./theme";

// Dev states pin the theme with ?theme= (see devStates.ts); everything else follows the saved choice.
if (!(__TLDA_DEV__ && new URLSearchParams(location.search).has("theme"))) void initTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
