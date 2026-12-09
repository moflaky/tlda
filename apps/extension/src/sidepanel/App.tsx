import { useEffect, useMemo, useRef } from "react";
import { PENDING_DECODE_KEY } from "../lib/messages";
import { send } from "../lib/messages";
import { isBack } from "../lib/motion";
import { chromeDeps } from "../state/chromeDeps";
import { browserConnectivity, watchConnectivity } from "../state/connectivity";
import { chromeTabFollowDeps, followActiveTab } from "../state/followTab";
import { createAppStore, type AppState, type AppStore } from "../state/store";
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
import { UndoToast } from "./parts/UndoToast";
import { AppProvider, useApp } from "./useApp";

/**
 * "Continue (dev)" (POST /auth/dev) is offered only in development builds (`pnpm dev`), and
 * VITE_DEV_AUTH=false turns it off there too. Production builds never include it.
 */
export const DEV_AUTH =
  __TLDA_DEV__ &&
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_DEV_AUTH !==
    "false";

/**
 * Each screen change remounts the screen under a keyed wrapper that slides it in (CSS only, 150 ms,
 * off under reduced motion). The first screen after load does not animate.
 */
function Screen({ devAuth }: { devAuth: boolean }) {
  const screen = useApp((s) => s.screen);
  const history = useApp((s) => s.history);
  const ready = useApp((s) => s.ready);
  const cur = useRef<{
    screen: string;
    history: readonly string[];
    animate: boolean;
    dir: "fwd" | "back";
  } | null>(null);
  if (ready && cur.current?.screen !== screen) {
    const prev = cur.current;
    // Decided once per screen instance, so a re-render mid-slide never cuts the animation short.
    cur.current = {
      screen,
      history,
      animate: prev !== null,
      dir: prev && isBack(prev, { screen, history }) ? "back" : "fwd",
    };
  } else if (cur.current) {
    cur.current.history = history;
  }
  if (!ready) return null;
  const c = cur.current!;
  return (
    <div key={screen} className={c.animate ? "tl-screen-in" : undefined} data-dir={c.animate ? c.dir : undefined}>
      <ScreenBody screen={screen} devAuth={devAuth} />
    </div>
  );
}

function ScreenBody({ screen, devAuth }: { screen: AppState["screen"]; devAuth: boolean }) {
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
    let stopConnectivity: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      let skipInit = false;
      if (__TLDA_DEV__) {
        const dev = await import("./devStates");
        skipInit = await dev.applyDevState(app, location.search);
      }
      if (cancelled) return;
      // Not in the dev gallery states: they seed `offline` themselves and must keep it.
      if (!skipInit) stopConnectivity = watchConnectivity(app, browserConnectivity());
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
    // The panel is closing: send a delete that is still inside its undo window. The message goes
    // to the service worker, which makes the request and outlives the panel.
    const flush = () => void app.flushDelete();
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      cancelled = true;
      flush();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
      stopConnectivity?.();
      stopFollow?.();
      chrome.storage.onChanged.removeListener(onChange);
    };
  }, [app]);
  return (
    <AppProvider app={app}>
      <Screen devAuth={DEV_AUTH} />
      <UndoToast />
    </AppProvider>
  );
}
