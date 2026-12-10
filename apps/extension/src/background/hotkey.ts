export interface HotkeyDeps {
  activeTabId(): Promise<number | undefined>;
  /** Must be called synchronously from the command event: it needs the user gesture. */
  openPanel(tabId: number): Promise<void>;
  /** Injects the extract-and-request script into the tab (needs activeTab, granted by the command). */
  inject(tabId: number): Promise<void>;
}

/**
 * Alt+Shift+D: open the panel for the active tab, then inject the page script, which runs the
 * adapters (Readability fallback allowed) and sends `decode:request`.
 */
export function createHotkeyHandler(deps: HotkeyDeps) {
  return async function onCommand(tabId?: number): Promise<void> {
    const id = tabId ?? (await deps.activeTabId());
    if (id === undefined) return;
    await deps.openPanel(id).catch(() => undefined); // already open, or gesture lost
    await deps.inject(id);
  };
}
