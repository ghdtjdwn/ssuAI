"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { useState } from "react";

import { ToastProvider } from "@/components/ui/toast";
import { LibraryAuthProvider } from "@/contexts/LibraryAuthContext";
import { McpSessionProvider } from "@/contexts/McpSessionContext";
import { SaintAuthProvider } from "@/hooks/useSaintAuth";
import { isRetryableQueryError } from "@/lib/query";

function shouldRetry(failureCount: number, error: Error) {
  return failureCount < 1 && isRetryableQueryError(error);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: shouldRetry,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
        <SaintAuthProvider>
          <LibraryAuthProvider>
            <McpSessionProvider>
              <ToastProvider>{children}</ToastProvider>
            </McpSessionProvider>
          </LibraryAuthProvider>
        </SaintAuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
