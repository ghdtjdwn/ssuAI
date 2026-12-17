"use client";

import { LogIn } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { SAINT_SSO_INIT_URL, saintSsoInitUrl } from "@/lib/api/auth";

/**
 * The u-SAINT login link. `autoStart`: the backend sent the browser back here because the link
 * was followed before this script ran (no `state`), so start again without a second click.
 */
export function SaintSsoLink({ autoStart }: { autoStart: boolean }) {
  const inFlight = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const start = useCallback(() => {
    // A second tap must not replace the nonce of the first trip to SmartID.
    if (inFlight.current) return;
    inFlight.current = true;
    setLeaving(true);
    saintSsoInitUrl().then(
      (url) => window.location.assign(url),
      () => window.location.assign(SAINT_SSO_INIT_URL),
    );
  }, []);

  useEffect(() => {
    function onShow(event: PageTransitionEvent) {
      if (!event.persisted) return;
      inFlight.current = false;
      setLeaving(false);
    }
    window.addEventListener("pageshow", onShow);
    if (autoStart && window.crypto?.subtle) {
      // Drop restart=1 from history: Back from the school page must not start the login again.
      window.history.replaceState(null, "", "/auth/login");
      start();
    }
    return () => window.removeEventListener("pageshow", onShow);
  }, [autoStart, start]);

  return (
    <Button asChild className="mt-5 w-full">
      <a
        href={SAINT_SSO_INIT_URL}
        aria-disabled={leaving}
        onClick={(event) => {
          event.preventDefault();
          start();
        }}
      >
        <LogIn className="h-4 w-4" aria-hidden />
        {leaving ? "SmartID로 이동 중…" : "유세인트로 로그인"}
      </a>
    </Button>
  );
}
