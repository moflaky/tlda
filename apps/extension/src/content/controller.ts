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
  /** After the URL or title changes, keep re-reading the page this long (the pane renders late). */
  settleMs?: number;
}

/** Busy pages mutate constantly; once a job is found, re-read only after URL/title change. */
export const DETECT_SETTLE_MS = 3000;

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
  const settleMs = deps.settleMs ?? DETECT_SETTLE_MS;
  let job: JobInput | null = null;
  let busy = false;
  let alive = true;
  /** Read once and on change, not on every DOM mutation (each read is an IPC round trip). */
  let settings: Settings | null = null;
  let fingerprint = "";
  let fingerprintAt = 0;

  /**
   * DOM churn calls this about once a second on sites like LinkedIn. Full extraction runs only
   * while nothing is detected yet, within `settleMs` of a URL/title change, or when forced.
   */
  function shouldDetect(force: boolean): boolean {
    const fp = `${getUrl()}
${doc.title}`;
    const at = deps.now().getTime();
    if (fp !== fingerprint) {
      fingerprint = fp;
      fingerprintAt = at;
      return true;
    }
    return force || !job || at - fingerprintAt < settleMs;
  }

  async function refresh(force = false) {
    if (!settings || force) settings = await deps.getSettings();
    if (!alive) return;
    if (doc.visibilityState === "hidden" && !force) return; // background tab: re-read on return
    if (!shouldDetect(force)) return;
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
  const stopSettings = deps.onSettingsChange(() => safe(refresh(true)));
  const onVisible = () => {
    if (doc.visibilityState === "visible") safe(refresh(true));
  };
  doc.addEventListener("visibilitychange", onVisible);
  safe(refresh(true));

  return {
    current: () => job,
    setBusy(b) {
      busy = b;
      safe(refresh(true));
    },
    stop() {
      alive = false;
      stopNav();
      stopApply();
      stopSettings();
      doc.removeEventListener("visibilitychange", onVisible);
      overlay.destroy();
    },
  };
}
