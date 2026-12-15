"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";

import { useQueryClient } from "@tanstack/react-query";

import { logoutLibrary } from "@/lib/api/library";
import { ApiError } from "@/lib/api/types";

const STORAGE_KEY = "library_connected";
const STORAGE_EVENT = "ssuai:library-connected";

function readStorage(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function writeStorage(v: boolean) {
  try {
    if (v) sessionStorage.setItem(STORAGE_KEY, "true");
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(STORAGE_EVENT));
  return true;
}

function subscribeStorage(onStoreChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(STORAGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(STORAGE_EVENT, onStoreChange);
  };
}

interface LibraryAuthState {
  isConnected: boolean;
  credentialRevision: number;
  setConnected: (v: boolean) => void;
  markCredentialsRefreshed: () => void;
  logout: () => Promise<void>;
}

const LibraryAuthContext = createContext<LibraryAuthState>({
  isConnected: false,
  credentialRevision: 0,
  setConnected: () => {},
  markCredentialsRefreshed: () => {},
  logout: async () => {},
});

export function LibraryAuthProvider({ children }: { children: ReactNode }) {
  // useSyncExternalStore supplies the same `false` snapshot to SSR and the
  // hydration pass, then reconciles the tab-scoped sessionStorage value.
  const stored = useSyncExternalStore(subscribeStorage, readStorage, () => false);
  const [tabHint, setTabHint] = useState<boolean | null>(null);
  const isConnected = tabHint ?? stored;
  const [credentialRevision, setCredentialRevision] = useState(0);
  const queryClient = useQueryClient();

  const setConnected = useCallback((v: boolean) => {
    setTabHint(writeStorage(v) ? null : v);
  }, []);

  const markCredentialsRefreshed = useCallback(() => {
    setConnected(true);
    setCredentialRevision((revision) => revision + 1);
  }, [setConnected]);

  const logout = useCallback(async () => {
    try {
      await logoutLibrary();
    } catch (error) {
      console.warn("ssuAI library logout failed", error);
    }
    setConnected(false);
    queryClient.removeQueries({ queryKey: ["library", "seats"] });
    queryClient.removeQueries({ queryKey: ["library", "loans"] });
  }, [queryClient, setConnected]);

  useEffect(() => {
    return queryClient.getQueryCache().subscribe((event) => {
      // Removing or observing old cached data must not undo a logout or expiry.
      if (event.type !== "updated" || !["success", "error"].includes(event.action.type)) return;
      const queryKey = event.query.queryKey as unknown[];
      // Only the loans endpoint requires a library session, so it is the sole
      // signal for connected state. Seat availability is public: its success
      // says nothing about whether this visitor is authenticated, so it must
      // never set or refresh the connected flag.
      if (queryKey[0] !== "library" || queryKey[1] !== "loans") return;

      const { status, error, data } = event.query.state;
      if (status === "success" && data) {
        setConnected(true);
      } else if (status === "error" && error instanceof ApiError) {
        const sessionLost =
          error.code === "LIBRARY_SESSION_REQUIRED" ||
          error.httpStatus === 401 ||
          error.httpStatus === 403;
        if (sessionLost) {
          setConnected(false);
        }
      }
    });
  }, [queryClient, setConnected]);

  return (
    <LibraryAuthContext.Provider
      value={{
        isConnected,
        credentialRevision,
        setConnected,
        markCredentialsRefreshed,
        logout,
      }}
    >
      {children}
    </LibraryAuthContext.Provider>
  );
}

export function useLibraryAuth() {
  return useContext(LibraryAuthContext);
}
