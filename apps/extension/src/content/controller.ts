import type { JobInput } from "@tlda/shared";
import { applyButtonsFor } from "../adapters";
import type { ApplyCheck, Message, ResponseMap } from "../lib/messages";
import { jobKey } from "../lib/jobkey";
import type { Settings } from "../lib/settings";
import { watchApply } from "./applyWatcher";
import { detectJob } from "./detect";
import { watchNavigation } from "./navigation";
import type { Overlay } from "./overlay";

export interface ControllerDeps {
  doc: Document;
  win: Window;
  overlay: Overlay;
  /** Current page URL. Defaults to win.location.href. */
  getUrl?: () => string;
  now: () => Date;
  send: <M extends Message>(msg: M) => Promise<ResponseMap[M["type"]]>;
  getSettings: () => Promise<Settings>;
  onSettingsChange: (cb: () => void) => () => void;
  debounceMs?: number;
  /** Called when the passively detected job changes (including to null). */
  onJobChange?: (job: JobInput | null) => void;
}

/** Swallow rejections (e.g. extension context invalidated) so nothing leaks into the page. */
const safe = (p: Promise<unknown>): void => void p.catch(() => undefined);

const sameJob = (a: JobInput | null, b: JobInput | null) =>
  a === b ||
  (!!a && !!b && jobKey(a.url) === jobKey(b.url) && a.title === b.title && a.company === b.company);

/** Wires detection, the pill and the apply watcher for one page. Returns a stop function. */
export function startContent(deps: ControllerDeps): {
  stop: () => void;
  current: () => JobInput | null;
  setBusy: (busy: boolean) => void;
} {
  const { doc, win, overlay, send } = deps;
  const getUrl = deps.getUrl ?? (() => win.location.href);
  let job: JobInput | null = null;
  let busy = false;
  let alive = true;

  async function refresh() {
    const settings = await deps.getSettings();
    if (!alive) return;
    const next = detectJob(doc, getUrl(), deps.now());
    if (!sameJob(job, next)) {
      job = next;
      try {
        deps.onJobChange?.(job);
      } catch {
        /* never surface errors into the page */
      }
    }
    if (job && settings.showPill && !busy) {
      overlay.showPill(() => {
        safe(send({ type: "decode:request", job, open: true }));
      });
    } else {
      overlay.hidePill();
    }
  }

  async function onApply() {
    const settings = await deps.getSettings();
    if (!alive || !settings.askApplied || overlay.isToastOpen()) return;
    let check: ApplyCheck | null;
    try {
      check = await send({ type: "apply:check", url: job?.url ?? getUrl() });
    } catch {
      return; // worker unavailable: stay silent, the site's flow is unaffected
    }
    if (!check || !alive) return;
    const { decodeId, company, firstTime } = check;
    overlay.showToast({
      company: company ?? job?.company ?? null,
      firstTime,
      onYes: async () => {
        await send({ type: "apply:confirm", decodeId });
      },
    });
  }

  const stopNav = watchNavigation(win, doc, () => safe(refresh()), deps.debounceMs);
  const stopApply = watchApply(
    doc,
    () => applyButtonsFor(doc, getUrl()),
    () => safe(onApply()),
  );
  const stopSettings = deps.onSettingsChange(() => safe(refresh()));
  safe(refresh());

  return {
    current: () => job,
    setBusy(b) {
      busy = b;
      safe(refresh());
    },
    stop() {
      alive = false;
      stopNav();
      stopApply();
      stopSettings();
      overlay.destroy();
    },
  };
}
