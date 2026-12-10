import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LibraryAuthProvider, useLibraryAuth } from "./LibraryAuthContext";
import { McpSessionProvider } from "./McpSessionContext";
import { useSaintAuth, type SaintAuthState } from "@/hooks/useSaintAuth";
import { createMcpWebSession, type McpProvider } from "@/lib/api/agent";

vi.mock("@/hooks/useSaintAuth", () => ({ useSaintAuth: vi.fn() }));
vi.mock("@/lib/api/library", () => ({ logoutLibrary: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/api/agent", () => ({
  createMcpWebSession: vi.fn(),
  getMcpWebSessionStatus: vi.fn(),
}));

function Harness() {
  return <span data-testid="connected">{String(useLibraryAuth().isConnected)}</span>;
}

function renderWithSession(availableProviders: McpProvider[]) {
  vi.mocked(createMcpWebSession).mockResolvedValue({
    mcpSessionId: "session-1",
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    linkedProviders: availableProviders,
    availableProviders,
    providerHealth: {},
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LibraryAuthProvider>
        <McpSessionProvider>
          <Harness />
        </McpSessionProvider>
      </LibraryAuthProvider>
    </QueryClientProvider>,
  );
}

describe("McpSessionProvider library flag", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(createMcpWebSession).mockReset();
    vi.mocked(useSaintAuth).mockReturnValue({
      accessToken: "jwt",
      isAuthenticated: true,
      user: { studentId: "20260001" },
    } as SaintAuthState);
  });

  it("marks the library connected in a new tab when the server session still holds the grant", async () => {
    renderWithSession(["SAINT", "LIBRARY"]);

    await waitFor(() => expect(screen.getByTestId("connected")).toHaveTextContent("true"));
  });

  it("leaves the library disconnected when the session has no library grant", async () => {
    renderWithSession(["SAINT"]);

    await waitFor(() => expect(createMcpWebSession).toHaveBeenCalled());
    expect(screen.getByTestId("connected")).toHaveTextContent("false");
  });
});
