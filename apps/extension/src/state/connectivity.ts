/** The few browser hooks the connectivity watcher needs; tests pass fakes. */
export interface ConnectivityEnv {
  isOnline(): boolean;
  /** `window`: online / offline / focus events. */
  win: Pick<EventTarget, "addEventListener" | "removeEventListener">;
  /** `document`: visibilitychange. */
  doc: Pick<EventTarget, "addEventListener" | "removeEventListener"> & {
    readonly visibilityState: string;
  };
}

export const browserConnectivity = (): ConnectivityEnv => ({
  isOnline: () => navigator.onLine,
  win: window,
  doc: document,
});

/**
 * Keeps `offline` in step with the browser: starts from navigator.onLine, follows the online and
 * offline events, and, because a failed request can mark the panel offline while the browser still
 * says online (so no `online` event will ever come), also re-checks when the panel is shown or
 * focused again. Event-driven only, no timers. Returns the cleanup.
 */
export function watchConnectivity(
  app: { setOffline(offline: boolean): void },
  env: ConnectivityEnv,
): () => void {
  const sync = () => app.setOffline(!env.isOnline());
  const onVisible = () => {
    if (env.doc.visibilityState === "visible") sync();
  };
  sync();
  env.win.addEventListener("online", sync);
  env.win.addEventListener("offline", sync);
  env.win.addEventListener("focus", sync);
  env.doc.addEventListener("visibilitychange", onVisible);
  return () => {
    env.win.removeEventListener("online", sync);
    env.win.removeEventListener("offline", sync);
    env.win.removeEventListener("focus", sync);
    env.doc.removeEventListener("visibilitychange", onVisible);
  };
}
