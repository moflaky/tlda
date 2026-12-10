import { createContext, useContext, type ReactNode } from "react";
import { useStore } from "zustand";
import type { AppState, AppStore } from "../state/store";

const Ctx = createContext<AppStore | null>(null);

export function AppProvider({ app, children }: { app: AppStore; children: ReactNode }) {
  return <Ctx.Provider value={app}>{children}</Ctx.Provider>;
}

export function useActions(): AppStore {
  const app = useContext(Ctx);
  if (!app) throw new Error("AppProvider missing");
  return app;
}

export function useApp<T>(selector: (s: AppState) => T): T {
  return useStore(useActions().store, selector);
}
