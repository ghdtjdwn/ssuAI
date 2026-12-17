"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { useSaintAuth } from "@/hooks/useSaintAuth";

type SplashPhase = "visible" | "leaving" | "hidden";

const MAX_VISIBLE_MS = 2_600;
const EXIT_DURATION_MS = 200;
const MOBILE_VIEWPORT_QUERY = "(max-width: 1023px)";
const APP_REGION_SELECTOR = "[data-app-shell-region]";

function subscribeToViewport(onChange: () => void) {
  const viewport = window.matchMedia(MOBILE_VIEWPORT_QUERY);
  viewport.addEventListener("change", onChange);
  return () => viewport.removeEventListener("change", onChange);
}

function getMobileViewportSnapshot() {
  return window.matchMedia(MOBILE_VIEWPORT_QUERY).matches;
}

function getServerViewportSnapshot() {
  return false;
}

/**
 * Mobile-only launch cover for the app's first auth hydration.
 *
 * The phase is intentionally one-way: later background token refreshes must
 * never cover the app again. A maximum timer also prevents a slow auth request
 * from trapping the user behind the splash.
 */
export function AppLaunchSplash() {
  const { isLoading } = useSaintAuth();
  const isMobileViewport = useSyncExternalStore(
    subscribeToViewport,
    getMobileViewportSnapshot,
    getServerViewportSnapshot,
  );
  const [phase, setPhase] = useState<SplashPhase>("visible");

  useEffect(() => {
    if (phase !== "visible") return;

    const timeout = window.setTimeout(
      () => setPhase("leaving"),
      // The CSS failsafe hides the splash 5 s after first paint; never hold the page inert past it.
      isLoading ? Math.min(MAX_VISIBLE_MS, Math.max(0, 5_000 - performance.now())) : 0,
    );
    return () => window.clearTimeout(timeout);
  }, [isLoading, phase]);

  useEffect(() => {
    if (!isMobileViewport || phase !== "visible") return;

    const appRegions = document.querySelectorAll<HTMLElement>(APP_REGION_SELECTOR);
    appRegions.forEach((region) => {
      region.setAttribute("inert", "");
      region.setAttribute("aria-busy", "true");
    });

    return () => {
      appRegions.forEach((region) => {
        region.removeAttribute("inert");
        region.removeAttribute("aria-busy");
      });
    };
  }, [isMobileViewport, phase]);

  useEffect(() => {
    if (phase !== "leaving") return;

    const timeout = window.setTimeout(() => setPhase("hidden"), EXIT_DURATION_MS);
    return () => window.clearTimeout(timeout);
  }, [phase]);

  if (phase === "hidden") return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-phase={phase}
      data-testid="app-launch-splash"
      className="launch-splash fixed inset-0 z-[100] grid place-items-center bg-white dark:bg-background lg:hidden"
    >
      <div className="launch-brand flex flex-col items-center" aria-hidden="true">
        <svg width="80" height="80" viewBox="0 0 100 100" fill="none">
          <defs>
            <linearGradient id="ssu-ribbon" x1="0" y1="0" x2=".6" y2="1">
              <stop stopColor="#50C4FF" />
              <stop offset=".48" stopColor="#2583FF" />
              <stop offset="1" stopColor="#1553E4" />
            </linearGradient>
          </defs>
          <path
            d="M74 21H36a14.5 14.5 0 0 0 0 29h28a14.5 14.5 0 0 1 0 29H26"
            transform="rotate(-22 50 50)"
            stroke="url(#ssu-ribbon)"
            strokeWidth="21"
            strokeLinecap="round"
          />
        </svg>
        <span className="mt-3 text-[36px] font-extrabold leading-none tracking-[-0.04em] text-foreground">
          ssuAI
        </span>
      </div>
      <span className="sr-only">ssuAI를 준비하고 있어요.</span>
    </div>
  );
}
