import {
  LIMITS,
  resumeHash,
  type ApplicationStatus,
  type DecodeRequest,
  type DecodeSummary,
  type FollowUp,
  type JobInput,
  type MeResponse,
} from "@tlda/shared";
import { createStore, type StoreApi } from "zustand/vanilla";
import { createDecodedStore } from "../background/decoded";
import { jobKey } from "../lib/jobkey";
import type { Kv } from "../lib/kv";
import {
  PENDING_DECODE_KEY,
  type DecodeListPage,
  type DecodePortOut,
  type Message,
  type PendingDecode,
  type ResponseMap,
} from "../lib/messages";
import { DEFAULT_SETTINGS, readSettings, writeSettings, type Settings } from "../lib/settings";
import {
  clearResume,
  getResume,
  parsePastedText,
  parseResumeFile,
  RESUME_KEY,
  ResumeError,
  saveResume,
  type ParsedResume,
  type StoredResume,
} from "../resume";
import type { FollowUpAnswer } from "../ui";
import { applyDecodeEvent, emptyView, viewFromResult, type DecodeView } from "./decodeView";
import { DUPLICATE_BANNER, errorInfo, errorUi, type ErrorInfo } from "./errors";
import { answerToRequest, SNOOZE_KEY, snoozeFollowUp, withoutSnoozed } from "./followups";
import {
  emptyEntry,
  initialTailor,
  replaceBullet,
  tailorError,
  tailorKey,
  type TailorEntry,
  type TailorKind,
  type TailorState,
  type TailorTone,
} from "./tailor";
import { claimLocalData, DATA_OWNER_KEY, RESUME_SKIPPED_KEY } from "./dataOwner";
import { forgetPendingDeletes, pendingDeletesFor, trackPendingDelete } from "./pendingDeletes";
import {
  countStages,
  filterQuery,
  matchesFilters,
  shiftCounts,
  type ExtraFilter,
  type Stage,
  type StageCounts,
} from "./tracker";

export type Screen =
  | "welcome"
  | "resume"
  | "confirm"
  | "job"
  | "decoding"
  | "results"
  | "tailor" // screen 7
  | "tracker"
  | "settings"
  | "pass" // screen 8
  | "paused"; // screen 11

export { RESUME_SKIPPED_KEY };
/** How long the "Deleted. Undo" toast stays up before the DELETE is sent. */
export const UNDO_MS = 5_000;
export const SESSION_ENDED_NOTICE = "Your session ended. Sign in again.";
export const OFFLINE_COPY = "You’re offline. Decodes need a connection.";

/** A tracker row removed from the list whose DELETE has not been sent yet. */
/** Answered from storage, so an answer proves nothing about the connection. */
const LOCAL_ONLY: ReadonlySet<Message["type"]> = new Set([
  "auth:status",
  "auth:signout",
  "badge:refresh",
]);

export interface PendingDelete {
  /** Whose list it belongs to (the retry list is per user). */
  userId: string;
  item: DecodeSummary;
  index: number;
}

/** Where a plain "Get the Pass" link came from; picks the one line under the headline. */
export type PassEntry = "meter" | "upsell" | "export" | "stats";

export interface Gate {
  code: string;
  /** `generic` is any "Get the Pass" link (no API error behind it). */
  headline: "quota" | "tailor" | "paused" | "generic";
  resetsAt?: string;
  from?: PassEntry;
}

/** The sharing toggle (PATCH /me). */
export interface SharingState {
  saving: boolean;
  error: string | null;
}

/** Privacy card actions (P2-10): delete account, and the Tracker's CSV export. */
export interface AccountState {
  deleting: boolean;
  deleteError: string | null;
  exporting: boolean;
  exportError: string | null;
}

/** Settings > Privacy > Clear history: an inline confirm, then DELETE /decodes. */
export interface ClearHistoryState {
  step: "idle" | "confirm";
  /** Decodes that would go; null while counting or when the count could not be read. */
  count: number | null;
  clearing: boolean;
  error: string | null;
  /** Shown as "History cleared." until the next attempt. */
  done: boolean;
}

export const initialClearHistory = (): ClearHistoryState => ({
  step: "idle",
  count: null,
  clearing: false,
  error: null,
  done: false,
});

export interface TrackerState {
  /** Pipeline stage (All / Saved / Applied / Interview). */
  stage: Stage;
  /** Extra filters from the Filter menu: Waiting, High ghost risk, 70+ fit. */
  extras: ExtraFilter[];
  q: string;
  /** Pipeline numbers over the whole tracker, whatever is filtered. Null until first loaded. */
  counts: StageCounts | null;
  items: DecodeSummary[];
  nextCursor: string | null;
  /** First page in flight. */
  loading: boolean;
  loadingMore: boolean;
  loaded: boolean;
  error: string | null;
}

export interface ResumeUi {
  mode: "drop" | "paste";
  parsing: boolean;
  dragOver: boolean;
  error: string | null;
  /** Reached from Settings / "Replace" rather than onboarding: Back goes there, no Skip. */
  fromSettings: boolean;
}

export interface AppState {
  ready: boolean;
  screen: Screen;
  /** Screens to return to with Back. */
  history: Screen[];
  auth: { signedIn: boolean; signingIn: boolean; error: string | null };
  /** One line on screen 1 explaining why the user is back there (session ended). */
  notice: string | null;
  /** No connection: navigator.onLine is false or a request failed at the network level. */
  offline: boolean;
  /** The last tracker delete, still undoable (5 s). */
  pendingDelete: PendingDelete | null;
  me: MeResponse | null;
  settings: Settings;
  resume: StoredResume | null;
  /** The user chose Skip: screen 4 shows the "no resume" note instead of nagging. */
  resumeSkipped: boolean;
  resumeUi: ResumeUi;
  /** Job handed over by the worker (tlda.pendingDecode). `null` once consumed and nothing was found. */
  job: JobInput | null;
  /** A pending decode was received at least once, so "no job on this page" is meaningful. */
  jobChecked: boolean;
  tabId: number | null;
  /** The apply watcher remembers decodes from the last 24 h; set when the current job is one. */
  alreadyDecodedId: string | null;
  banner: { code: string; message: string } | null;
  gate: Gate | null;
  checkout: CheckoutState;
  sharing: SharingState;
  account: AccountState;
  clearHistory: ClearHistoryState;
  decode: DecodeView | null;
  decoding: boolean;
  /** Last error of a status change, shown on results. */
  statusError: string | null;
  recent: DecodeSummary[];
  followUps: FollowUp[];
  tracker: TrackerState;
  tailor: TailorState;
}

