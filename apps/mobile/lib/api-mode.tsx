import * as SecureStore from "expo-secure-store";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { configureAuthClient, signOutForEnvironmentChange } from "./auth-client";
import {
  API_URL,
  DEVELOPMENT_API_URL,
  LOCAL_API_URL_OVERRIDE,
  PRODUCTION_API_URL,
  setApiUrl,
} from "./env";
import { clearApiEnvironmentData } from "./storage-usage";
import { resetUpgradeRequired } from "./upgrade-required";

export type ApiMode = "development" | "production";

const STORAGE_KEY = "hackos_api_mode";

export function apiUrlFor(mode: ApiMode): string {
  return mode === "development" ? DEVELOPMENT_API_URL : PRODUCTION_API_URL;
}

export function isApiMode(value: string | null): value is ApiMode {
  return value === "development" || value === "production";
}

export function apiModeForStartup(
  storedMode: string | null,
  localApiUrlOverride: string | null = LOCAL_API_URL_OVERRIDE,
): ApiMode {
  if (localApiUrlOverride) return "development";
  return isApiMode(storedMode) ? storedMode : "production";
}

async function readApiMode(): Promise<ApiMode> {
  try {
    return apiModeForStartup(await SecureStore.getItemAsync(STORAGE_KEY));
  } catch {
    return apiModeForStartup(null);
  }
}

function applyApiMode(mode: ApiMode): void {
  setApiUrl(apiUrlFor(mode));
  // Better Auth captures its base URL at creation, so replace the client
  // before any authenticated child is mounted.
  configureAuthClient(mode);
}

/** For headless launches: applies the persisted endpoint unless it is already active. */
export async function restoreApiMode(): Promise<void> {
  const mode = await readApiMode();
  if (API_URL !== apiUrlFor(mode)) applyApiMode(mode);
}

interface ApiModeContextValue {
  mode: ApiMode;
  setMode: (mode: ApiMode) => Promise<void>;
}

const ApiModeContext = createContext<ApiModeContextValue>({
  mode: "production",
  setMode: async () => undefined,
});

/** Hydrates the hidden endpoint preference before requests can begin. */
export function ApiModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ApiMode | null>(null);

  useEffect(() => {
    void readApiMode().then((storedMode) => {
      applyApiMode(storedMode);
      setModeState(storedMode);
    });
  }, []);

  const setMode = useCallback(
    async (nextMode: ApiMode) => {
      if (nextMode === mode) return;
      // The old server may be offline. Clear its local credentials immediately;
      // server revocation is best effort and must not block changing endpoints.
      signOutForEnvironmentChange();
      // A native cache/SQLite wipe can reject (notably on Android). That must
      // not strand the user on the old endpoint: always persist and apply the
      // new mode, then log the cleanup failure.
      try {
        await clearApiEnvironmentData();
      } catch (error) {
        console.warn("API environment cleanup failed", error);
      }
      await SecureStore.setItemAsync(STORAGE_KEY, nextMode);
      applyApiMode(nextMode);
      // The other server has its own minimum build: the block was for the old one.
      resetUpgradeRequired();
      setModeState(nextMode);
    },
    [mode],
  );

  // Do not let the default production client make a request before a persisted
  // development selection has had a chance to hydrate.
  if (mode === null) return null;

  return (
    <ApiModeContext.Provider value={{ mode, setMode }} key={mode}>
      {children}
    </ApiModeContext.Provider>
  );
}

export function useApiMode(): ApiModeContextValue {
  return useContext(ApiModeContext);
}
