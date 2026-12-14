import { StrictMode, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { useLinkInterception, useLocation } from "./nav";
import "./styles.css";

function Root() {
  const { pathname } = useLocation();
  const afterNavigate = useCallback(() => {
    window.scrollTo(0, 0);
    document.getElementById("main")?.focus({ preventScroll: true });
  }, []);
  useLinkInterception(afterNavigate);
  return <App pathname={pathname} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
