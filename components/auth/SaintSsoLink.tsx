"use client";

import { LogIn } from "lucide-react";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { SAINT_SSO_INIT_URL, saintSsoInitUrl } from "@/lib/api/auth";

function start() {
  // Without Web Crypto (a non-HTTPS origin) the plain link still goes; the backend refuses it.
  saintSsoInitUrl().then(
    (url) => window.location.assign(url),
    () => window.location.assign(SAINT_SSO_INIT_URL),
  );
}

/**
 * The u-SAINT login link. `autoStart`: the backend sent the browser back here because the link
 * was followed before this script ran (no `state`), so start again without a second click.
 */
export function SaintSsoLink({ autoStart }: { autoStart: boolean }) {
  useEffect(() => {
    if (autoStart && window.crypto?.subtle) {
      // Drop restart=1 from history: Back from the school page must not start the login again.
      window.history.replaceState(null, "", "/auth/login");
      start();
    }
  }, [autoStart]);

  return (
    <Button asChild className="mt-5 w-full">
      <a
        href={SAINT_SSO_INIT_URL}
        onClick={(event) => {
          event.preventDefault();
          start();
        }}
      >
        <LogIn className="h-4 w-4" aria-hidden />
        유세인트로 로그인
      </a>
    </Button>
  );
}