export interface AppDeps {
  send: <M extends Message>(msg: M) => Promise<ResponseMap[M["type"]]>;
  /** Opens the decode port. Messages arrive through `onMessage`; `cancel` aborts and closes. */
  startDecode(
    request: DecodeRequest,
    tabId: number | undefined,
    onMessage: (m: DecodePortOut) => void,
  ): { cancel(): void };
  local: Kv;
  session: Kv;
  /** chrome.storage.sync: the behavior toggles. */
  sync: Kv;
  now: () => Date;
  /** Dev-only auth route is only offered when this is true. */
  devAuth: boolean;
  /** Opens a URL in a new browser tab (Stripe Checkout). */
  openTab(url: string): void | Promise<unknown>;
  /** Saves text as a file download (Blob + object URL + <a download>; no `downloads` permission). */
  saveFile(name: string, text: string, type: string): void;
  /** Waits `ms`; injected so tests do not wait three seconds per poll. */
  sleep(ms: number): Promise<void>;
}

/** Buying the Pass: open Checkout, then poll /me until the plan flips (SPEC: 3 s, up to 60 s). */
export interface CheckoutState {
  status: "idle" | "opening" | "waiting" | "paid" | "timeout" | "error";
  error: string | null;
}
export const CHECKOUT_POLL_MS = 3_000;
export const CHECKOUT_POLL_MAX_MS = 60_000;

const initialTracker = (): TrackerState => ({
  stage: "all",
  extras: [],
  q: "",
  counts: null,
  items: [],
  nextCursor: null,
  loading: false,
  loadingMore: false,
  loaded: false,
  error: null,
});

export const initialState = (): AppState => ({
  ready: false,
  screen: "welcome",
  history: [],
  auth: { signedIn: false, signingIn: false, error: null },
  notice: null,
  offline: false,
  pendingDelete: null,
  me: null,
  settings: DEFAULT_SETTINGS,
  resume: null,
  resumeSkipped: false,
  resumeUi: { mode: "drop", parsing: false, dragOver: false, error: null, fromSettings: false },
  job: null,
  jobChecked: false,
  tabId: null,
  alreadyDecodedId: null,
  banner: null,
  gate: null,
  checkout: { status: "idle", error: null },
  sharing: { saving: false, error: null },
  account: { deleting: false, deleteError: null, exporting: false, exportError: null },
  clearHistory: initialClearHistory(),
  decode: null,
  decoding: false,
  statusError: null,
  recent: [],
  followUps: [],
  tracker: initialTracker(),
  tailor: initialTailor(),
});

export const RESUME_ERROR_COPY = "Couldn't read that file. Try a PDF or paste the text.";

