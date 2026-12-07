import { Header, RequirementsCard, ScoreRing, StepList } from "../../ui";
import { stepsFor } from "../../state/decodeView";
import { useActions, useApp } from "../useApp";

/** Screen 5: steps driven by SSE events; requirements fill in as soon as they arrive. */
export function Decoding() {
  const app = useActions();
  const view = useApp((s) => s.decode);
  if (!view) return null;
  return (
    <div className="mx-auto flex min-h-screen max-w-panel flex-col bg-paper">
      <Header variant="cancel" onCancel={() => app.cancelDecode()} />
      <main className="flex flex-1 flex-col gap-4 p-5" aria-busy="true">
        <div className="flex items-center gap-4">
          <ScoreRing score={null} size={96} />
          <h2 className="font-display text-lg font-bold text-ink">Reading the fine print…</h2>
        </div>
        <StepList steps={stepsFor(view)} />
        {view.requirements ? <RequirementsCard requirements={view.requirements} /> : null}
      </main>
      <footer className="border-t border-rule bg-card p-4 font-ui text-xs text-graphite">
        Usually 5–8 seconds. You can keep browsing.
      </footer>
    </div>
  );
}
