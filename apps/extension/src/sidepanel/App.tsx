import { useEffect, useMemo } from "react";
import { PENDING_DECODE_KEY } from "../lib/messages";
import { send } from "../lib/messages";
import { chromeDeps } from "../state/chromeDeps";
import { chromeTabFollowDeps, followActiveTab } from "../state/followTab";
import { createAppStore, type AppStore } from "../state/store";
import { Confirm } from "./screens/Confirm";
import { Decoding } from "./screens/Decoding";
import { Gate } from "./screens/Gate";
import { Job } from "./screens/Job";
import { ResumeScreen } from "./screens/Resume";
import { Results } from "./screens/Results";
import { Settings } from "./screens/Settings";
import { Tailor } from "./screens/Tailor";
import { Tracker } from "./screens/Tracker";
import { Welcome } from "./screens/Welcome";
import { AppProvider, useApp } from "./useApp";

/**
 * "Continue (dev)" (POST /auth/dev) is offered only in development builds (`pnpm dev`), and
 * VITE_DEV_AUTH=false turns it off there too. Production builds never include it.
 */
export const DEV_AUTH =
  __TLDA_DEV__ &&
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_DEV_AUTH !==
    "false";

function Screen({ devAuth }: { devAuth: boolean }) {
  const screen = useApp((s) => s.screen);
  const ready = useApp((s) => s.ready);
  if (!ready) return null;
  switch (screen) {
    case "welcome":
      return <Welcome devAuth={devAuth} />;
    case "resume":
      return <ResumeScreen />;
    case "confirm":
      return <Confirm />;
    case "job":
      return <Job />;
    case "decoding":
      return <Decoding />;
    case "results":
      return <Results />;
    case "tailor":
      return <Tailor />;
    case "tracker":
      return <Tracker />;
    case "settings":
      return <Settings />;
    case "pass":
      return <Gate kind="pass" />;
    case "paused":
      return <Gate kind="paused" />;
  }
}

export function App({ app: given }: { app?: AppStore }) {
  const app = useMemo(() => given ?? createAppStore(chromeDeps(DEV_AUTH)), [given]);
  useEffect(() => {
    let stopFollow: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      let skipInit = false;
      if (__TLDA_DEV__) {
        const dev = await import("./devStates");
        skipInit = await dev.applyDevState(app, location.search);
      }
      if (!skipInit) await app.init();
      void send({ type: "badge:refresh" }).catch(() => undefined);
      // Follow the active tab's detected job (no pill click needed). Not in the dev gallery states.
      if (!skipInit && !cancelled) {
        stopFollow = followActiveTab(chromeTabFollowDeps(), (job, tabId) =>
          app.setDetectedJob(job, tabId),
        );
      }
    })();
    // A pill click or hotkey while the panel is open leaves a new pending decode.
    const onChange = (changes: Record<string, unknown>, area: string) => {
      if (area === "session" && PENDING_DECODE_KEY in changes) void app.consumePending();
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => {
      cancelled = true;
      stopFollow?.();
      chrome.storage.onChanged.removeListener(onChange);
    };
  }, [app]);
  return (
    <AppProvider app={app}>
      <Screen devAuth={DEV_AUTH} />
    </AppProvider>
  );
}
