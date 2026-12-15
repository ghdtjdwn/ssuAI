"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { clearAgentThread } from "@/lib/agentThread";
import { callLogout, fetchMe, refreshAccessToken, type AuthMe } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/types";

export interface SaintAuthState {
  user: AuthMe | null;
  accessToken: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  /** Force a refresh-cookie → access-JWT → /me cycle. Returns true on success. */
  refresh: () => Promise<boolean>;
  /**
   * Best-effort logout: POST /api/auth/logout to clear the refresh cookie,
   * then wipe in-memory state. Cookie-clear errors are swallowed because
   * the in-memory state still gets reset so the UI flips to anonymous.
   */
  logout: () => Promise<void>;
}

const SaintAuthContext = createContext<SaintAuthState | null>(null);

export function SaintAuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthMe | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const hasHydrated = useRef(false);
  // Stores the access token TTL returned by the backend so the auto-refresh
  // timer can fire ~2 min before actual expiry instead of using a hardcoded value.
  const accessTtlRef = useRef<number>(900);
  // Coalesces concurrent logout() calls. Every SAINT/LMS/library card mounts a
  // session guard that logs out on SAINT_SESSION_EXPIRED, so a single expiry
  // would otherwise fire ~5 simultaneous /api/auth/logout POSTs + cache clears.
  const logoutInFlight = useRef<Promise<void> | null>(null);
  // Coalesces concurrent refresh() calls. On the /auth/return full page load
  // after SSO, the provider's hydration effect AND the return page's own effect
  // both call refresh() at once. The backend rotates the refresh token and
  // denylists the old jti, so the second of two concurrent calls presents an
  // already-rotated token and gets 401 — surfacing as "세션을 만들지 못했어요" on
  // the *first* login attempt, which then works on retry. Single-flighting the
  // request makes both callers share one rotation. (Root cause of the residual
  // first-attempt login failure — a frontend race, not the backend FFI warmup.)
  const refreshInFlight = useRef<Promise<boolean> | null>(null);

  const generation = useRef(0);
  const cacheOwner = useRef<string | null>(null);
  const clearPrivateState = useCallback(() => {
    cacheOwner.current = null;
    for (const scope of ["saint", "lms", "library"]) {
      queryClient.removeQueries({ queryKey: [scope] });
    }
    clearAgentThread();
  }, [queryClient]);

  const refresh = useCallback((): Promise<boolean> => {
    if (logoutInFlight.current) return Promise.resolve(false);
    const current = generation.current;
    if (refreshInFlight.current) {
      return refreshInFlight.current;
    }
    const run = (async (): Promise<boolean> => {
      setIsLoading(true);
      try {
        const { accessToken: newAccess, accessTtlSeconds } = await refreshAccessToken();
        if (generation.current !== current) return false;
        const me = await fetchMe(newAccess);
        if (generation.current !== current) return false;
        if (cacheOwner.current !== null && cacheOwner.current !== me.studentId) {
          clearPrivateState();
        }
        cacheOwner.current = me.studentId;
        accessTtlRef.current = accessTtlSeconds;
        setAccessToken(newAccess);
        setUser(me);
        return true;
      } catch (error) {
        if (generation.current !== current) return false;
        // 401 = anonymous visitor with no refresh cookie. Silent.
        if (!(error instanceof ApiError && error.httpStatus === 401)) {
          console.warn("ssuAI auth refresh failed", error);
        } else {
          // The session is gone (expired, or another person on this browser): its saved chat
          // must not outlive it. Transient failures keep the history.
          clearPrivateState();
        }
        setAccessToken(null);
        setUser(null);
        return false;
      } finally {
        if (generation.current === current) setIsLoading(false);
      }
    })();
    refreshInFlight.current = run;
    void run.finally(() => {
      if (refreshInFlight.current === run) refreshInFlight.current = null;
    });
    return run;
  }, [clearPrivateState]);

  const logout = useCallback(async (): Promise<void> => {
    // If a logout is already running, join it instead of firing another.
    if (logoutInFlight.current) {
      return logoutInFlight.current;
    }
    // A late refresh or /me response must not restore a logged-out identity.
    generation.current += 1;
    refreshInFlight.current = null;
    setIsLoading(false);
    const run = (async () => {
      try {
        await callLogout();
      } catch (error) {
        console.warn("ssuAI logout cookie clear failed", error);
      }
      setAccessToken(null);
      setUser(null);
      clearPrivateState();
    })();
    logoutInFlight.current = run;
    try {
      await run;
    } finally {
      logoutInFlight.current = null;
    }
  }, [clearPrivateState]);

  // Try to hydrate on first mount. If the user has a valid refresh cookie
  // from a previous SSO flow, they will appear logged in without clicking
  // the SSO button again.
  useEffect(() => {
    if (hasHydrated.current) {
      return;
    }
    hasHydrated.current = true;
    // The return page owns the single-use exchange. A concurrent refresh here
    // could rotate the previous account's cookie before the exchange completes.
    if (window.location.pathname === "/auth/return" && new URLSearchParams(window.location.search).get("code")) {
      return;
    }
    void refresh();
  }, [refresh]);

  // Proactively refresh the access token 2 min before it expires so the
  // user is never silently logged out mid-session. The timer resets each
  // time a new access token is issued (accessToken state change).
  useEffect(() => {
    if (!accessToken) return;
    const ttl = accessTtlRef.current;
    const delay = Math.max(1, ttl - Math.min(120, ttl / 2)) * 1000;
    const refreshWhenVisible = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      void refresh();
    };
    const timer = setTimeout(() => {
      if (document.hidden) {
        document.addEventListener("visibilitychange", refreshWhenVisible);
      } else {
        refreshWhenVisible();
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [accessToken, refresh]);

  const value: SaintAuthState = {
    user,
    accessToken,
    isLoading,
    isAuthenticated: !!accessToken && !!user,
    refresh,
    logout,
  };

  return <SaintAuthContext.Provider value={value}>{children}</SaintAuthContext.Provider>;
}

export function useSaintAuth(): SaintAuthState {
  const ctx = useContext(SaintAuthContext);
  if (!ctx) {
    throw new Error("useSaintAuth must be used within <SaintAuthProvider>");
  }
  return ctx;
}
