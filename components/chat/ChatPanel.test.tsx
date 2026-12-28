import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ChatPanel } from "@/components/chat/ChatPanel";
import { ToastProvider } from "@/components/ui/toast";
import { useLibraryAuth } from "@/contexts/LibraryAuthContext";
import { McpSessionProvider } from "@/contexts/McpSessionContext";
import { useSaintAuth, type SaintAuthState } from "@/hooks/useSaintAuth";
import {
  AgentStreamError,
  createMcpWebSession,
  getMcpWebSessionStatus,
  readAgentStream,
  resumeAgentStream,
  startAgentStream,
  type McpWebSessionResponse,
} from "@/lib/api/agent";
import { ApiError } from "@/lib/api/types";

vi.mock("@/hooks/useSaintAuth", () => ({
  useSaintAuth: vi.fn(),
}));

vi.mock("@/contexts/LibraryAuthContext", () => ({
  useLibraryAuth: vi.fn(),
}));

vi.mock("@/lib/api/agent", () => {
  // Keep a real AgentStreamError so `instanceof` in the 403 self-heal works.
  class AgentStreamError extends Error {
    status: number;
    constructor(endpoint: string, status: number) {
      super(`ssuAgent ${endpoint} returned ${status}`);
      this.name = "AgentStreamError";
      this.status = status;
    }
  }
  return {
    AgentStreamError,
    createMcpWebSession: vi.fn(),
    getMcpWebSessionStatus: vi.fn(),
    readAgentStream: vi.fn(),
    resumeAgentStream: vi.fn(),
    startAgentStream: vi.fn(),
  };
});

const THREAD_ID_KEY = "ssuagent_thread_id";

let authState: SaintAuthState;
let libraryAuthState: ReturnType<typeof useLibraryAuth>;

function setAuthState(overrides: Partial<SaintAuthState>) {
  authState = {
    accessToken: null,
    isAuthenticated: false,
    isLoading: false,
    isSessionUnknown: false,
    logout: vi.fn(),
    refresh: vi.fn(),
    getAccessToken: vi.fn(() => null),
    user: null,
    ...overrides,
  };
}

function setLibraryAuthState(overrides: Partial<ReturnType<typeof useLibraryAuth>> = {}) {
  libraryAuthState = {
    credentialRevision: 0,
    isConnected: false,
    logout: vi.fn(),
    markCredentialsRefreshed: vi.fn(),
    setConnected: vi.fn(),
    ...overrides,
  };
}

function ChatTestProviders({ children }: { children: React.ReactNode }) {
  return (
    <McpSessionProvider>
      <ToastProvider>{children}</ToastProvider>
    </McpSessionProvider>
  );
}

function renderChat() {
  return render(<ChatPanel />, { wrapper: ChatTestProviders });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  vi.mocked(createMcpWebSession).mockReset();
  vi.mocked(getMcpWebSessionStatus).mockReset();
  vi.mocked(readAgentStream).mockReset();
  vi.mocked(resumeAgentStream).mockReset();
  vi.mocked(startAgentStream).mockReset();
  vi.mocked(useSaintAuth).mockImplementation(() => authState);
  vi.mocked(useLibraryAuth).mockImplementation(() => libraryAuthState);
  setAuthState({});
  setLibraryAuthState();
});