export function createAppStore(deps: AppDeps, initial: Partial<AppState> = {}) {
  const store = createStore<AppState>(() => ({ ...initialState(), ...initial }));
  const { getState: get, setState: set } = store;
  const decoded = createDecodedStore(deps.local, () => deps.now().getTime());
  let session: { id: number; cancel(): void } | null = null;
  let sessionSeq = 0;
  let checkoutSeq = 0;
  let deleteTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Every worker call goes through here: a network-level failure marks the panel offline, and any
   * answer at all (even an error from the API) proves the connection is back.
   */
  async function call<M extends Message>(msg: M): Promise<ResponseMap[M["type"]]> {
    try {
      const reply = await deps.send(msg);
      if (get().offline && !LOCAL_ONLY.has(msg.type)) set({ offline: false });
      return reply;
    } catch (e) {
      const code = errorInfo(e).code;
      if (code === "network") {
        if (!get().offline) set({ offline: true });
      } else if (get().offline && code !== "unknown") {
        set({ offline: false });
      }
      throw e;
    }
  }

  /* ───────── helpers ───────── */

  function navigate(screen: Screen) {
    const s = get();
    if (s.screen === screen) return;
    set({ screen, history: [...s.history, s.screen].slice(-8) });
  }

  function back(fallback: Screen = "job") {
    const s = get();
    const history = [...s.history];
    let target = history.pop();
    while (target === s.screen) target = history.pop();
    set({ screen: target ?? fallback, history });
  }

  /** Back to screen 1. `expired` adds the one-line "Your session ended" notice. */
  function signedOut(expired = false) {
    // A decode still streaming is not ours any more: close the port instead of leaving it open.
    session?.cancel();
    session = null;
    cancelDeleteTimer();
    set({
      auth: { signedIn: false, signingIn: false, error: null },
      notice: expired ? SESSION_ENDED_NOTICE : null,
      pendingDelete: null,
      me: null,
      screen: "welcome",
      history: [],
      decoding: false,
      decode: null,
      followUps: [],
      tailor: initialTailor(),
      clearHistory: initialClearHistory(),
      // The next sign-in may be someone else: no search text, filters or rows of the last user.
      tracker: initialTracker(),
      recent: [],
    });
  }

  /**
   * A different user signed in on this profile: their predecessor's local data is gone, in storage
   * and in memory, before any of it can be shown. The same user keeps everything.
   */
  async function claimData(userId: string) {
    if (!(await claimLocalData(deps.local, userId))) return;
    set({
      resume: null,
      resumeSkipped: false,
      resumeUi: initialState().resumeUi,
      recent: [],
      followUps: [],
      alreadyDecodedId: null,
      decode: null,
      tracker: initialTracker(),
      tailor: initialTailor(),
    });
  }

  /** Applies the DESIGN.md error map to a failure outside a decode (loads, status changes). */
  function handleError(e: unknown, opts: { banner?: boolean } = {}): ErrorInfo {
    const info = errorInfo(e);
    if (info.code === "network" && !get().offline) set({ offline: true });
    const ui = errorUi(info.code);
    switch (ui.kind) {
      case "signed_out":
        signedOut(true);
        break;
      case "pass":
        resetCheckout();
        set({
          gate: { code: info.code, headline: ui.headline, resetsAt: info.resetsAt },
          screen: "pass",
        });
        break;
      case "paused":
        set({
          gate: { code: info.code, headline: "paused", resetsAt: info.resetsAt },
          screen: "paused",
        });
        break;
      case "banner":
        if (opts.banner !== false) set({ banner: { code: info.code, message: ui.message } });
        break;
      case "ignore":
        break;
    }
    return info;
  }

  /** A decode failed (before or during the stream). Screen 4 + banner, or screen 8 / 11. */
  function failDecode(info: ErrorInfo) {
    let ui = errorUi(info.code);
    if (ui.kind === "ignore") {
      // A double click while this panel's own decode is streaming (meta already arrived):
      // leave it alone. Otherwise the first decode is not ours (panel reopened, another tab),
      // so there is nothing to wait for: back to screen 4 with a banner.
      if (get().decode?.id) return;
      ui = { kind: "banner", message: DUPLICATE_BANNER };
    }
    session?.cancel();
    session = null;
    set({ decoding: false, decode: null });
    if (info.code === "network") {
      // Offline: screen 4 says so next to the disabled Decode button; no second message.
      set({ offline: true, screen: "job", history: [] });
    } else if (ui.kind === "banner") {
      set({ banner: { code: info.code, message: ui.message }, screen: "job" });
    } else {
      handleError(info);
    }
  }

  async function refreshBadge() {
    await call({ type: "badge:refresh" }).catch(() => undefined);
  }

  async function loadMe() {
    try {
      set({ me: await call({ type: "me:get" }) });
    } catch (e) {
      handleError(e, { banner: false });
    }
  }

  /** A fresh attempt starts from idle; a purchase still in flight is left alone. */
  function resetCheckout() {
    const { status } = get().checkout;
    if (status === "opening" || status === "waiting") return;
    set({ checkout: { status: "idle", error: null } });
  }

  /**
   * Give-to-get (SPEC 5.3): marking a job applied while sharing is on makes the user a
   * contributor, which unlocks company stats on the free plan. Pick that up without a reload.
   */
  async function afterStatusChange(status: ApplicationStatus) {
    if (status === "saved") return;
    const user = get().me?.user;
    if (!user || user.plan === "pass" || user.contributor) return;
    await loadMe();
    const s = get();
    const view = s.decode;
    if (!s.me?.user.contributor || !view?.id || view.example || !view.company_stats?.locked) return;
    try {
      const result = await call({ type: "decodes:get", id: view.id });
      const cur = get().decode;
      if (cur?.id === view.id) set({ decode: { ...cur, company_stats: result.companyStats } });
    } catch {
      /* the next open of this decode shows the unlocked numbers */
    }
  }

  async function lookupDecoded(job: JobInput | null) {
    const rec = job ? await decoded.find(job.url) : null;
    set({ alreadyDecodedId: rec?.decodeId ?? null });
  }

  /* ───────── actions ───────── */

  /** Shared tail of every sign-in route: spinner, error line, then onboarding or the job screen. */
  async function completeSignIn(run: () => Promise<unknown>) {
    set({ auth: { ...get().auth, signingIn: true, error: null } });
    try {
      await run();
    } catch (e) {
      const info = errorInfo(e);
      set({ auth: { signedIn: false, signingIn: false, error: info.message } });
      return;
    }
    // Who signed in decides which local data may be shown, so ask before showing any of it.
    try {
      const me = await call({ type: "me:get" });
      await claimData(me.user.id);
      set({ me });
    } catch (e) {
      await call({ type: "auth:signout" }).catch(() => undefined);
      set({ auth: { signedIn: false, signingIn: false, error: errorInfo(e).message } });
      return;
    }
    set({ auth: { signedIn: true, signingIn: false, error: null }, notice: null });
    // Onboarding: add a resume unless one exists or was skipped before.
    const { resume, resumeSkipped } = get();
    set({ screen: resume || resumeSkipped ? "job" : "resume", history: [] });
    // This user's unconfirmed deletes go out now, not on the next open.
    await Promise.all([actions.loadFollowUps(), actions.consumePending(), finishLeftoverDelete()]);
  }

  const actions = {
    store,

    /** Start-up: auth state, local data, any decode the worker left for us. */
    async init() {
      const [settings, resume, skipped] = await Promise.all([
        readSettings(deps.sync, deps.local),
        getResume(deps.local),
        deps.local.get<boolean>(RESUME_SKIPPED_KEY),
      ]);
      set({ settings, resume, resumeSkipped: skipped === true });
      let signedIn = false;
      try {
        signedIn = (await call({ type: "auth:status" })).signedIn;
      } catch {
        /* worker asleep or unreachable: treat as signed out */
      }
      set({ auth: { signedIn, signingIn: false, error: null }, ready: true });
      if (!signedIn) return set({ screen: "welcome" });
      set({ screen: "job" });
      await Promise.all([loadMe(), actions.loadFollowUps(), actions.consumePending()]);
      const owner = get().me?.user.id;
      // Adopts data written before owners were recorded; claims for this user otherwise.
      if (owner) await claimData(owner).catch(() => undefined);
      void refreshBadge();
      void finishLeftoverDelete();
    },

    /** Connectivity events (online / offline): the panel offers Decode again as soon as it is back. */
    setOffline(offline: boolean) {
      if (get().offline !== offline) set({ offline });
    },

    go: navigate,
    back,

    /* ── screen 1 ── */
    async signIn(email: string, pass: boolean) {
      if (!deps.devAuth) return;
      await completeSignIn(() => call({ type: "auth:dev", email, pass }));
    },

    /** Screen 1 "Continue with Google": the worker runs launchWebAuthFlow and /auth/exchange. */
    async signInWithGoogle() {
      await completeSignIn(() => call({ type: "auth:google" }));
    },

    async showExample() {
      set({ auth: { ...get().auth, error: null } });
      try {
        const result = await call({ type: "demo:get" });
        set({ decode: { ...viewFromResult(result, { example: true }) }, decoding: false });
        navigate("results");
      } catch {
        set({ auth: { ...get().auth, error: "The example decode isn't available yet." } });
      }
    },

    /**
     * Delete account and all data: server rows first; only on success are the local tokens,
     * caches and the resume (it is "all data", and it lives in this browser) removed.
     */
    async deleteAccount() {
      if (get().account.deleting) return;
      set({ account: { ...get().account, deleting: true, deleteError: null } });
      try {
        await call({ type: "account:delete" });
      } catch (e) {
        if (errorUi(errorInfo(e).code).kind === "signed_out") {
          handleError(e, { banner: false });
          set({ account: { ...get().account, deleting: false } });
          return;
        }
        set({
          account: {
            ...get().account,
            deleting: false,
            deleteError: "Couldn't delete your account. Nothing was removed. Try again.",
          },
        });
        return;
      }
      await Promise.all([
        clearResume(deps.local),
        deps.local.remove(RESUME_SKIPPED_KEY),
        deps.local.remove(SNOOZE_KEY),
        deps.local.remove(DATA_OWNER_KEY),
        ...(get().me ? [forgetPendingDeletes(deps.local, get().me!.user.id)] : []),
        deps.session.remove(PENDING_DECODE_KEY),
      ]).catch(() => undefined);
      signedOut();
      set({
        account: { deleting: false, deleteError: null, exporting: false, exportError: null },
        resume: null,
        resumeSkipped: false,
        recent: [],
        job: null,
        alreadyDecodedId: null,
        tracker: initialTracker(),
      });
    },

    /** "Clear history": counts the decodes for the confirm line, then waits for the user. */
    async askClearHistory() {
      if (get().clearHistory.clearing) return;
      set({ clearHistory: { ...initialClearHistory(), step: "confirm" } });
      let count = 0;
      let cursor: string | undefined;
      try {
        for (let i = 0; i < 20; i++) {
          const page = await call({
            type: "decodes:list",
            query: cursor ? { cursor } : {},
          });
          count += page.items.length;
          if (!page.nextCursor) break;
          cursor = page.nextCursor;
          if (i === 19) count = -1; // more than we are willing to page through
        }
      } catch {
        count = -1; // the confirm still works; it just cannot name a number
      }
      const cur = get().clearHistory;
      if (cur.step === "confirm")
        set({ clearHistory: { ...cur, count: count < 0 ? null : count } });
    },

    cancelClearHistory() {
      if (get().clearHistory.clearing) return;
      set({ clearHistory: initialClearHistory() });
    },

    /** DELETE /decodes through the worker (it clears the local cache and badge), then the panel's copies. */
    async clearAllHistory() {
      const cur = get().clearHistory;
      if (cur.clearing) return;
      set({ clearHistory: { ...cur, clearing: true, error: null } });
      try {
        await call({ type: "decodes:clear" });
      } catch (e) {
        if (errorUi(errorInfo(e).code).kind === "signed_out") {
          handleError(e, { banner: false });
          return;
        }
        set({
          clearHistory: {
            ...get().clearHistory,
            clearing: false,
            error: "Couldn't clear your history. Nothing was removed. Try again.",
          },
        });
        return;
      }
      cancelDeleteTimer();
      const userId = get().me?.user.id;
      if (userId) await forgetPendingDeletes(deps.local, userId).catch(() => undefined);
      set({
        clearHistory: { ...initialClearHistory(), done: true },
        recent: [],
        followUps: [],
        tracker: initialTracker(),
        pendingDelete: null,
        alreadyDecodedId: null,
        ...(get().decoding ? {} : { decode: null }),
        me: get().me ? { ...get().me!, followUpsDue: 0 } : get().me,
      });
    },

    /** Pass-only CSV export of the tracker, saved from the panel. */
    async exportCsv() {
      if (get().account.exporting) return;
      set({ account: { ...get().account, exporting: true, exportError: null } });
      try {
        const { csv } = await call({ type: "decodes:export" });
        deps.saveFile("tlda-applications.csv", csv, "text/csv;charset=utf-8");
        set({ account: { ...get().account, exporting: false } });
      } catch (e) {
        set({ account: { ...get().account, exporting: false } });
        if (errorInfo(e).code === "plan_required") {
          actions.getPass("export");
          return;
        }
        handleError(e, { banner: false });
        set({ account: { ...get().account, exportError: "Couldn't export. Try again." } });
      }
    },

    async signOut() {
      await actions.flushDelete();
      await call({ type: "auth:signout" }).catch(() => undefined);
      signedOut();
    },

    /* ── screens 2 and 3 ── */
    setResumeMode(mode: ResumeUi["mode"]) {
      set({ resumeUi: { ...get().resumeUi, mode, error: null } });
    },
    setDragOver(dragOver: boolean) {
      set({ resumeUi: { ...get().resumeUi, dragOver } });
    },
    openResume(fromSettings = false) {
      set({
        resumeUi: { mode: "drop", parsing: false, dragOver: false, error: null, fromSettings },
      });
      navigate("resume");
    },

    async importResume(source: { file: File } | { text: string }) {
      const ui = get().resumeUi;
      set({ resumeUi: { ...ui, parsing: true, dragOver: false, error: null } });
      let parsed: ParsedResume;
      let fileName: string | null = null;
      try {
        if ("file" in source) {
          fileName = source.file.name;
          parsed = await parseResumeFile(source.file);
        } else {
          parsed = await parsePastedText(source.text);
        }
      } catch (e) {
        const message =
          e instanceof ResumeError && e.code === "too_large"
            ? "That file is over 2 MB. Try a smaller one or paste the text."
            : RESUME_ERROR_COPY;
        set({ resumeUi: { ...get().resumeUi, parsing: false, error: message } });
        return false;
      }
      const resume = await saveResume(deps.local, parsed, { fileName, now: deps.now });
      await deps.local.remove(RESUME_SKIPPED_KEY);
      set({
        resume,
        resumeSkipped: false,
        resumeUi: { ...get().resumeUi, parsing: false, error: null },
      });
      navigate("confirm");
      return true;
    },

    skipResume() {
      void deps.local.set(RESUME_SKIPPED_KEY, true);
      set({ resumeSkipped: true, screen: "job", history: [] });
    },

    /** Edits on screen 3 are local: title, years and skills are display-and-tailoring hints. */
    async editResume(patch: Partial<Pick<StoredResume, "title" | "yearsExperience" | "skills">>) {
      const resume = get().resume;
      if (!resume) return;
      const next = { ...resume, ...patch };
      set({ resume: next });
      await deps.local.set(RESUME_KEY, next);
    },

    confirmResume() {
      set({ screen: "job", history: [] });
    },

    async removeResume() {
      await clearResume(deps.local);
      set({ resume: null });
    },

    /* ── screen 4 ── */
    /** Reads tlda.pendingDecode once (read, then delete), as written by the worker. */
    async consumePending() {
      const pending = await deps.session.get<PendingDecode>(PENDING_DECODE_KEY);
      if (!pending) return;
      await deps.session.remove(PENDING_DECODE_KEY);
      await lookupDecoded(pending.job);
      const s = get();
      set({
        job: pending.job,
        jobChecked: true,
        tabId: pending.tabId,
        banner: null,
      });
      // Don't yank the user out of onboarding or a running decode.
      if (
        !s.auth.signedIn ||
        s.decoding ||
        s.screen === "welcome" ||
        s.screen === "resume" ||
        s.screen === "confirm"
      )
        return;
      set({ screen: "job", history: [] });
      if (pending.job && get().settings.autoDecode && !get().alreadyDecodedId) {
        await actions.startDecode();
      }
    },

    /**
     * Passive detection: the active tab's content script reported its job (or null) without a
     * pill click. Same guards as consumePending, and it only touches the screen when the user is
     * already on screen 4, so a result being read is never replaced.
     */
    async setDetectedJob(job: JobInput | null, tabId: number) {
      const prev = get();
      const keyOf = (j: JobInput | null) => (j ? `${jobKey(j.url)}|${j.title}|${j.company}` : "");
      const changed = !prev.jobChecked || keyOf(prev.job) !== keyOf(job);
      if (!changed && prev.tabId === tabId) return;
      await lookupDecoded(job);
      set({ job, jobChecked: true, tabId, ...(changed ? { banner: null } : {}) });
      const s = get();
      if (!s.auth.signedIn || s.decoding || s.screen !== "job") return;
      if (changed && job && s.settings.autoDecode && !s.alreadyDecodedId) {
        await actions.startDecode();
      }
    },

    dismissBanner() {
      set({ banner: null });
    },

    async loadRecent() {
      try {
        const page = await call({ type: "decodes:list", query: {} });
        set({ recent: page.items.slice(0, 5) });
      } catch (e) {
        handleError(e, { banner: false });
      }
    },

    /* ── screen 5 ── */
    async startDecode(opts: { redecode?: boolean } = {}) {
      const s = get();
      if (!s.job || s.decoding) return;
      if (s.alreadyDecodedId && !opts.redecode) return actions.openDecode(s.alreadyDecodedId);
      if (s.offline) return; // the Decode button is disabled with the offline line; auto-decode waits too
      const resume = s.resume;
      const request: DecodeRequest = {
        job: s.job,
        ...(resume ? { resume: { text: resume.text, hash: resume.hash } } : {}),
      };
      const id = ++sessionSeq;
      set({
        banner: null,
        decoding: true,
        decode: emptyView(s.job, resume !== null),
        screen: "decoding",
        statusError: null,
      });
      const handle = deps.startDecode(request, s.tabId ?? undefined, (m) => {
        if (session?.id !== id) return; // cancelled or superseded
        actions.onDecodeMessage(m);
      });
      session = { id, cancel: handle.cancel };
    },

    /** One message from the decode port. Public so tests can drive the SSE → screen mapping. */
    onDecodeMessage(m: DecodePortOut) {
      const s = get();
      if (!s.decoding || !s.decode) return;
      if (m.type === "error") return failDecode(m.error);
      if (m.type === "end") {
        // Stream closed without `done`: show what arrived if there is an analysis, else fail.
        if (s.decode.done || s.decode.requirements) return finishDecode();
        return failDecode({ code: "unknown", message: "The decode ended early." });
      }
      const ev = m.event;
      if (ev.event === "error") return failDecode(ev.data);
      const decode = applyDecodeEvent(s.decode, ev);
      set({ decode });
      if (ev.event === "meta" && ev.data.cached.analysis) {
        // Cache hit: nothing to wait for, show results straight away.
        set({ screen: "results", history: [] });
      }
      if (ev.event === "done") {
        const me = get().me;
        set({ me: me ? { ...me, usage: ev.data.usage } : me });
        finishDecode();
      }
    },

    cancelDecode() {
      session?.cancel();
      session = null;
      set({ decoding: false, decode: null, screen: "job", history: [] });
    },

    /* ── screen 6 ── */
    async openDecode(id: string) {
      try {
        const result = await call({ type: "decodes:get", id });
        const view = viewFromResult(result, { hasResume: result.match !== null });
        const fromList = get().tracker.items.find((i) => i.id === id);
        set({
          decode: { ...view, statusUpdatedAt: fromList?.statusUpdatedAt ?? view.statusUpdatedAt },
          statusError: null,
        });
        navigate("results");
      } catch (e) {
        handleError(e);
      }
    },

    async setStatus(status: ApplicationStatus, via: "manual" | "copy_toast" = "manual") {
      const view = get().decode;
      if (!view?.id || view.example) return;
      set({ statusError: null });
      const undo = showStatus(view.id, status); // optimistic: the new status shows at once
      try {
        const summary = await call({
          type: "status:set",
          decodeId: view.id,
          req: { status, via },
        });
        applySummary(summary);
        await actions.loadFollowUps();
        await afterStatusChange(status);
      } catch (e) {
        undo();
        const info = handleError(e, { banner: false });
        set({ statusError: info.message });
      }
    },

    /* ── screen 7 ── */
    /**
     * "Tailor my resume" (Pass). Free users go to the Pass screen; no resume goes to the resume
     * step. A different decode than last time starts clean; the same one keeps its tabs.
     */
    async openTailor() {
      const s = get();
      const view = s.decode;
      if (!view?.id || view.example) return;
      if (s.me?.user.plan !== "pass") return actions.getPass("upsell");
      if (!s.resume) return actions.openResume(true);
      const cur = s.tailor;
      set({
        tailor:
          cur.decodeId === view.id
            ? { ...cur, toast: false }
            : { ...initialTailor(), decodeId: view.id },
      });
      navigate("tailor");
      await actions.loadTailor();
    },

    setTailorKind(kind: TailorKind) {
      set({ tailor: { ...get().tailor, kind } });
      void actions.loadTailor();
    },

    setTailorTone(tone: TailorTone) {
      set({ tailor: { ...get().tailor, tone } });
      void actions.loadTailor();
    },

    /**
     * Loads the saved result for the open kind + tone (no charge), or generates one. With
     * `regenerate` it always generates; `index` replaces only that bullet.
     */
    async loadTailor(opts: { regenerate?: boolean; index?: number } = {}) {
      const s = get();
      const { decodeId, kind, tone } = s.tailor;
      const resume = s.resume;
      if (!decodeId || !resume) return;
      const key = tailorKey(kind, tone);
      const entry = s.tailor.entries[key] ?? emptyEntry();
      if (resume.text.length > LIMITS.resumeMaxChars) {
        // The API would answer 413; the request schema would not even let us send it.
        return set({
          tailor: {
            ...s.tailor,
            entries: { ...s.tailor.entries, [key]: { ...entry, error: { kind: "resume_long" } } },
          },
        });
      }
      if (entry.loading || entry.regenerating !== null) return;
      if (entry.result && !opts.regenerate) return;
      const regenerate = opts.regenerate === true && entry.result !== null;
      const patch = (e: Partial<TailorEntry>) => {
        const t = get().tailor;
        if (t.decodeId !== decodeId) return null;
        const next = { ...(t.entries[key] ?? emptyEntry()), ...e };
        set({ tailor: { ...t, entries: { ...t.entries, [key]: next } } });
        return next;
      };
      patch(
        regenerate
          ? { regenerating: opts.index ?? "all", error: null }
          : { loading: true, error: null },
      );
      try {
        const fresh = await call({
          type: "tailor:run",
          decodeId,
          req: {
            kind,
            tone,
            // Recomputed from the stored text (as the server does), so a stale stored hash can't cause a 400.
            resume: { text: resume.text, hash: await resumeHash(resume.text) },
            regenerate,
          },
        });
        const old = get().tailor.entries[key]?.result ?? null;
        let result = fresh;
        let error: TailorEntry["error"] = null;
        if (
          regenerate &&
          opts.index !== undefined &&
          old?.kind === "bullets" &&
          fresh.kind === "bullets"
        ) {
          const merged = replaceBullet(old, fresh, opts.index);
          if (merged) result = merged;
          else {
            result = old;
            error = {
              kind: "failed",
              message: "Couldn't rewrite that one again. Your bullets are unchanged.",
            };
          }
        }
        patch({ result, loading: false, regenerating: null, error });
        if (kind === "cover_letter" && regenerate) {
          const t = get().tailor;
          const { [key]: _dropped, ...drafts } = t.drafts;
          set({ tailor: { ...t, drafts } });
        }
        void loadMe(); // the day's tailor count moved
      } catch (e) {
        const info = errorInfo(e);
        const shown = tailorError(info);
        if (shown === null) handleError(e, { banner: false });
        patch({ loading: false, regenerating: null, error: shown });
      }
    },

    /** The cover letter textarea is editable; Copy sends the edited text. */
    setLetterDraft(text: string) {
      const t = get().tailor;
      set({ tailor: { ...t, drafts: { ...t.drafts, [tailorKey(t.kind, t.tone)]: text } } });
    },

    /**
     * Something tailored was copied: ask "Applied?" (the panel's copy_toast path) unless the user
     * turned the question off or the job is already past "saved".
     */
    tailorCopied() {
      const s = get();
      if (!s.settings.askApplied || !s.decode || s.decode.example || s.decode.status !== "saved")
        return;
      set({ tailor: { ...s.tailor, toast: true } });
    },

    dismissTailorToast() {
      const t = get().tailor;
      if (t.toast) set({ tailor: { ...t, toast: false } });
    },

    /** "Yes, I applied" on the toast. The toast shows its own "Saved" state, then dismisses itself. */
    confirmTailorApplied() {
      return actions.setStatus("applied", "copy_toast");
    },

    /* ── screen 9 ── */
    async openTracker() {
      navigate("tracker");
      await Promise.all([actions.loadTracker(), actions.loadCounts(), actions.loadFollowUps()]);
    },

    async loadTracker(patch: { stage?: Stage; extras?: ExtraFilter[]; q?: string } = {}) {
      const t = { ...get().tracker, ...patch };
      set({
        tracker: {
          ...t,
          loading: true,
          loadingMore: false,
          error: null,
          items: [],
          nextCursor: null,
        },
      });
      try {
        const page = await fetchPage(t, undefined);
        if (!isCurrent(t)) return;
        set({ tracker: { ...get().tracker, ...page, loading: false, loaded: true } });
      } catch (e) {
        if (!isCurrent(t)) return;
        const info = handleError(e, { banner: false });
        set({ tracker: { ...get().tracker, loading: false, loaded: true, error: info.message } });
      }
    },

    /**
     * The pipeline numbers: one unfiltered pass over the tracker (status only, so no extra fields
     * are kept). Capped at 10 pages; a failure leaves the numbers as they were.
     */
    async loadCounts() {
      try {
        const all: DecodeSummary[] = [];
        let cursor: string | undefined;
        for (let n = 0; n < 10; n++) {
          const page: DecodeListPage = await call({
            type: "decodes:list",
            query: cursor ? { cursor } : {},
          });
          all.push(...page.items);
          if (!page.nextCursor) break;
          cursor = page.nextCursor;
        }
        const waiting = get().pendingDelete?.item.id;
        set({
          tracker: { ...get().tracker, counts: countStages(all.filter((i) => i.id !== waiting)) },
        });
      } catch {
        /* the list itself reports errors; the numbers just stay */
      }
    },

    /** "Open job post" in a row menu: the decode knows its own URL; the tab opens on the user's tap. */
    async openJobPost(id: string) {
      try {
        const { jobUrl } = await call({ type: "decodes:get", id });
        if (/^https?:\/\//i.test(jobUrl)) await deps.openTab(jobUrl);
      } catch (e) {
        const info = handleError(e, { banner: false });
        set({ tracker: { ...get().tracker, error: info.message } });
      }
    },

    async loadMore() {
      const t = get().tracker;
      if (!t.nextCursor || t.loading || t.loadingMore) return;
      set({ tracker: { ...t, loadingMore: true } });
      try {
        const page = await fetchPage(t, t.nextCursor);
        if (!isCurrent(t)) return;
        const cur = get().tracker;
        set({
          tracker: {
            ...cur,
            items: [...cur.items, ...page.items],
            nextCursor: page.nextCursor,
            loadingMore: false,
          },
        });
      } catch (e) {
        const info = handleError(e, { banner: false });
        set({ tracker: { ...get().tracker, loadingMore: false, error: info.message } });
      }
    },

    /** Status chip on a tracker row. */
    async setItemStatus(id: string, status: ApplicationStatus) {
      const undo = showStatus(id, status);
      try {
        const summary = await call({
          type: "status:set",
          decodeId: id,
          req: { status, via: "manual" },
        });
        applySummary(summary);
        await actions.loadFollowUps();
        await afterStatusChange(status);
      } catch (e) {
        undo();
        const info = handleError(e, { banner: false });
        set({ tracker: { ...get().tracker, error: info.message } });
      }
    },

    /**
     * History delete with undo. The row leaves the list at once and a 5 s toast offers Undo; the
     * DELETE is sent only when the toast expires, when another delete replaces it, or when the
     * panel closes (`flushDelete`). Undo cancels the request entirely.
     */
    async deleteItem(id: string) {
      const before = get().tracker;
      const index = before.items.findIndex((i) => i.id === id);
      if (index === -1) return;
      const item = before.items[index]!;
      const userId = get().me?.user.id ?? "";
      void actions.flushDelete(); // a second delete replaces the first: that one goes out now
      const cur = get().tracker;
      set({
        tracker: {
          ...cur,
          items: cur.items.filter((i) => i.id !== id),
          counts: cur.counts && shiftCounts(cur.counts, item.status, null),
          error: null,
        },
        pendingDelete: { userId, item, index },
      });
      void trackPendingDelete(deps.local, userId, id, true);
      cancelDeleteTimer();
      deleteTimer = setTimeout(() => {
        deleteTimer = null;
        void actions.commitDelete();
      }, UNDO_MS);
    },

    /** Undo: the row comes back where it was and nothing is sent. */
    undoDelete() {
      const pending = get().pendingDelete;
      if (!pending) return;
      cancelDeleteTimer();
      const cur = get().tracker;
      const items = [...cur.items];
      if (!items.some((i) => i.id === pending.item.id)) {
        items.splice(Math.min(pending.index, items.length), 0, pending.item);
      }
      set({
        tracker: {
          ...cur,
          items,
          counts: cur.counts && shiftCounts(cur.counts, null, pending.item.status),
        },
        pendingDelete: null,
      });
      void trackPendingDelete(deps.local, pending.userId, pending.item.id, false);
    },

    /** The undo window ran out: send the DELETE. A failure puts the row back with the error above the list. */
    async commitDelete() {
      const pending = get().pendingDelete;
      if (!pending) return;
      cancelDeleteTimer();
      set({ pendingDelete: null });
      const id = pending.item.id;
      try {
        await call({ type: "decodes:delete", id, userId: pending.userId });
        await trackPendingDelete(deps.local, pending.userId, id, false);
        await actions.loadFollowUps();
      } catch (e) {
        const info = handleError(e, { banner: false });
        const cur = get().tracker;
        if (cur.items.some((i) => i.id === id))
          return set({ tracker: { ...cur, error: info.message } });
        const items = [...cur.items];
        items.splice(Math.min(pending.index, items.length), 0, pending.item);
        set({
          tracker: {
            ...cur,
            items,
            counts: cur.counts && shiftCounts(cur.counts, null, pending.item.status),
            error: info.message,
          },
        });
      }
    },

    /**
     * Send a waiting DELETE now (another delete, sign out, the panel closing). Fire and forget: the
     * message goes to the service worker, which performs the request and outlives the panel. If it
     * is lost, the stored id makes the next panel open finish it.
     */
    flushDelete() {
      const pending = get().pendingDelete;
      if (!pending) return Promise.resolve();
      cancelDeleteTimer();
      set({ pendingDelete: null });
      const id = pending.item.id;
      return call({ type: "decodes:delete", id, userId: pending.userId }).then(
        () => {
          void trackPendingDelete(deps.local, pending.userId, id, false);
          void actions.loadFollowUps();
        },
        () => undefined,
      );
    },

    /* ── screen 13 ── */
    async loadFollowUps() {
      try {
        const due = await call({ type: "followups:get" });
        set({ followUps: await withoutSnoozed(deps.local, due, deps.now()) });
      } catch (e) {
        handleError(e, { banner: false });
      }
    },

    async answerFollowUp(followUp: FollowUp, answer: FollowUpAnswer) {
      try {
        const summary = await call({
          type: "status:set",
          decodeId: followUp.decodeId,
          req: answerToRequest(answer),
        });
        applySummary(summary);
        void afterStatusChange(summary.status);
      } catch (e) {
        handleError(e, { banner: false });
        await actions.loadFollowUps(); // the card was optimistic; bring it back if it is still due
      }
    },

    /** After the 2 s "Thanks" the card goes away; the next /followups load confirms it. */
    followUpThanksDone(decodeId: string) {
      set({ followUps: get().followUps.filter((f) => f.decodeId !== decodeId) });
    },

    async snoozeFollowUp(followUp: FollowUp) {
      await snoozeFollowUp(deps.local, followUp.decodeId, deps.now());
      set({ followUps: get().followUps.filter((f) => f.decodeId !== followUp.decodeId) });
    },

    /* ── settings, pass ── */
    async setSetting(patch: Partial<Settings>) {
      set({ settings: await writeSettings(deps.sync, patch, deps.local) });
    },
    /** Any "Get the Pass" link: usage meter, upsell card, export lock, locked stats card. */
    getPass(from?: PassEntry) {
      resetCheckout();
      set({ gate: { code: "get_pass", headline: "generic", ...(from ? { from } : {}) } });
      navigate("pass");
    },
    /** "Get the Pass": checkout URL → new tab → poll /me every 3 s for up to 60 s. */
    async startCheckout() {
      if (get().checkout.status === "opening") return;
      const run = ++checkoutSeq;
      // A Pass holder buying again: "paid" means the expiry moved, not just plan === "pass".
      const before = get().me?.user.passExpiresAt ?? null;
      set({ checkout: { status: "opening", error: null } });
      try {
        const { url } = await call({ type: "billing:checkout" });
        await deps.openTab(url);
      } catch (e) {
        handleError(e, { banner: false }); // signed-out sends the user to sign in
        set({
          checkout: { status: "error", error: "Couldn't open checkout. Try again in a moment." },
        });
        return;
      }
      set({ checkout: { status: "waiting", error: null } });
      for (let waited = 0; waited < CHECKOUT_POLL_MAX_MS; waited += CHECKOUT_POLL_MS) {
        await deps.sleep(CHECKOUT_POLL_MS);
        if (run !== checkoutSeq) return; // a newer attempt took over
        try {
          const me = await call({ type: "me:get" });
          if (me.user.plan === "pass" && me.user.passExpiresAt !== before) {
            set({ me, checkout: { status: "paid", error: null } });
            return;
          }
        } catch {
          /* transient: keep polling until the window closes */
        }
      }
      if (run === checkoutSeq) set({ checkout: { status: "timeout", error: null } });
    },
    openSettings() {
      resetCheckout();
      set({
        sharing: { saving: false, error: null },
        account: { ...get().account, deleteError: null },
      });
      navigate("settings");
    },

    /** Sharing toggle: optimistic, PATCH /me, back to the old value if it fails. */
    async setShareOutcomes(shareOutcomes: boolean) {
      const me = get().me;
      if (!me || get().sharing.saving) return;
      set({
        me: { ...me, user: { ...me.user, shareOutcomes } },
        sharing: { saving: true, error: null },
      });
      try {
        const next = await call({ type: "me:update", shareOutcomes });
        set({ me: next, sharing: { saving: false, error: null } });
      } catch (e) {
        handleError(e, { banner: false }); // an expired session goes back to sign-in
        const cur = get().me;
        set({
          me: cur ? { ...cur, user: { ...cur.user, shareOutcomes: me.user.shareOutcomes } } : cur,
          sharing: { saving: false, error: "Couldn't save that. Try again." },
        });
      }
    },

    /** "Change shortcut": chrome:// pages can't be linked from a page, only opened by the extension. */
    openShortcuts() {
      return deps.openTab("chrome://extensions/shortcuts");
    },
  };

  /* ───────── internals that need `actions` ───────── */

  function cancelDeleteTimer() {
    if (deleteTimer !== null) clearTimeout(deleteTimer);
    deleteTimer = null;
  }

  /** The panel closed inside an undo window and the flush never landed: finish this user’s deletes now. */
  async function finishLeftoverDelete() {
    const userId = get().me?.user.id;
    if (!userId) return;
    for (const id of await pendingDeletesFor(deps.local, userId)) {
      if (get().pendingDelete?.item.id === id) continue;
      try {
        await call({ type: "decodes:delete", id, userId });
        await trackPendingDelete(deps.local, userId, id, false);
      } catch {
        /* still offline: the id stays and the next open tries again */
      }
    }
  }

  function finishDecode() {
    session = null;
    const s = get();
    set({ decoding: false, screen: s.screen === "decoding" ? "results" : s.screen });
    if (s.decode?.id) set({ alreadyDecodedId: s.decode.id });
    void refreshBadge();
  }

  /**
   * Optimistic status: shows `status` on the open result and in the tracker list right away and
   * returns an undo. The undo puts the old values back only if nothing newer replaced them
   * meanwhile (a second tap, or the server's answer).
   */
  function showStatus(id: string, status: ApplicationStatus): () => void {
    const at = deps.now().toISOString();
    const s = get();
    const prevDecode = s.decode?.id === id ? s.decode : null;
    const prevItem = s.tracker.items.find((i) => i.id === id) ?? null;
    const before = prevItem?.status ?? null;
    set({
      decode: prevDecode ? { ...prevDecode, status, statusUpdatedAt: at } : s.decode,
      tracker: {
        ...s.tracker,
        items: s.tracker.items.map((i) =>
          i.id === id ? { ...i, status, statusUpdatedAt: at } : i,
        ),
        counts:
          s.tracker.counts && before
            ? shiftCounts(s.tracker.counts, before, status)
            : s.tracker.counts,
      },
    });
    return () => {
      const cur = get();
      const decode =
        prevDecode && cur.decode?.id === id && cur.decode.statusUpdatedAt === at
          ? {
              ...cur.decode,
              status: prevDecode.status,
              statusUpdatedAt: prevDecode.statusUpdatedAt,
            }
          : cur.decode;
      const items = cur.tracker.items.map((i) =>
        prevItem && i.id === id && i.statusUpdatedAt === at
          ? { ...i, status: prevItem.status, statusUpdatedAt: prevItem.statusUpdatedAt }
          : i,
      );
      const reverted = items.some((i, n) => i !== cur.tracker.items[n]);
      const counts =
        reverted && cur.tracker.counts && before
          ? shiftCounts(cur.tracker.counts, status, before)
          : cur.tracker.counts;
      set({ decode, tracker: { ...cur.tracker, items, counts } });
    };
  }

  /** Merges a server summary into results and the tracker list. */
  function applySummary(summary: DecodeSummary) {
    const s = get();
    const decode =
      s.decode?.id === summary.id
        ? { ...s.decode, status: summary.status, statusUpdatedAt: summary.statusUpdatedAt }
        : s.decode;
    const items = s.tracker.items.map((i) => (i.id === summary.id ? summary : i));
    // Follow-up cards are left alone: an answered card shows "Thanks" for 2 s and then removes itself.
    set({ decode, tracker: { ...s.tracker, items } });
  }

  type Query = Pick<TrackerState, "stage" | "extras" | "q">;
  async function fetchPage(f: Query, cursor: string | undefined) {
    const page: DecodeListPage = await call({
      type: "decodes:list",
      query: {
        ...filterQuery(f.stage, f.extras),
        ...(f.q.trim() ? { q: f.q } : {}),
        ...(cursor ? { cursor } : {}),
      },
    });
    const now = deps.now();
    return {
      // A row waiting out its undo window is still on the server: keep it out of the list.
      items: page.items.filter(
        (i) => matchesFilters(f.extras, i, now) && i.id !== get().pendingDelete?.item.id,
      ),
      nextCursor: page.nextCursor,
    };
  }

  /** A newer filter or search may have replaced the request this response belongs to. */
  const isCurrent = (f: Query) => {
    const cur = get().tracker;
    return cur.stage === f.stage && cur.q === f.q && cur.extras.join() === f.extras.join();
  };

  // Leaving the tracker ends the undo window (the toast would otherwise sit over another screen’s footer).
  store.subscribe((s, prev) => {
    if (prev.screen === "tracker" && s.screen !== "tracker" && s.pendingDelete) {
      void actions.flushDelete();
    }
  });

  return actions;
}

export type AppStore = ReturnType<typeof createAppStore>;
export type AppStoreApi = StoreApi<AppState>;
