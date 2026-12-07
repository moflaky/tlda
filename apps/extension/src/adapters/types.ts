import type { JobInput, JobSource } from "@tlda/shared";

export interface ExtractContext {
  /** Page URL. Defaults to doc.URL. */
  url?: string;
  /** Injected clock used to resolve "N days ago" labels. Adapters never call Date.now. */
  now: Date;
}

export interface Adapter {
  name: JobSource;
  matches(url: string): boolean;
  /** Reads only the given document. Returns null when no job is found on it. */
  extract(doc: Document, ctx: ExtractContext): JobInput | null;
  /** Elements that start an application (Apply / Easy Apply), for the apply watcher. */
  applyButtons(doc: Document): HTMLElement[];
}
