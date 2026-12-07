import { useEffect } from "react";
import { send } from "../lib/messages";

/** Minimal shell. Screens (P1-18) replace this body. */
export function App() {
  useEffect(() => {
    // Refresh the toolbar badge whenever the panel opens.
    void send({ type: "badge:refresh" }).catch(() => undefined);
  }, []);

  return (
    <main className="mx-auto min-h-screen max-w-panel p-4">
      <h1 className="font-display text-xl font-semibold">tl;da</h1>
      <p className="mt-2 text-sm text-graphite">
        Open a job post and press Alt+Shift+D to decode it.
      </p>
    </main>
  );
}