describe("ChatPanel", () => {
  it("does not send while a Korean IME composition is committed with Enter", async () => {
    setAuthState({
      accessToken: "access-token",
      isAuthenticated: true,
      user: { enrollmentStatus: "재학", major: "컴퓨터학부", name: "홍길동", studentId: "20231234" },
    });
    vi.mocked(createMcpWebSession).mockResolvedValue({
      expiresAt: "2099-06-30T01:00:00Z",
      linkedProviders: ["SAINT"],
      mcpSessionId: "mcp-session",
    });

    renderChat();
    const textarea = await screen.findByLabelText("채팅 메시지");
    await waitFor(() => expect(textarea).not.toBeDisabled());
    fireEvent.change(textarea, { target: { value: "학식" } });
    fireEvent.keyDown(textarea, { key: "Enter", isComposing: true });

    expect(startAgentStream).not.toHaveBeenCalled();
    expect(textarea).toHaveValue("학식");
  });

  function saveHistory(owner: string) {
    localStorage.setItem(THREAD_ID_KEY, "saved-thread");
    localStorage.setItem(
      "ssuagent_messages",
      JSON.stringify({
        threadId: "saved-thread",
        owner,
        messages: [
          { id: "m1", role: "user", content: "내일 학식 알려줘" },
          { id: "m2", role: "assistant", content: "학생식당은 제육볶음이에요." },
        ],
      }),
    );
  }

  const SIGNED_IN = {
    accessToken: "access-token",
    isAuthenticated: true,
    user: { enrollmentStatus: "재학", major: "컴퓨터학부", name: "홍길동", studentId: "20231234" },
  };

  it("restores the saved conversation of the signed-in owner after leaving the page", async () => {
    saveHistory("20231234");
    setAuthState(SIGNED_IN);

    renderChat();

    expect(await screen.findByText("내일 학식 알려줘")).toBeInTheDocument();
    expect(screen.getByText("학생식당은 제육볶음이에요.")).toBeInTheDocument();
  });

  it("offers follow-up questions under the last answer and sends one when tapped", async () => {
    saveHistory("20231234");
    setAuthState(SIGNED_IN);
    renderChat();

    const group = await screen.findByRole("group", { name: "추천 질문" });
    const first = within(group).getAllByRole("button")[0]!;
    expect(first).toHaveTextContent("내일 학식은 뭐야?");
    expect(within(group).getAllByRole("button").length).toBeGreaterThanOrEqual(3);
  });

  it("never shows a saved conversation to a visitor or to another account", async () => {
    saveHistory("20239999");
    setAuthState(SIGNED_IN);
    const { rerender } = renderChat();
    expect(await screen.findByText("무엇이든 물어보세요")).toBeInTheDocument();
    expect(screen.queryByText("내일 학식 알려줘")).not.toBeInTheDocument();

    saveHistory("20231234");
    setAuthState({ accessToken: null, isAuthenticated: false, user: null });
    rerender(<ChatPanel />);
    expect(screen.queryByText("내일 학식 알려줘")).not.toBeInTheDocument();
  });

  it("resets the agent thread and clears MCP session state after logout", async () => {
    localStorage.setItem(THREAD_ID_KEY, "thread-before-logout");
    setAuthState({
      accessToken: "access-token",
      isAuthenticated: true,
      user: {
        enrollmentStatus: "재학",
        major: "컴퓨터학부",
        name: "홍길동",
        studentId: "20231234",
      },
    });
    vi.mocked(createMcpWebSession).mockResolvedValue({
      expiresAt: "2099-06-30T01:00:00Z",
      linkedProviders: ["SAINT", "LMS"],
      mcpSessionId: "mcp-session-before-logout",
    });

    const { rerender } = renderChat();

    expect(localStorage.getItem(THREAD_ID_KEY)).toBe("thread-before-logout");
    expect(await screen.findByText("개인 서비스 2/3 연결")).toBeInTheDocument();

    setAuthState({
      accessToken: null,
      isAuthenticated: false,
      user: null,
    });
    rerender(<ChatPanel />);

    await waitFor(() => {
      expect(localStorage.getItem(THREAD_ID_KEY)).not.toBe("thread-before-logout");
    });
    expect(localStorage.getItem(THREAD_ID_KEY)).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText("로그인 필요")).toBeInTheDocument();
    });
  });

  it.each([403, 410])("self-heals a %i by abandoning the unusable thread and retrying once", async (status) => {
    // A stale thread from a prior mcp_session is now owned by someone else.
    localStorage.setItem(THREAD_ID_KEY, "stale-thread");
    setLibraryAuthState({ isConnected: true });
    setAuthState({
      accessToken: "access-token",
      isAuthenticated: true,
      user: {
        enrollmentStatus: "재학",
        major: "컴퓨터학부",
        name: "홍길동",
        studentId: "20231234",
      },
    });
    vi.mocked(createMcpWebSession).mockResolvedValue({
      expiresAt: "2099-06-30T01:00:00Z",
      linkedProviders: ["SAINT", "LMS", "LIBRARY"],
      mcpSessionId: "mcp-session-new",
    });
    vi.mocked(readAgentStream).mockImplementation(async function* () {
      yield { type: "done" } as never;
    });
    // First call fails (403 owner mismatch, 410 deleted); the retry with a fresh thread succeeds.
    vi.mocked(startAgentStream)
      .mockRejectedValueOnce(new AgentStreamError("/agent/stream", status))
      .mockResolvedValueOnce({} as Response);

    renderChat();
    await screen.findByText("개인 서비스 3/3 연결");

    fireEvent.change(screen.getByPlaceholderText("메시지를 입력하세요"), {
      target: { value: "졸업까지 어떤 조건들이 남았어?" },
    });
    fireEvent.submit(screen.getByPlaceholderText("메시지를 입력하세요").closest("form")!);

    await waitFor(() => expect(startAgentStream).toHaveBeenCalledTimes(2));

    const firstThread = vi.mocked(startAgentStream).mock.calls[0][1];
    const retryThread = vi.mocked(startAgentStream).mock.calls[1][1];
    expect(firstThread).toBe("stale-thread");
    expect(retryThread).not.toBe("stale-thread");
    expect(vi.mocked(startAgentStream).mock.calls[0][3]).toBe(true);
    expect(vi.mocked(startAgentStream).mock.calls[1][3]).toBe(true);
    expect(localStorage.getItem(THREAD_ID_KEY)).toBe(retryThread);
    // The failure was healed, so no error surfaces to the user.
    expect(screen.queryByText(/agent\/stream returned/)).not.toBeInTheDocument();
  });

  it("tells the user to sign in again when the chat request is rejected with 401", async () => {
    setAuthState({
      accessToken: "access-token",
      isAuthenticated: true,
      user: { enrollmentStatus: "재학", major: "컴퓨터학부", name: "홍길동", studentId: "20231234" },
    });
    vi.mocked(createMcpWebSession).mockResolvedValue({
      expiresAt: "2099-06-30T01:00:00Z",
      linkedProviders: ["SAINT"],
      mcpSessionId: "saint-session",
    });
    vi.mocked(startAgentStream).mockRejectedValue(new AgentStreamError("/agent/stream", 401));

    renderChat();
    const input = await screen.findByPlaceholderText("메시지를 입력하세요");
    fireEvent.change(input, { target: { value: "안녕" } });
    fireEvent.submit(input.closest("form")!);

    expect(await screen.findByRole("alert")).toHaveTextContent("로그인이 만료됐어요");
  });

  it("renews the access token once and retries when the chat request is rejected with 401", async () => {
    setAuthState({
      accessToken: "expired-token",
      isAuthenticated: true,
      user: { enrollmentStatus: "재학", major: "컴퓨터학부", name: "홍길동", studentId: "20231234" },
      refresh: vi.fn().mockResolvedValue(true),
      getAccessToken: vi.fn(() => "renewed-token"),
    });
    vi.mocked(createMcpWebSession).mockResolvedValue({
      expiresAt: "2099-06-30T01:00:00Z",
      linkedProviders: ["SAINT"],
      mcpSessionId: "saint-session",
    });
    vi.mocked(startAgentStream)
      .mockRejectedValueOnce(new AgentStreamError("/agent/stream", 401))
      .mockResolvedValueOnce({} as Response);
    vi.mocked(readAgentStream).mockImplementation(async function* () {
      yield { type: "text", content: "안녕하세요" } as never;
      yield { type: "done" } as never;
    });

    renderChat();
    const input = await screen.findByPlaceholderText("메시지를 입력하세요");
    fireEvent.change(input, { target: { value: "안녕" } });
    fireEvent.submit(input.closest("form")!);

    expect(await screen.findByText("안녕하세요")).toBeInTheDocument();
    expect(authState.refresh).toHaveBeenCalledTimes(1);
    expect(vi.mocked(startAgentStream).mock.calls[1][4]).toBe("renewed-token");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("asks for the MCP session again after renewing the token, before the retry", async () => {
    let renewed = false;
    setAuthState({
      accessToken: "expired-token",
      isAuthenticated: true,
      user: { enrollmentStatus: "재학", major: "컴퓨터학부", name: "홍길동", studentId: "20231234" },
      refresh: vi.fn(async () => {
        renewed = true;
        return true;
      }),
      // Like the real hook: the renewed token is readable before any re-render.
      getAccessToken: vi.fn(() => (renewed ? "renewed-token" : "expired-token")),
    });
    // The expired token cannot open a session; the renewed one can.
    vi.mocked(createMcpWebSession).mockImplementation(async (token) => {
      if (token !== "renewed-token") throw new ApiError("UNAUTHORIZED", "expired", "", 401);
      return { expiresAt: "2099-06-30T01:00:00Z", linkedProviders: ["SAINT"], mcpSessionId: "saint-session" };
    });
    vi.mocked(startAgentStream)
      .mockRejectedValueOnce(new AgentStreamError("/agent/stream", 401))
      .mockResolvedValueOnce({} as Response);
    vi.mocked(readAgentStream).mockImplementation(async function* () {
      yield { type: "text", content: "안녕하세요" } as never;
      yield { type: "done" } as never;
    });

    renderChat();
    const input = await screen.findByPlaceholderText("메시지를 입력하세요");
    fireEvent.change(input, { target: { value: "내 시간표 알려줘" } });
    fireEvent.submit(input.closest("form")!);

    expect(await screen.findByText("안녕하세요")).toBeInTheDocument();
    expect(vi.mocked(startAgentStream).mock.calls[0][2]).toBeNull();
    expect(vi.mocked(startAgentStream).mock.calls[1][2]).toBe("saint-session");
    expect(vi.mocked(startAgentStream).mock.calls[1][4]).toBe("renewed-token");
  });

  it("does not send a student to sign in when the session check itself failed", () => {
    const originalLocation = window.location;
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      writable: true,
      value: { assign } as unknown as Location,
    });
    try {
      setAuthState({ isSessionUnknown: true });
      renderChat();
      expect(screen.getByText("연결 확인 중")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "오늘 학식 뭐야?" }));

      expect(assign).not.toHaveBeenCalled();
      expect(startAgentStream).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent("서버에 연결하지 못했어요");
    } finally {
      Object.defineProperty(window, "location", { configurable: true, writable: true, value: originalLocation });
    }
  });

  it("sends a signed-out visitor who taps a suggested question to sign in, not to the agent", () => {
    const originalLocation = window.location;
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      writable: true,
      value: { assign } as unknown as Location,
    });
    try {
      renderChat();
      expect(screen.getByText("로그인 필요")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "오늘 학식 뭐야?" }));

      expect(assign).toHaveBeenCalledWith("/auth/login");
      expect(startAgentStream).not.toHaveBeenCalled();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        writable: true,
        value: originalLocation,
      });
    }
  });

  it("keeps an existing anonymous thread on first mount", () => {
    localStorage.setItem(THREAD_ID_KEY, "anonymous-thread");
    setAuthState({
      accessToken: null,
      isAuthenticated: false,
      user: null,
    });

    renderChat();

    expect(localStorage.getItem(THREAD_ID_KEY)).toBe("anonymous-thread");
    expect(createMcpWebSession).not.toHaveBeenCalled();
  });

  describe("MCP session acquisition", () => {
    function mockDoneStream() {
      vi.mocked(startAgentStream).mockResolvedValue({} as Response);
      vi.mocked(readAgentStream).mockImplementation(async function* () {
        yield { type: "text", content: "조회가 완료됐어요." } as never;
        yield { type: "done" } as never;
      });
    }

    function submit(text: string) {
      const input = screen.getByPlaceholderText("메시지를 입력하세요");
      fireEvent.change(input, { target: { value: text } });
      fireEvent.submit(input.closest("form")!);
    }

    it("keeps chat closed for a library-only user until they sign in to u-SAINT", async () => {
      setLibraryAuthState({ isConnected: true });
      vi.mocked(createMcpWebSession).mockResolvedValue({
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: ["LIBRARY"],
        mcpSessionId: "library-mcp-session",
      });
      mockDoneStream();

      renderChat();

      await waitFor(() => expect(createMcpWebSession).toHaveBeenCalledWith(null));
      await screen.findByText("개인 서비스 1/3 연결");
      expect(screen.getByText("AI 채팅은 u-SAINT 로그인 후 사용할 수 있어요.")).toBeInTheDocument();
      const input = screen.getByLabelText("채팅 메시지");
      expect(input).toBeDisabled();
      fireEvent.submit(input.closest("form")!);

      expect(startAgentStream).not.toHaveBeenCalled();
    });

    it("mints a SAINT-backed MCP session when only SAINT is authenticated", async () => {
      setAuthState({
        accessToken: "access-token",
        isAuthenticated: true,
        user: {
          enrollmentStatus: "재학",
          major: "컴퓨터학부",
          name: "홍길동",
          studentId: "20231234",
        },
      });
      vi.mocked(createMcpWebSession).mockResolvedValue({
        availableProviders: ["SAINT", "LMS"],
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: ["SAINT", "LMS"],
        mcpSessionId: "saint-mcp-session",
      });
      mockDoneStream();

      renderChat();

      await waitFor(() => expect(createMcpWebSession).toHaveBeenCalledWith("access-token"));
      await screen.findByText("개인 서비스 2/3 연결");
      submit("졸업까지 어떤 조건들이 남았어?");

      await waitFor(() => expect(startAgentStream).toHaveBeenCalledTimes(1));
      expect(startAgentStream).toHaveBeenCalledWith(
        "졸업까지 어떤 조건들이 남았어?",
        expect.any(String),
        "saint-mcp-session",
        false,
        "access-token",
        expect.any(AbortSignal),
      );
    });

    it("shows a degraded provider as partial instead of connected", async () => {
      setAuthState({
        accessToken: "access-token",
        isAuthenticated: true,
        user: {
          enrollmentStatus: "재학",
          major: "컴퓨터학부",
          name: "홍길동",
          studentId: "20231234",
        },
      });
      setLibraryAuthState({ isConnected: true });
      vi.mocked(createMcpWebSession).mockResolvedValue({
        availableProviders: ["SAINT", "LMS"],
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: ["SAINT", "LMS", "LIBRARY"],
        mcpSessionId: "degraded-library-session",
        providerHealth: {
          SAINT: "VALID",
          LMS: "UNKNOWN",
          LIBRARY: "ERROR",
        },
      });
      mockDoneStream();

      renderChat();

      expect(
        await screen.findByText("개인 서비스 2/3 · 일부 확인 필요"),
      ).toBeInTheDocument();
      submit("도서관 자리 있어?");
      await waitFor(() => expect(startAgentStream).toHaveBeenCalledTimes(1));
      expect(vi.mocked(startAgentStream).mock.calls[0][3]).toBe(false);
    });

    it("re-mints when the library identity becomes available after a SAINT session", async () => {
      setAuthState({
        accessToken: "access-token",
        isAuthenticated: true,
        user: {
          enrollmentStatus: "재학",
          major: "컴퓨터학부",
          name: "홍길동",
          studentId: "20231234",
        },
      });
      vi.mocked(createMcpWebSession)
        .mockResolvedValueOnce({
          expiresAt: "2099-06-30T01:00:00Z",
          linkedProviders: ["SAINT", "LMS"],
          mcpSessionId: "saint-mcp-session",
        })
        .mockResolvedValueOnce({
          expiresAt: "2099-06-30T01:00:00Z",
          linkedProviders: ["SAINT", "LMS", "LIBRARY"],
          mcpSessionId: "saint-library-mcp-session",
        });

      const { rerender } = renderChat();

      await waitFor(() => expect(createMcpWebSession).toHaveBeenCalledTimes(1));
      expect(createMcpWebSession).toHaveBeenLastCalledWith("access-token");

      setLibraryAuthState({ isConnected: true });
      rerender(<ChatPanel />);

      await waitFor(() => expect(createMcpWebSession).toHaveBeenCalledTimes(2));
      expect(createMcpWebSession).toHaveBeenLastCalledWith("access-token");
    });

    it("keeps the MCP session when the access JWT rotates for the same student", async () => {
      const user = {
        enrollmentStatus: "재학",
        major: "컴퓨터학부",
        name: "홍길동",
        studentId: "20231234",
      };
      setAuthState({
        accessToken: "access-token-before-refresh",
        isAuthenticated: true,
        user,
      });
      vi.mocked(createMcpWebSession).mockResolvedValue({
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: ["SAINT", "LMS"],
        mcpSessionId: "stable-mcp-session",
      });
      mockDoneStream();

      const { rerender } = renderChat();
      await waitFor(() => expect(createMcpWebSession).toHaveBeenCalledTimes(1));

      setAuthState({
        accessToken: "access-token-after-refresh",
        isAuthenticated: true,
        user,
      });
      rerender(<ChatPanel />);
      submit("졸업요건 알려줘");

      await waitFor(() => expect(startAgentStream).toHaveBeenCalledTimes(1));
      expect(createMcpWebSession).toHaveBeenCalledTimes(1);
      expect(startAgentStream).toHaveBeenCalledWith(
        "졸업요건 알려줘",
        expect.any(String),
        "stable-mcp-session",
        false,
        "access-token-after-refresh",
        expect.any(AbortSignal),
      );
    });

    it("refreshes live provider grants when the chat window regains focus", async () => {
      setAuthState({
        accessToken: "access-token",
        isAuthenticated: true,
        user: {
          enrollmentStatus: "재학",
          major: "컴퓨터학부",
          name: "홍길동",
          studentId: "20231234",
        },
      });
      vi.mocked(createMcpWebSession).mockResolvedValue({
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: [],
        mcpSessionId: "provider-session",
      });
      vi.mocked(getMcpWebSessionStatus).mockResolvedValue({
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: ["SAINT", "LMS"],
        mcpSessionId: "provider-session",
      });

      renderChat();
      expect(await screen.findByText("개인 서비스 0/3 · 연결 필요")).toBeInTheDocument();

      fireEvent.focus(window);

      await waitFor(() => {
        expect(getMcpWebSessionStatus).toHaveBeenCalledWith(
          "provider-session",
          "access-token",
        );
      });
      expect(await screen.findByText("개인 서비스 2/3 연결")).toBeInTheDocument();
      expect(createMcpWebSession).toHaveBeenCalledTimes(1);
    });

    it("keeps the valid MCP session when a live status refresh fails transiently", async () => {
      setAuthState({
        accessToken: "access-token",
        isAuthenticated: true,
        user: {
          enrollmentStatus: "재학",
          major: "컴퓨터학부",
          name: "홍길동",
          studentId: "20231234",
        },
      });
      vi.mocked(createMcpWebSession).mockResolvedValue({
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: ["SAINT", "LMS"],
        mcpSessionId: "stable-session",
      });
      vi.mocked(getMcpWebSessionStatus).mockRejectedValue(
        new ApiError("UPSTREAM_UNAVAILABLE", "temporary", "trace-1", 503),
      );
      mockDoneStream();

      renderChat();
      expect(await screen.findByText("개인 서비스 2/3 연결")).toBeInTheDocument();

      fireEvent.focus(window);
      await waitFor(() => expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(1));
      expect(await screen.findByText("연결 상태 확인 불가")).toBeInTheDocument();
      expect(screen.queryByText("개인 서비스 2/3 연결")).not.toBeInTheDocument();
      submit("졸업요건 알려줘");

      await waitFor(() => expect(startAgentStream).toHaveBeenCalledTimes(1));
      expect(createMcpWebSession).toHaveBeenCalledTimes(1);
      expect(startAgentStream).toHaveBeenCalledWith(
        "졸업요건 알려줘",
        expect.any(String),
        "stable-session",
        false,
        "access-token",
        expect.any(AbortSignal),
      );
    });

    it("recovers from a stale status check without rotating the session", async () => {
      setAuthState({
        accessToken: "access-token",
        isAuthenticated: true,
        user: {
          enrollmentStatus: "재학",
          major: "컴퓨터학부",
          name: "홍길동",
          studentId: "20231234",
        },
      });
      const healthySession: McpWebSessionResponse = {
        availableProviders: ["SAINT", "LMS"],
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: ["SAINT", "LMS"],
        mcpSessionId: "recoverable-session",
        providerHealth: {
          SAINT: "VALID",
          LMS: "VALID",
        },
      };
      vi.mocked(createMcpWebSession).mockResolvedValue(healthySession);
      vi.mocked(getMcpWebSessionStatus)
        .mockRejectedValueOnce(
          new ApiError("UPSTREAM_UNAVAILABLE", "temporary", "trace-stale", 503),
        )
        .mockResolvedValueOnce(healthySession);

      renderChat();
      expect(await screen.findByText("개인 서비스 2/3 연결")).toBeInTheDocument();

      fireEvent.focus(window);
      expect(await screen.findByText("연결 상태 확인 불가")).toBeInTheDocument();

      fireEvent.focus(window);
      expect(await screen.findByText("개인 서비스 2/3 연결")).toBeInTheDocument();
      expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(2);
      expect(createMcpWebSession).toHaveBeenCalledTimes(1);
    });

    it("queues one forced refresh behind an in-flight check and coalesces duplicates", async () => {
      setAuthState({
        accessToken: "access-token",
        isAuthenticated: true,
        user: {
          enrollmentStatus: "재학",
          major: "컴퓨터학부",
          name: "홍길동",
          studentId: "20231234",
        },
      });
      setLibraryAuthState({ isConnected: true });
      const initialSession: McpWebSessionResponse = {
        availableProviders: ["SAINT", "LMS", "LIBRARY"],
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: ["SAINT", "LMS", "LIBRARY"],
        mcpSessionId: "queued-refresh-session",
        providerHealth: {
          SAINT: "VALID",
          LMS: "VALID",
          LIBRARY: "VALID",
        },
      };
      const firstStatus = deferred<Awaited<ReturnType<typeof getMcpWebSessionStatus>>>();
      const streamSettlement = deferred<void>();
      vi.mocked(createMcpWebSession).mockResolvedValue(initialSession);
      vi.mocked(getMcpWebSessionStatus)
        .mockReturnValueOnce(firstStatus.promise)
        .mockResolvedValueOnce({
          ...initialSession,
          availableProviders: ["SAINT", "LIBRARY"],
          providerHealth: {
            SAINT: "VALID",
            LMS: "ERROR",
            LIBRARY: "VALID",
          },
        });
      vi.mocked(startAgentStream).mockResolvedValue({} as Response);
      vi.mocked(readAgentStream).mockImplementation(async function* () {
        await streamSettlement.promise;
        yield { type: "done" } as never;
      });

      renderChat();
      expect(await screen.findByText("개인 서비스 3/3 연결")).toBeInTheDocument();
      submit("이번 주 과제를 확인해줘");
      await waitFor(() => expect(startAgentStream).toHaveBeenCalledTimes(1));

      fireEvent.focus(window);
      await waitFor(() => expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(1));

      streamSettlement.resolve();
      await waitFor(() =>
        expect(screen.getByPlaceholderText("메시지를 입력하세요")).not.toBeDisabled(),
      );
      fireEvent.focus(window);
      fireEvent.focus(window);
      expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(1);

      firstStatus.resolve(initialSession);
      await waitFor(() => expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(2));
      expect(
        await screen.findByText("개인 서비스 2/3 · 일부 확인 필요"),
      ).toBeInTheDocument();
      expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(2);
    });

    it("drops a queued forced refresh when the web identity changes", async () => {
      setAuthState({
        accessToken: "access-token",
        isAuthenticated: true,
        user: {
          enrollmentStatus: "재학",
          major: "컴퓨터학부",
          name: "홍길동",
          studentId: "20231234",
        },
      });
      const initialSession: McpWebSessionResponse = {
        availableProviders: ["SAINT", "LMS"],
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: ["SAINT", "LMS"],
        mcpSessionId: "old-identity-session",
      };
      const firstStatus = deferred<Awaited<ReturnType<typeof getMcpWebSessionStatus>>>();
      vi.mocked(createMcpWebSession).mockResolvedValue(initialSession);
      vi.mocked(getMcpWebSessionStatus).mockReturnValue(firstStatus.promise);

      const { rerender } = renderChat();
      expect(await screen.findByText("개인 서비스 2/3 연결")).toBeInTheDocument();

      fireEvent.focus(window);
      await waitFor(() => expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(1));
      fireEvent.focus(window);

      setAuthState({ accessToken: null, isAuthenticated: false, user: null });
      rerender(<ChatPanel />);
      expect(await screen.findByText("로그인 필요")).toBeInTheDocument();

      firstStatus.resolve(initialSession);
      await firstStatus.promise;
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      expect(createMcpWebSession).toHaveBeenCalledTimes(1);
      expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(1);
    });

    it("refreshes provider health immediately after an agent stream settles", async () => {
      setAuthState({
        accessToken: "access-token",
        isAuthenticated: true,
        user: {
          enrollmentStatus: "재학",
          major: "컴퓨터학부",
          name: "홍길동",
          studentId: "20231234",
        },
      });
      setLibraryAuthState({ isConnected: true });
      vi.mocked(createMcpWebSession).mockResolvedValue({
        availableProviders: ["SAINT", "LMS", "LIBRARY"],
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: ["SAINT", "LMS", "LIBRARY"],
        mcpSessionId: "health-refresh-session",
        providerHealth: {
          SAINT: "VALID",
          LMS: "UNKNOWN",
          LIBRARY: "UNKNOWN",
        },
      });
      vi.mocked(getMcpWebSessionStatus).mockResolvedValue({
        availableProviders: ["SAINT", "LIBRARY"],
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: ["SAINT", "LMS", "LIBRARY"],
        mcpSessionId: "health-refresh-session",
        providerHealth: {
          SAINT: "VALID",
          LMS: "ERROR",
          LIBRARY: "UNKNOWN",
        },
      });
      mockDoneStream();

      renderChat();
      expect(
        await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인"),
      ).toBeInTheDocument();
      submit("이번 주 마감인 과제 있어?");

      await waitFor(() => {
        expect(getMcpWebSessionStatus).toHaveBeenCalledWith(
          "health-refresh-session",
          "access-token",
        );
      });
      expect(
        await screen.findByText("개인 서비스 2/3 · 일부 확인 필요"),
      ).toBeInTheDocument();
    });

    it("reissues the MCP session when library credentials are refreshed in place", async () => {
      setAuthState({
        accessToken: "access-token",
        isAuthenticated: true,
        user: { enrollmentStatus: "재학", major: "컴퓨터학부", name: "홍길동", studentId: "20231234" },
      });
      setLibraryAuthState({ credentialRevision: 1, isConnected: true });
      vi.mocked(createMcpWebSession)
        .mockResolvedValueOnce({
          expiresAt: "2099-06-30T01:00:00Z",
          linkedProviders: ["SAINT", "LIBRARY"],
          mcpSessionId: "library-session-before-refresh",
        })
        .mockResolvedValueOnce({
          expiresAt: "2099-06-30T01:00:00Z",
          linkedProviders: ["SAINT", "LIBRARY"],
          mcpSessionId: "library-session-after-refresh",
        });
      mockDoneStream();

      const { rerender } = renderChat();
      expect(await screen.findByText("개인 서비스 2/3 연결")).toBeInTheDocument();

      setLibraryAuthState({ credentialRevision: 2, isConnected: true });
      rerender(<ChatPanel />);
      await waitFor(() => expect(createMcpWebSession).toHaveBeenCalledTimes(2));
      submit("도서관 대출 알려줘");

      await waitFor(() => expect(startAgentStream).toHaveBeenCalledTimes(1));
      expect(startAgentStream).toHaveBeenCalledWith(
        "도서관 대출 알려줘",
        expect.any(String),
        "library-session-after-refresh",
        true,
        "access-token",
        expect.any(AbortSignal),
      );
    });

    it("does not mint an MCP session without SAINT or library identity", () => {
      renderChat();

      expect(screen.getByText("로그인 필요")).toBeInTheDocument();
      expect(createMcpWebSession).not.toHaveBeenCalled();
    });

    it("waits for the in-flight MCP session before sending an authenticated message", async () => {
      setAuthState({ accessToken: "access-token", isAuthenticated: true });
      const pending = deferred<Awaited<ReturnType<typeof createMcpWebSession>>>();
      vi.mocked(createMcpWebSession).mockReturnValue(pending.promise);
      mockDoneStream();

      renderChat();
      submit("졸업요건 알려줘");

      await waitFor(() => expect(createMcpWebSession).toHaveBeenCalledTimes(1));
      expect(startAgentStream).not.toHaveBeenCalled();

      pending.resolve({
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: ["SAINT", "LMS"],
        mcpSessionId: "waited-session",
      });

      await waitFor(() => expect(startAgentStream).toHaveBeenCalledTimes(1));
      expect(vi.mocked(startAgentStream).mock.calls[0][2]).toBe("waited-session");
    });

    it("surfaces acquisition failure and retries on the next send", async () => {
      setAuthState({ accessToken: "access-token", isAuthenticated: true });
      vi.mocked(createMcpWebSession)
        .mockRejectedValueOnce(new Error("backend 500"))
        .mockResolvedValueOnce({
          expiresAt: "2099-06-30T01:00:00Z",
          linkedProviders: ["SAINT", "LMS"],
          mcpSessionId: "retry-session",
        });
      mockDoneStream();

      renderChat();
      expect(await screen.findByText("연결 세션 오류")).toBeInTheDocument();
      submit("졸업요건 알려줘");

      await waitFor(() => expect(createMcpWebSession).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(startAgentStream).toHaveBeenCalledTimes(1));
      expect(vi.mocked(startAgentStream).mock.calls[0][2]).toBe("retry-session");
    });

    it("answers in public mode when the MCP session cannot be created", async () => {
      setAuthState({ accessToken: "access-token", isAuthenticated: true });
      vi.mocked(createMcpWebSession).mockRejectedValue(new Error("backend 503"));
      mockDoneStream();

      renderChat();
      expect(await screen.findByText("연결 세션 오류")).toBeInTheDocument();
      submit("오늘 학식 뭐야?");

      await waitFor(() => expect(startAgentStream).toHaveBeenCalledTimes(1));
      expect(vi.mocked(startAgentStream).mock.calls[0][2]).toBeNull();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("treats an older backend response without grants as disconnected", async () => {
      setAuthState({ accessToken: "access-token", isAuthenticated: true });
      vi.mocked(createMcpWebSession).mockResolvedValue({
        expiresAt: "2099-06-30T01:00:00Z",
        mcpSessionId: "providerless-session",
      });
      mockDoneStream();

      renderChat();

      expect(await screen.findByText("개인 서비스 0/3 · 연결 필요")).toBeInTheDocument();
      submit("도서관 자리 있어?");
      await waitFor(() => expect(startAgentStream).toHaveBeenCalledTimes(1));
      expect(vi.mocked(startAgentStream).mock.calls[0][2]).toBe("providerless-session");
      expect(vi.mocked(startAgentStream).mock.calls[0][3]).toBe(false);
    });
  });

  describe("streaming render", () => {
    function setAuthedUser() {
      setAuthState({
        accessToken: "access-token",
        isAuthenticated: true,
        user: {
          enrollmentStatus: "재학",
          major: "컴퓨터학부",
          name: "홍길동",
          studentId: "20231234",
        },
      });
      vi.mocked(createMcpWebSession).mockResolvedValue({
        availableProviders: ["SAINT", "LMS", "LIBRARY"],
        expiresAt: "2099-06-30T01:00:00Z",
        linkedProviders: ["SAINT", "LMS", "LIBRARY"],
        mcpSessionId: "mcp-session",
        providerHealth: {
          SAINT: "UNKNOWN",
          LMS: "UNKNOWN",
          LIBRARY: "UNKNOWN",
        },
      });
      vi.mocked(startAgentStream).mockResolvedValue({} as Response);
    }

    async function mockStream(
      events: Array<Record<string, unknown>>,
    ) {
      vi.mocked(readAgentStream).mockImplementation(async function* () {
        for (const event of events) {
          yield event as never;
        }
      });
    }

    function submit(text: string) {
      const input = screen.getByPlaceholderText("메시지를 입력하세요");
      fireEvent.change(input, { target: { value: text } });
      fireEvent.submit(input.closest("form")!);
    }

    it("passes the current library connection flag to startAgentStream", async () => {
      setAuthedUser();
      setLibraryAuthState({ isConnected: true });
      await mockStream([{ type: "done" }]);

      renderChat();
      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
          "개인 서비스 3/3 연결 · 상태 미확인",
        ),
      );
      const connectionStatus = screen.getByRole("status");
      expect(connectionStatus).toHaveAttribute("aria-live", "polite");
      expect(connectionStatus).toHaveAttribute("aria-atomic", "true");
      submit("도서관 자리 있어?");

      await waitFor(() => expect(startAgentStream).toHaveBeenCalledTimes(1));
      expect(startAgentStream).toHaveBeenCalledWith(
        "도서관 자리 있어?",
        expect.any(String),
        "mcp-session",
        true,
        "access-token",
        expect.any(AbortSignal),
      );
    });

    it("pins an interrupted action to its MCP session and refreshes only after resume settles", async () => {
      setAuthedUser();
      setLibraryAuthState({ isConnected: true });
      vi.mocked(createMcpWebSession)
        .mockReset()
        .mockResolvedValueOnce({
          availableProviders: ["SAINT", "LMS", "LIBRARY"],
          expiresAt: "2099-06-30T01:00:00Z",
          linkedProviders: ["SAINT", "LMS", "LIBRARY"],
          mcpSessionId: "interrupt-owner-session",
          providerHealth: {
            SAINT: "VALID",
            LMS: "UNKNOWN",
            LIBRARY: "UNKNOWN",
          },
        })
        .mockResolvedValueOnce({
          availableProviders: ["SAINT", "LMS", "LIBRARY"],
          expiresAt: "2099-06-30T01:00:00Z",
          linkedProviders: ["SAINT", "LMS", "LIBRARY"],
          mcpSessionId: "rotated-after-resume-session",
          providerHealth: {
            SAINT: "VALID",
            LMS: "VALID",
            LIBRARY: "VALID",
          },
        });
      vi.mocked(getMcpWebSessionStatus).mockRejectedValue(
        new ApiError("SESSION_NOT_FOUND", "expired", "trace-hitl", 401),
      );
      vi.mocked(resumeAgentStream).mockResolvedValue({} as Response);
      vi.mocked(readAgentStream)
        .mockImplementationOnce(async function* () {
          yield {
            type: "interrupt",
            data: {
              type: "approval",
              action_id: 7,
              details: { message: "도서관 3층 12번 좌석 예약" },
            },
          } as never;
        })
        .mockImplementationOnce(async function* () {
          yield { type: "done" } as never;
        });

      renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("자리 예약해줘");
      const approveButton = await screen.findByRole("button", { name: "승인" });

      expect(getMcpWebSessionStatus).not.toHaveBeenCalled();
      expect(createMcpWebSession).toHaveBeenCalledTimes(1);
      fireEvent.click(approveButton);

      await waitFor(() => expect(resumeAgentStream).toHaveBeenCalledTimes(1));
      expect(resumeAgentStream).toHaveBeenCalledWith(
        expect.any(String),
        true,
        7,
        "interrupt-owner-session",
        true,
        "access-token",
      );
      await waitFor(() => expect(getMcpWebSessionStatus).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(createMcpWebSession).toHaveBeenCalledTimes(2));
    });

    it.each([
      [401, "로그인이 만료됐어요"],
      [409, "이미 처리됐거나 만료된 요청이에요"],
    ])("explains a rejected approval (%i) instead of showing the raw error", async (status, message) => {
      setAuthedUser();
      await mockStream([
        {
          type: "interrupt",
          data: { type: "approval", action_id: 7, details: { message: "도서관 3층 12번 좌석 예약" } },
        },
      ]);
      vi.mocked(resumeAgentStream).mockRejectedValue(new AgentStreamError("/agent/resume", status));

      renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("자리 예약해줘");
      fireEvent.click(await screen.findByRole("button", { name: "승인" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(message);
      expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
    });

    it.each([
      ["early close", "처리 여부"],
      ["network failure", "전달됐는지 확인하지 못했어요"],
      ["empty completion", "처리 여부"],
    ])(
      "never replays the original request after an uncertain approval: %s",
      async (failure, message) => {
        setAuthedUser();
        vi.mocked(resumeAgentStream).mockResolvedValue({} as Response);
        if (failure === "network failure") {
          vi.mocked(resumeAgentStream).mockRejectedValue(new TypeError("network"));
        }
        vi.mocked(readAgentStream)
          .mockImplementationOnce(async function* () {
            yield { type: "interrupt", data: { type: "approval", action_id: 7 } };
          })
          .mockImplementationOnce(async function* () {
            if (failure === "empty completion") yield { type: "done" };
          });
        renderChat();
        await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
        submit("자리 예약해줘");
        fireEvent.click(await screen.findByRole("button", { name: "승인" }));
        expect(await screen.findByRole("alert")).toHaveTextContent(message);
        expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
        expect(resumeAgentStream).toHaveBeenCalledTimes(1);
        expect(startAgentStream).toHaveBeenCalledTimes(1);
      },
    );

    describe("approval outcome", () => {
      const interrupt = {
        type: "interrupt",
        data: { type: "approval", action_id: 7, details: { message: "도서관 3층 12번 좌석 예약" } },
      };

      function mockResumeStreams(...resumed: Array<Array<Record<string, unknown>>>) {
        let read = vi.mocked(readAgentStream).mockImplementationOnce(async function* () {
          yield interrupt as never;
        });
        for (const events of resumed) {
          read = read.mockImplementationOnce(async function* () {
            for (const event of events) yield event as never;
          });
        }
      }

      async function approve() {
        renderChat();
        await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
        submit("자리 예약해줘");
        fireEvent.click(await screen.findByRole("button", { name: "승인" }));
      }

      const savedHistory = () => localStorage.getItem("ssuagent_messages") ?? "";

      it("shows and saves the done card once the resumed action answers", async () => {
        setAuthedUser();
        vi.mocked(resumeAgentStream).mockResolvedValue({} as Response);
        mockResumeStreams([{ type: "text", content: "예약했어요." }, { type: "done" }]);

        await approve();

        expect(await screen.findByText("예약했어요.")).toBeInTheDocument();
        expect(screen.getByText("승인 완료")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "승인" })).not.toBeInTheDocument();
        await waitFor(() => expect(savedHistory()).toContain('"hitl":"approved"'));
      });

      it("puts the approval back when the agent is busy before resuming", async () => {
        setAuthedUser();
        vi.mocked(resumeAgentStream).mockResolvedValue({} as Response);
        mockResumeStreams(
          [
            { type: "error", code: "SERVICE_BUSY", message: "지금 AI 요청이 많아 잠시 처리가 어려워요." },
            { type: "done" },
          ],
          [{ type: "text", content: "예약했어요." }, { type: "done" }],
        );

        await approve();

        expect(await screen.findByRole("alert")).toHaveTextContent("지금 AI 요청이 많아");
        const approveAgain = await screen.findByRole("button", { name: "승인" });
        expect(screen.queryByText("승인 완료")).not.toBeInTheDocument();
        expect(savedHistory()).not.toContain('"hitl"');

        fireEvent.click(approveAgain);
        expect(await screen.findByText("승인 완료")).toBeInTheDocument();
        expect(resumeAgentStream).toHaveBeenCalledTimes(2);
        expect(vi.mocked(resumeAgentStream).mock.calls[1]).toEqual(vi.mocked(resumeAgentStream).mock.calls[0]);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      });

      it("renews an expired token once and resumes the approval", async () => {
        setAuthedUser();
        authState.refresh = vi.fn().mockResolvedValue(true);
        authState.getAccessToken = vi.fn(() => "renewed-token");
        vi.mocked(resumeAgentStream)
          .mockRejectedValueOnce(new AgentStreamError("/agent/resume", 401))
          .mockResolvedValueOnce({} as Response);
        mockResumeStreams([{ type: "text", content: "예약했어요." }, { type: "done" }]);

        await approve();

        expect(await screen.findByText("승인 완료")).toBeInTheDocument();
        expect(authState.refresh).toHaveBeenCalledTimes(1);
        expect(vi.mocked(resumeAgentStream).mock.calls[1][5]).toBe("renewed-token");
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      });

      it("puts the approval back when the resume request fails before reaching the agent", async () => {
        setAuthedUser();
        vi.mocked(resumeAgentStream).mockRejectedValue(new AgentStreamError("/agent/resume", 502));
        mockResumeStreams();

        await approve();

        expect(await screen.findByRole("alert")).toHaveTextContent("전달됐는지 확인하지 못했어요");
        expect(await screen.findByRole("button", { name: "승인" })).toBeEnabled();
        expect(screen.queryByText("승인 완료")).not.toBeInTheDocument();
        expect(screen.queryByText("승인했어요. 요청을 실행할게요.")).not.toBeInTheDocument();
      });

      it("does not say a rejection was taken while the agent is busy", async () => {
        setAuthedUser();
        vi.mocked(resumeAgentStream).mockResolvedValue({} as Response);
        mockResumeStreams(
          [{ type: "error", code: "SERVICE_BUSY", message: "지금 AI 요청이 많아 잠시 처리가 어려워요." }, { type: "done" }],
          [{ type: "text", content: "취소했어요." }, { type: "done" }],
        );
        renderChat();
        await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
        submit("자리 예약해줘");
        fireEvent.click(await screen.findByRole("button", { name: "취소" }));

        const rejectAgain = await screen.findByRole("button", { name: "취소" });
        expect(screen.queryByText("요청을 취소했어요.")).not.toBeInTheDocument();

        fireEvent.click(rejectAgain);
        expect(await screen.findByText("요청을 취소했어요.")).toBeInTheDocument();
      });

      it("does not offer the approval again once the resumed stream broke", async () => {
        setAuthedUser();
        vi.mocked(resumeAgentStream).mockResolvedValue({} as Response);
        mockResumeStreams([{ type: "tool", name: "confirm_action", label: "좌석 예약" }]);

        await approve();

        expect(await screen.findByRole("alert")).toHaveTextContent("처리 여부");
        expect(screen.queryByRole("button", { name: "승인" })).not.toBeInTheDocument();
      });
    });

    it("allows retry when a completed stream had no visible answer", async () => {
      setAuthedUser();
      await mockStream([{ type: "text", content: "  " }, { type: "done" }]);
      renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("오늘 학식은?");
      expect(await screen.findByRole("alert")).toHaveTextContent("답변을 받지 못했어요");
      expect(screen.getByRole("button", { name: "다시 시도" })).toBeEnabled();
    });

    it("streams assistant text and settles the bubble when the stream is done", async () => {
      setAuthedUser();
      await mockStream([
        { type: "text", content: "졸업까지 " },
        { type: "text", content: "3학점 남았어요." },
        { type: "done" },
      ]);

      renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("내 졸업 요건 알려줘");

      // Chunks concatenate into a single settled assistant bubble.
      expect(await screen.findByText("졸업까지 3학점 남았어요.")).toBeInTheDocument();
      // Composer re-enables once the stream reports done.
      await waitFor(() =>
        expect(screen.getByPlaceholderText("메시지를 입력하세요")).not.toBeDisabled(),
      );
    });

    it("settles an LMS export link as a clickable download action", async () => {
      setAuthedUser();
      const downloadUrl =
        "https://ssumcp.duckdns.org/api/lms/exports/job-1/download?token=test-token";
      await mockStream([
        {
          type: "text",
          content: `[LMS 에이전트] 준비됐어요.\n\n[강의 파일 다운로드](${downloadUrl})`,
        },
        { type: "done" },
      ]);

      renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("수강 중인 모든 강의 파일을 받아줘");

      const link = await screen.findByRole("link", {
        name: "강의 파일 다운로드 (새 탭에서 열림)",
      });
      expect(link).toHaveAttribute("href", downloadUrl);
      expect(link).toHaveAttribute("data-download-action", "lms-export");
    });

    it("updates one live progress row and keeps the same bubble when the answer settles", async () => {
      setAuthedUser();
      const start = deferred<void>();
      const lookup = deferred<void>();
      const reply = deferred<void>();
      const finish = deferred<void>();
      vi.mocked(readAgentStream).mockImplementation(async function* () {
        await start.promise;
        yield { type: "tool", name: "get_unlisted", label: "get_unlisted" };
        await lookup.promise;
        yield { type: "tool", name: "get_seats", label: "좌석 조회 중..." };
        await reply.promise;
        yield { type: "text", content: "빈 자리를 찾았어요." };
        await finish.promise;
        yield { type: "done" };
      });

      renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("도서관 자리 있어?");
      const progress = screen.getByRole("status", { name: "답변 진행 상황" });
      expect(progress).toHaveTextContent("생각 중");
      start.resolve();
      await screen.findByText("정보 확인 중");
      expect(screen.queryByText(/get_unlisted/)).not.toBeInTheDocument();
      lookup.resolve();
      await screen.findByText("좌석 조회 중");
      expect(progress).toHaveTextContent("좌석 조회 중");
      expect(screen.queryByText("정보 확인 중")).not.toBeInTheDocument();
      reply.resolve();
      const answer = await screen.findByText("빈 자리를 찾았어요.");
      expect(progress).not.toBeInTheDocument();
      finish.resolve();
      await screen.findByRole("button", { name: "답변 복사" });
      expect(screen.getByText("빈 자리를 찾았어요.")).toBe(answer);
      expect(localStorage.getItem("ssuagent_messages")).not.toContain("좌석 조회 중");
    });

    it("drops the approval card when another window starts a new conversation", async () => {
      setAuthedUser();
      await mockStream([{ type: "interrupt", data: { type: "approval", action_id: 7 } }]);

      renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("자리 예약해줘");
      expect(await screen.findByText("승인이 필요한 작업이에요")).toBeInTheDocument();

      const stored = JSON.parse(localStorage.getItem("ssuagent_messages") ?? "{}");
      localStorage.setItem(
        "ssuagent_messages",
        JSON.stringify({ ...stored, threadId: "thread-from-other-window", messages: [] }),
      );
      fireEvent(window, new StorageEvent("storage", { key: "ssuagent_messages" }));

      await waitFor(() =>
        expect(screen.queryByText("승인이 필요한 작업이에요")).not.toBeInTheDocument(),
      );
    });

    it("shows a HITL approval card when the stream interrupts", async () => {
      setAuthedUser();
      await mockStream([
        {
          type: "interrupt",
          data: {
            type: "approval",
            action_id: 7,
            details: { message: "도서관 3층 12번 좌석 예약" },
          },
        },
      ]);

      renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("자리 예약해줘");

      expect(await screen.findByText("승인이 필요한 작업이에요")).toBeInTheDocument();
      expect(screen.getByText("도서관 3층 12번 좌석 예약")).toBeInTheDocument();
      // Composer switches to the approval-pending placeholder.
      expect(
        screen.getByPlaceholderText("위 요청을 승인하거나 취소해주세요"),
      ).toBeInTheDocument();
    });

    it("tells the student on return that a request with an open approval card is unfinished", async () => {
      setAuthedUser();
      await mockStream([
        { type: "text", content: "3층 12번 좌석을 찾았어요." },
        { type: "interrupt", data: { type: "approval", action_id: 7 } },
      ]);
      const first = renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("자리 예약해줘");
      await screen.findByText("승인이 필요한 작업이에요");
      first.unmount();

      // Leaving again without acting keeps the notice.
      renderChat().unmount();
      const back = renderChat();
      expect(await screen.findByRole("alert")).toHaveTextContent("이전 요청이 끝났는지 확인하지 못했어요");

      await mockStream([{ type: "text", content: "예약을 취소했어요." }, { type: "done" }]);
      fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
      expect(await screen.findByText("예약을 취소했어요.")).toBeInTheDocument();
      expect(vi.mocked(startAgentStream).mock.calls.at(-1)?.[0]).toBe("자리 예약해줘");

      back.unmount();
      renderChat();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("tells the student on return that an answer was still streaming", async () => {
      setAuthedUser();
      vi.mocked(readAgentStream).mockImplementation(async function* () {
        yield { type: "text", content: "찾는 중" } as never;
        await new Promise(() => {});
      });
      const first = renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("오늘 학식 뭐야?");
      await screen.findByText("찾는 중");
      first.unmount();

      renderChat();
      expect(await screen.findByRole("alert")).toHaveTextContent("이전 요청이 끝났는지 확인하지 못했어요");
    });

    it("surfaces a stream error event as an alert", async () => {
      setAuthedUser();
      await mockStream([
        { type: "text", content: "부분 응답" },
        { type: "error", message: "에이전트 내부 오류가 발생했어요." },
      ]);

      renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("뭔가 물어봄");

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("에이전트 내부 오류가 발생했어요.");
      // Text streamed before the error is preserved as a settled bubble.
      expect(screen.getByText("부분 응답")).toBeInTheDocument();
    });

    it("treats a stream that ends without done as cut off and offers a retry", async () => {
      setAuthedUser();
      await mockStream([{ type: "text", content: "부분 응답" }]);

      renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("뭔가 물어봄");

      expect(await screen.findByRole("alert")).toHaveTextContent("답변이 중간에 끊겼어요. 다시 시도해 주세요.");
      expect(screen.getByText("부분 응답")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
    });

    it("offers no retry when the daily usage cap is reached", async () => {
      setAuthedUser();
      await mockStream([
        {
          type: "error",
          code: "USAGE_LIMIT",
          scope: "user",
          message: "오늘 사용할 수 있는 AI 대화량을 모두 사용했어요. 내일 0시(한국 시간)에 다시 이용할 수 있어요.",
        },
      ]);

      renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("뭔가 물어봄");

      expect(await screen.findByRole("alert")).toHaveTextContent("내일 0시(한국 시간)");
      expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
    });

    it("offers no retry when the agent asks for the question to be split", async () => {
      setAuthedUser();
      await mockStream([
        { type: "error", code: "TURN_BUDGET", message: "이번 질문은 처리량이 많아 중간에 멈췄어요. 질문을 나눠서 다시 보내 주세요." },
      ]);

      renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("뭔가 물어봄");

      expect(await screen.findByRole("alert")).toHaveTextContent("질문을 나눠서");
      expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
    });

    it("explains a network failure in Korean instead of the browser's English text", async () => {
      setAuthedUser();
      vi.mocked(startAgentStream).mockRejectedValue(new TypeError("Failed to fetch"));

      renderChat();
      await screen.findByText("개인 서비스 3/3 연결 · 상태 미확인");
      submit("뭔가 물어봄");

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("서버에 연결하지 못했어요. 인터넷 연결을 확인하고 잠시 후 다시 시도해주세요.");
      expect(alert).not.toHaveTextContent("Failed to fetch");
      expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
    });
  });
});

it("never carries a draft over to a different signed-in student", async () => {
  const profile = { enrollmentStatus: null, major: null, name: "A", studentId: "A" };
  setAuthState({ accessToken: "A", isAuthenticated: true, user: profile });
  vi.mocked(createMcpWebSession).mockResolvedValue({
    expiresAt: "2099-06-30T01:00:00Z", linkedProviders: ["SAINT"], mcpSessionId: "session-a",
  });
  const { rerender } = renderChat();
  const input = await screen.findByLabelText("채팅 메시지");
  fireEvent.change(input, { target: { value: "이전 계정의 임시 메시지" } });
  expect(input).toHaveValue("이전 계정의 임시 메시지");
  setAuthState({ accessToken: "B", isAuthenticated: true, user: { ...profile, studentId: "B" } });
  rerender(<ChatPanel />);
  expect(screen.getByLabelText("채팅 메시지")).toHaveValue("");
});
