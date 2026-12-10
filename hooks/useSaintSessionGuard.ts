import { useEffect } from "react";

import { useToast } from "@/components/ui/toast";

import { useSaintAuth } from "./useSaintAuth";

// Every mounted card runs this guard and sees the same expiry; announce it once.
let lastNoticeAt = 0;

/**
 * Detects SAINT_SESSION_EXPIRED errors and auto-logs out so the header
 * shows the login button instead of leaving per-card "re-login" UI.
 */
export function useSaintSessionGuard(errorCode: string | undefined) {
  const { logout } = useSaintAuth();
  const { toast } = useToast();

  useEffect(() => {
    if (errorCode === "SAINT_SESSION_EXPIRED") {
      void logout();
      if (Date.now() - lastNoticeAt > 5000) {
        lastNoticeAt = Date.now();
        toast("info", "로그인이 만료되었어요. 다시 로그인해 주세요.");
      }
    }
  }, [errorCode, logout, toast]);
}
