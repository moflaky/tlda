import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { routeFor, TITLES } from "./routes";
import "./styles.css";

const route = routeFor(window.location.pathname);
document.title = TITLES[route];
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App route={route} />
  </StrictMode>,
);
