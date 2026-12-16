import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LibraryAuthProvider, useLibraryAuth } from "./LibraryAuthContext";
import { McpSessionProvider } from "./McpSessionContext";
import { useSaintAuth, type SaintAuthState } from "@/hooks/useSaintAuth";
import { createMcpWebSession, getMcpWebSessionStatus, type McpProvider } from "@/lib/api/agent";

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
      getAccessToken: () => "jwt",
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

describe("McpSessionProvider status refresh", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(createMcpWebSession).mockReset();
    vi.mocked(getMcpWebSessionStatus).mockReset();
    vi.mocked(useSaintAuth).mockReturnValue({
      accessToken: "jwt",
      isAuthenticated: true,
      user: { studentId: "20260001" },
      getAccessToken: () => "jwt",
    } as SaintAuthState);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("clears the library hint only for confirmed expiry, not temporary errors", async () => {
    sessionStorage.setItem("library_connected", "true");
    const expired = {
      mcpSessionId: "session-1",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      linkedProviders: ["SAINT", "LIBRARY"] as McpProvider[],
      availableProviders: ["SAINT"] as McpProvider[],
      providerHealth: { SAINT: "VALID", LIBRARY: "EXPIRED" } as const,
    };
    renderWithSession(["SAINT", "LIBRARY"]);
    await waitFor(() => expect(screen.getByTestId("connected")).toHaveTextContent("true"));
    vi.mocked(getMcpWebSessionStatus)
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(expired);
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("connected")).toHaveTextContent("true");
    vi.mocked(createMcpWebSession).mockResolvedValue(expired);
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(screen.getByTestId("connected")).toHaveTextContent("false"));
    expect(sessionStorage.getItem("library_connected")).toBeNull();
    expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(2);
  });

  it("skips a focus refresh within 60 seconds of the last successful check", async () => {
    const start = Date.now();
    const now = vi.spyOn(Date, "now").mockReturnValue(start);
    renderWithSession(["SAINT"]);
    vi.mocked(getMcpWebSessionStatus).mockResolvedValue({
      mcpSessionId: "session-1",
      expiresAt: new Date(start + 3_600_000).toISOString(),
      linkedProviders: ["SAINT"],
      availableProviders: ["SAINT"],
      providerHealth: {},
    });
    await waitFor(() => expect(createMcpWebSession).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId("connected")).toBeInTheDocument());

    // A new session reports provider health as unknown, so the first focus still checks.
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(1));

    now.mockReturnValue(start + 59_000);
    window.dispatchEvent(new Event("focus"));
    await Promise.resolve();
    expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(1);

    now.mockReturnValue(start + 61_000);
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(2));
  });
});
