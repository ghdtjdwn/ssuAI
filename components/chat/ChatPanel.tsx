"use client";

import { ArrowDown, Bot, Loader2, RotateCcw, Send, Sparkles, Square, SquarePen } from "lucide-react";
import Link from "next/link";
import {
  FormEvent,
  KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useCallback,
  useSyncExternalStore,
} from "react";

import { followUpSuggestions } from "@/components/chat/followUps";
import { HitlCard, HitlDoneCard, formatHitlSummary } from "@/components/chat/HitlCard";
import { MessageBubble, type ChatMessageRole } from "@/components/chat/MessageBubble";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useConnections } from "@/components/shell/useConnections";
import { useMcpSession, type McpSession } from "@/contexts/McpSessionContext";
import { SaintLoginButton } from "@/components/auth/SaintLoginButton";
import { useSaintAuth } from "@/hooks/useSaintAuth";
import { SAINT_LOGIN_URL } from "@/lib/api/auth";
import {
  AgentStreamError,
  deleteAgentThread,
  startAgentStream,
  resumeAgentStream,
  readAgentStream,
  type AgentEvent,
  type InterruptData,
} from "@/lib/api/agent";
import {
  AGENT_MESSAGES_KEY,
  clearAgentThread,
  getOrCreateAgentThreadId,
  isAgentThreadUnfinished,
  loadAgentHistory,
  saveAgentHistory,
  saveUnfinishedAgentThread,
} from "@/lib/agentThread";
import { isProviderUsable } from "@/lib/mcpConnections";
import { cn, safeRandomId } from "@/lib/utils";

const MAX_MESSAGE_LENGTH = 1000;
const MAX_INPUT_HEIGHT_PX = 128; // matches max-h-32 on the composer textarea

const SAMPLE_PROMPTS = [
  "도서관 5층 빈 자리 있어?",
  "오늘 학식 뭐야?",
  "졸업까지 어떤 조건들이 남았어?",
  "이번 주 마감인 과제 있어?",
];

// ssuAgent sub-agent node names, shown to people by what they handle.
const AGENT_LABELS: Record<string, string> = {
  library: "도서관",
  academic: "학사",
  lms: "LMS",
};

type MessageRole = ChatMessageRole;

interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  isStatus?: boolean; // stop notice or a progress line from an older saved conversation
  hitl?: "approved"; // approved HITL request kept in the thread as a done card
}

const subscribeNever = () => () => {};

// Distance from the bottom within which new tokens keep the thread pinned to the latest message.
const STICK_TO_BOTTOM_PX = 80;

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

const LOGIN_EXPIRED_MESSAGE = "로그인이 만료됐어요. u-SAINT에 다시 로그인한 뒤 이용해 주세요.";
const UNKNOWN_ACTION_RESULT = "처리 여부를 확인하지 못했어요. 다시 요청하기 전에 해당 서비스에서 결과를 확인해 주세요.";
const UNSENT_DECISION = "요청이 전달됐는지 확인하지 못했어요. 해당 서비스에서 결과를 확인하고, 처리되지 않았으면 다시 눌러 주세요.";
const STREAM_CUT_MESSAGE = "답변이 중간에 끊겼어요. 다시 시도해 주세요.";
// Same wording as ErrorState's NETWORK_ERROR; the browser's own text ("Failed to fetch") is English.
const NETWORK_ERROR_MESSAGE = "서버에 연결하지 못했어요. 인터넷 연결을 확인하고 잠시 후 다시 시도해주세요.";
// Shown on return to a conversation left mid-answer or with an approval card open. The action may
// have been approved just before leaving, so this does not claim that it failed.
const UNFINISHED_REQUEST = {
  message: "이전 요청이 끝났는지 확인하지 못했어요. 결과를 확인하고, 처리되지 않았으면 다시 시도해 주세요.",
  retryable: true,
};

interface ChatPanelProps {
  /** "page" fills the /chat route; "widget" sits in the floating window, which shows its own title. */
  variant?: "page" | "widget";
}

export function ChatPanel(props: ChatPanelProps = {}) {
  const { isAuthenticated, user } = useSaintAuth();
  const wasAuthenticated = useRef(isAuthenticated);
  useEffect(() => {
    if (wasAuthenticated.current && !isAuthenticated) {
      clearAgentThread();
      getOrCreateAgentThreadId();
    }
    wasAuthenticated.current = isAuthenticated;
  }, [isAuthenticated]);
  // Rotate the whole panel on account changes, not on JWT renewal. Late frames
  // from the old request must never populate the new owner's draft or approval.
  return <ChatSession key={isAuthenticated ? user?.studentId : null} {...props} />;
}

function ChatSession({ variant = "page" }: ChatPanelProps) {
  const { accessToken, isAuthenticated, isLoading, isSessionUnknown, user, refresh, getAccessToken } =
    useSaintAuth();
  const owner = isAuthenticated ? (user?.studentId ?? null) : null;
  const {
    session: mcpSession,
    status: mcpStatus,
    ensureSession,
    refreshSession,
  } = useMcpSession();
  const connections = useConnections();
  const mcpSessionId = mcpSession?.mcpSessionId ?? null;

  const [threadId, setThreadId] = useState<string>(getOrCreateAgentThreadId);

  // Saved conversation (localStorage). It is shown only to the account that wrote it.
  const [historyOwner, setHistoryOwner] = useState<string | null>(() => {
    const stored = loadAgentHistory<ChatMessage>();
    return stored?.threadId === getOrCreateAgentThreadId() ? stored.owner : null;
  });
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const stored = loadAgentHistory<ChatMessage>();
    return stored?.threadId === getOrCreateAgentThreadId() ? stored.messages : [];
  });
  const [progress, setProgress] = useState("생각 중");
  const [draft, setDraft] = useState<ChatMessage | null>(null);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [pendingInterrupt, setPendingInterrupt] = useState<InterruptData | null>(null);
  const { toast } = useToast();
  const [error, setError] = useState<{ message: string; retryable: boolean } | null>(() =>
    isAgentThreadUnfinished(threadId) ? UNFINISHED_REQUEST : null,
  );
  const [isResumingHitl, setIsResumingHitl] = useState(false);

  const draftRef = useRef<ChatMessage | null>(null);
  const pendingMcpSessionRef = useRef<McpSession | null>(null);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const stickToBottomRef = useRef(true);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  useEffect(() => () => abortRef.current?.abort(), []);
  // The saved conversation exists only in the browser: show it after hydration so the
  // server-rendered empty thread matches the first client render.
  const hydrated = useSyncExternalStore(subscribeNever, () => true, () => false);

  const ownsHistory = owner !== null && historyOwner === owner;
  const isStreamingRef = useRef(false);
  useEffect(() => {
    isStreamingRef.current = isStreaming || isResumingHitl;
  }, [isStreaming, isResumingHitl]);

  // A request left running or waiting for approval is lost with this component; leave a mark for
  // the next mount. Only the window that set the mark clears it.
  const unfinished =
    ownsHistory && (isStreaming || pendingInterrupt !== null || error === UNFINISHED_REQUEST);
  const markedUnfinishedRef = useRef(false);
  useEffect(() => {
    if (!unfinished && !markedUnfinishedRef.current) return;
    markedUnfinishedRef.current = unfinished;
    saveUnfinishedAgentThread(unfinished ? threadId : null);
  }, [unfinished, threadId]);

  useEffect(() => {
    if (historyOwner && ownsHistory) saveAgentHistory({ threadId, owner: historyOwner, messages });
  }, [threadId, historyOwner, messages, ownsHistory]);

  // Another window of the app wrote the conversation: show its latest state here too,
  // unless this window is mid-answer (its own save lands when the answer settles).
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== AGENT_MESSAGES_KEY || isStreamingRef.current) return;
      const stored = loadAgentHistory<ChatMessage>();
      if (!stored) return;
      if (stored.threadId !== threadId) {
        // The approval card belongs to the conversation the other window replaced.
        setPendingInterrupt(null);
        pendingMcpSessionRef.current = null;
      }
      setThreadId(stored.threadId);
      setHistoryOwner(stored.owner);
      setMessages(stored.messages);
      if (!isAgentThreadUnfinished(stored.threadId)) {
        setError((prev) => (prev === UNFINISHED_REQUEST ? null : prev));
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [threadId]);

  // Follow new output only while the reader is at the bottom; scrolling up to reread
  // an earlier answer is not yanked back by every streamed token.
  useEffect(() => {
    const thread = threadRef.current;
    if (thread && stickToBottomRef.current) thread.scrollTop = thread.scrollHeight;
  }, [messages, draft, isStreaming, pendingInterrupt, error, hydrated]);

  function handleThreadScroll() {
    const thread = threadRef.current;
    if (!thread) return;
    const atBottom =
      thread.scrollHeight - thread.scrollTop - thread.clientHeight <= STICK_TO_BOTTOM_PX;
    stickToBottomRef.current = atBottom;
    setShowJumpToLatest(!atBottom);
  }

  function jumpToLatest() {
    const thread = threadRef.current;
    if (!thread) return;
    stickToBottomRef.current = true;
    setShowJumpToLatest(false);
    thread.scrollTo({ top: thread.scrollHeight, behavior: "smooth" });
  }

  function finalizeAssistantMessage() {
    const reply = draftRef.current;
    if (reply?.content.trim()) {
      // Keep the draft key so settling the stream never replays the entrance animation.
      setMessages((prev) => [...prev, { ...reply, content: reply.content.trim() }]);
    }
    draftRef.current = null;
    setDraft(null);
  }

  const consumeStream = useCallback(
    async (
      response: Response,
      streamSession: McpSession | null,
      resuming = false,
      onFirstEvent?: (event: AgentEvent) => void,
    ) => {
      let interrupted = false;
      let first = true;
      try {
        for await (const event of readAgentStream(response)) {
          if (first) {
            first = false;
            onFirstEvent?.(event);
          }
          if (event.type === "text") {
            const previous = draftRef.current;
            draftRef.current = {
              id: previous?.id ?? safeRandomId(),
              role: "assistant",
              content: (previous?.content ?? "") + event.content,
            };
            setDraft(draftRef.current);
          } else if (event.type === "handoff") {
            const area = AGENT_LABELS[event.agent.replace(/_agent$/, "")];
            setProgress(area ? `${area} 정보 확인 중` : "정보 확인 중");
          } else if (event.type === "tool") {
            const label = event.label?.trim();
            setProgress(label && label !== event.name ? label.replace(/(?:\.\.\.|…)$/, "") : "정보 확인 중");
          } else if (event.type === "interrupt") {
            finalizeAssistantMessage();
            interrupted = true;
            pendingMcpSessionRef.current = streamSession;
            setPendingInterrupt(event.data);
            setIsStreaming(false);
            return; // stream ends after interrupt
          } else if (event.type === "error") {
            finalizeAssistantMessage();
            setIsStreaming(false);
            // A daily usage cap resets at midnight KST (the message says so); retrying now cannot succeed.
            setError({
              message: event.message,
              // A cap, or a question the agent asked to be split: the same turn again fails the same way.
              retryable: !resuming && event.code !== "USAGE_LIMIT" && event.code !== "TURN_BUDGET",
            });
            return;
          } else if (event.type === "done") {
            if (!draftRef.current?.content.trim()) {
              setError({
                message: resuming ? UNKNOWN_ACTION_RESULT : "답변을 받지 못했어요. 다시 시도해 주세요.",
                retryable: !resuming,
              });
            }
            finalizeAssistantMessage();
            setIsStreaming(false);
            return;
          }
        }
        // Stream ended without explicit done (e.g. network drop or the proxy's time limit)
        finalizeAssistantMessage();
        setIsStreaming(false);
        setError({ message: resuming ? UNKNOWN_ACTION_RESULT : STREAM_CUT_MESSAGE, retryable: !resuming });
      } finally {
        if (!interrupted) {
          pendingMcpSessionRef.current = null;
          // A tool can invalidate provider credentials between periodic polls.
          // An interrupted action remains owned by its original MCP session;
          // refresh only after the resumed stream has settled.
          void refreshSession().catch(() => undefined);
        }
      }
    },
    [refreshSession],
  );

  /** True once a 401 (access token expired mid-session) has been fixed by one renewal. */
  async function renewedAfter401(err: unknown, signal?: AbortSignal) {
    return !signal?.aborted && err instanceof AgentStreamError && err.status === 401 && (await refresh());
  }

  async function sendMessage(messageText: string, appendUserMsg = true) {
    const trimmed = messageText.trim();
    if (!trimmed || isStreaming) return;
    // The chat is for signed-in students only; a visitor goes to the sign-in notice instead of a 401.
    if (!isAuthenticated) {
      // The session check itself failed (network, backend restart): this may be a signed-in
      // student, so say so instead of sending them to sign in again.
      if (isSessionUnknown) {
        setError({ message: NETWORK_ERROR_MESSAGE, retryable: false });
        return;
      }
      window.location.assign(SAINT_LOGIN_URL);
      return;
    }

    setError(null);
    setPendingInterrupt(null);
    let activeThread = threadId;
    if (!ownsHistory) {
      // History written by another account (or none yet): start this account's own thread.
      if (historyOwner !== null) {
        clearAgentThread();
        activeThread = getOrCreateAgentThreadId();
        setThreadId(activeThread);
      }
      setHistoryOwner(owner);
      setMessages([]);
    }
    if (appendUserMsg) {
      setMessages((prev) => [
        ...prev,
        { id: safeRandomId(), role: "user", content: trimmed },
      ]);
    }
    setIsStreaming(true);
    setProgress("생각 중");
    stickToBottomRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      // Without a personal-service session the agent still answers in public mode.
      let activeSession = await ensureSession().catch(() => null);
      const activeMcpSessionId = activeSession?.mcpSessionId ?? null;
      const activeLibraryConnected = isProviderUsable(activeSession, "LIBRARY");
      let response: Response;
      try {
        response = await startAgentStream(
          trimmed,
          activeThread,
          activeMcpSessionId,
          activeLibraryConnected,
          accessToken,
          controller.signal,
        );
      } catch (err) {
        // 403 = this thread is owned by a prior mcp_session (the session rotates
        // on every SSO re-login, and the thread id survives in sessionStorage).
        // 410 = the conversation was deleted, e.g. by 새 대화 in another window.
        // Abandon the unusable thread, mint a fresh one, and retry once so the
        // same user is not locked out of chat.
        if (
          !controller.signal.aborted &&
          err instanceof AgentStreamError &&
          (err.status === 403 || err.status === 410)
        ) {
          clearAgentThread();
          activeThread = getOrCreateAgentThreadId();
          setThreadId(activeThread);
          response = await startAgentStream(
            trimmed,
            activeThread,
            activeMcpSessionId,
            activeLibraryConnected,
            accessToken,
            controller.signal,
          );
        } else if (await renewedAfter401(err, controller.signal)) {
          // One renewed retry before asking to sign in. The session lookup above may
          // have failed on the expired token: ask again so personal services stay connected.
          activeSession = await ensureSession().catch(() => null);
          response = await startAgentStream(
            trimmed,
            activeThread,
            activeSession?.mcpSessionId ?? null,
            isProviderUsable(activeSession, "LIBRARY"),
            getAccessToken(),
            controller.signal,
          );
        } else {
          throw err;
        }
      }
      await consumeStream(response, activeSession);
    } catch (err) {
      finalizeAssistantMessage();
      setIsStreaming(false);
      if (isAbortError(err)) {
        setMessages((prev) => [
          ...prev,
          { id: safeRandomId(), role: "assistant", content: "답변 생성을 멈췄어요", isStatus: true },
        ]);
      } else if (err instanceof AgentStreamError && err.status === 401) {
        setError({ message: LOGIN_EXPIRED_MESSAGE, retryable: false });
      } else {
        setError({
          message: err instanceof AgentStreamError ? err.message : NETWORK_ERROR_MESSAGE,
          retryable: true,
        });
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function stopStreaming() {
    abortRef.current?.abort();
  }

  /** Re-sends the last question after a failed answer, without repeating its bubble. */
  function retryLastMessage() {
    const lastUser = [...messages].reverse().find((m) => m.role === "user" && !m.isStatus);
    if (lastUser) void sendMessage(lastUser.content, false);
  }

  async function startNewConversation() {
    if (isStreaming || isResumingHitl) return;
    const oldThread = threadId;
    clearAgentThread();
    setThreadId(getOrCreateAgentThreadId());
    setMessages([]);
    setPendingInterrupt(null);
    pendingMcpSessionRef.current = null;
    setError(null);
    setInput("");
    // Best effort: also drop the server-side thread state; the new id works either way.
    await deleteAgentThread(oldThread, mcpSessionId, accessToken).catch(() => undefined);
  }

  async function handleHitlDecision(approved: boolean) {
    if (!pendingInterrupt || isResumingHitl) return;
    const interrupt = pendingInterrupt;
    setIsResumingHitl(true);
    setPendingInterrupt(null);
    setError(null);
    setIsStreaming(true);
    setProgress(approved ? "요청 처리 중" : "요청 취소 중");

    const actionSession = pendingMcpSessionRef.current;
    // A decision with no answer at all is offered again. It may still have arrived (a lost
    // response): ssuMCP claims a pending action once, so a second approval cannot run it twice.
    const restoreDecision = () => {
      pendingMcpSessionRef.current = actionSession;
      setPendingInterrupt(interrupt);
    };
    const resume = (token: string | null) =>
      resumeAgentStream(
        threadId,
        approved,
        interrupt.action_id ?? null,
        actionSession?.mcpSessionId ?? null,
        isProviderUsable(actionSession, "LIBRARY"),
        token,
      );
    let responseStarted = false;
    let refusedBusy = false;
    try {
      let response: Response;
      try {
        response = await resume(accessToken);
      } catch (err) {
        if (!(await renewedAfter401(err))) throw err;
        response = await resume(getAccessToken());
      }
      responseStarted = true;
      await consumeStream(response, actionSession, true, (event) => {
        // ssuAgent answers SERVICE_BUSY before resuming the graph: the action is still pending.
        if (event.type === "error" && event.code === "SERVICE_BUSY") {
          refusedBusy = true;
          return;
        }
        toast(approved ? "success" : "info", approved ? "승인했어요. 요청을 실행할게요." : "요청을 취소했어요.");
        if (approved) {
          // Swap the pending card into a persistent "done" card in the thread.
          setMessages((prev) => [
            ...prev,
            {
              id: safeRandomId(),
              role: "assistant",
              content: formatHitlSummary(interrupt.details),
              hitl: "approved",
            },
          ]);
        }
      });
      if (refusedBusy) restoreDecision();
    } catch (err) {
      finalizeAssistantMessage();
      setIsStreaming(false);
      if (err instanceof AgentStreamError && err.status === 401) {
        setError({ message: LOGIN_EXPIRED_MESSAGE, retryable: false });
      } else if (err instanceof AgentStreamError && err.status === 409) {
        // The action was already handled or its turn ended; nothing is waiting for an answer.
        setError({ message: "이미 처리됐거나 만료된 요청이에요. 결과를 먼저 확인해 주세요.", retryable: false });
      } else {
        setError({ message: responseStarted ? UNKNOWN_ACTION_RESULT : UNSENT_DECISION, retryable: false });
      }
      if (!responseStarted) {
        if (err instanceof AgentStreamError && err.status === 409) pendingMcpSessionRef.current = null;
        else restoreDecision();
        void refreshSession().catch(() => undefined);
      }
    } finally {
      setIsResumingHitl(false);
    }
  }

  // Safari lacks `field-sizing: content`; grow the box by hand there. Clearing `input` after a send shrinks it.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el || CSS.supports("field-sizing", "content")) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_HEIGHT_PX)}px`;
  }, [input]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = input;
    setInput("");
    void sendMessage(text);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Korean IME: Enter that commits a composing syllable must not also send.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      const text = input;
      setInput("");
      void sendMessage(text);
    }
  }

  const visibleMessages = hydrated && ownsHistory ? messages : [];
  const visibleError = error === UNFINISHED_REQUEST && !(hydrated && ownsHistory) ? null : error;
  const hasText = Boolean(draft?.content.trim());
  const threadMessages = draft && hasText ? [...visibleMessages, draft] : visibleMessages;
  const isIdle = isAuthenticated && !isStreaming && !pendingInterrupt;
  const lastMessage = visibleMessages.at(-1);
  const askedQuestions = visibleMessages.filter((m) => m.role === "user").map((m) => m.content);
  const suggestions =
    isIdle && !error && lastMessage?.role === "assistant" && !lastMessage.isStatus
      ? followUpSuggestions(askedQuestions.at(-1) ?? "", lastMessage.content, askedQuestions)
      : [];
  const providerStates = [connections.saint, connections.lms, connections.library];
  const hasDegradedProvider = providerStates.includes("degraded");
  const hasUnverifiedProvider = providerStates.includes("unverified");
  const connectionLabel =
    mcpStatus === "connecting"
      ? "연결 확인 중"
      : mcpStatus === "error"
        ? "연결 세션 오류"
        : mcpStatus === "stale"
          ? "연결 상태 확인 불가"
          : mcpSessionId
            ? connections.count === 0
              ? hasDegradedProvider
                ? "개인 서비스 0/3 · 확인 필요"
                : "개인 서비스 0/3 · 연결 필요"
              : hasDegradedProvider
                ? `개인 서비스 ${connections.count}/3 · 일부 확인 필요`
                : hasUnverifiedProvider
                  ? `개인 서비스 ${connections.count}/3 연결 · 상태 미확인`
                  : `개인 서비스 ${connections.count}/3 연결`
            : isAuthenticated
              ? "공개 도구 모드"
              : isSessionUnknown
                ? "연결 확인 중"
                : "로그인 필요";
  const connectionTone =
    mcpStatus === "error"
      ? "bg-danger"
      : mcpStatus === "stale" || hasDegradedProvider || (mcpSessionId && connections.count < 3)
        ? "bg-warning"
        : hasUnverifiedProvider
          ? "bg-mint"
          : mcpStatus === "connected"
            ? "bg-success"
            : "bg-mint";

  return (
    <section aria-label="ssuAI 챗봇" className="mx-auto flex min-h-0 w-full max-w-[820px] flex-1 flex-col">
      {/* Agent identity strip. On phones the app bar above already names the screen. */}
      <header className="flex shrink-0 items-center justify-between gap-3 pb-1">
        <div
          className={cn(
            "min-w-0 items-center gap-3",
            variant === "widget" ? "hidden" : "hidden lg:flex",
          )}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-primary shadow-e1">
            <Bot size={20} className="text-white" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-[16px] font-extrabold leading-tight text-foreground">
              ssuAI Agent
            </h2>
            <p className="truncate text-[11.5px] leading-tight text-subtle">
              자연어로 학사·도서관·캠퍼스를 한 번에
            </p>
          </div>
        </div>
        <div
          className={cn(
            "flex min-w-0 shrink items-center gap-1.5",
            variant === "widget" ? "w-full justify-between" : "w-full justify-between lg:w-auto",
          )}
        >
          <span
            role="status"
            aria-live="polite"
            aria-atomic="true"
            title={connectionLabel}
            className="inline-flex min-w-0 items-center gap-1.5 rounded-pill bg-muted px-3 py-1.5 text-[11.5px] font-semibold text-muted-foreground"
          >
            <span
              className={cn(
                "h-[7px] w-[7px] shrink-0 rounded-full",
                connectionTone,
              )}
              aria-hidden="true"
            />
            <span className="truncate">{connectionLabel}</span>
          </span>
          {visibleMessages.length > 0 ? (
            <button
              type="button"
              onClick={() => void startNewConversation()}
              disabled={isStreaming || isResumingHitl}
              aria-label="새 대화 시작"
              title="새 대화"
              className="press inline-flex h-8 shrink-0 items-center gap-1 rounded-pill border border-border bg-surface px-2.5 text-[12px] font-semibold text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              <SquarePen size={14} aria-hidden="true" />
              <span className="hidden sm:inline">새 대화</span>
            </button>
          ) : null}
        </div>
      </header>

      {/* Thread (scrolls; composer stays pinned below) */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={threadRef}
          onScroll={handleThreadScroll}
          className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto overscroll-contain py-4"
        >
          {visibleMessages.length === 0 && !isStreaming ? (
            <div className="flex flex-1 animate-fadeIn flex-col items-center justify-center gap-5 py-8 text-center">
              <div className="flex flex-col items-center gap-2.5">
                <span className="flex h-12 w-12 items-center justify-center rounded-card bg-primary-soft text-primary">
                  <Sparkles size={22} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[15px] font-bold text-foreground">무엇이든 물어보세요</p>
                  <p className="mt-0.5 text-[12.5px] text-subtle">추천 질문으로 바로 시작할 수 있어요</p>
                </div>
              </div>
              <div className="flex max-w-xl flex-wrap justify-center gap-2">
                {SAMPLE_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    disabled={isStreaming || isLoading}
                    className="press rounded-pill border border-border bg-surface px-4 py-2 text-[12.5px] font-semibold text-muted-foreground shadow-e1 hover:bg-muted hover:text-foreground"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {threadMessages.map((message) => {
            if (message.hitl === "approved") {
              return <HitlDoneCard key={message.id} summary={message.content} />;
            }
            if (message.isStatus) {
              return message.content === "답변 생성을 멈췄어요" ? (
                <p key={message.id} className="text-sm text-muted-foreground">{message.content}</p>
              ) : null;
            }
            return (
              <MessageBubble
                key={message.id}
                role={message.role}
                content={message.content}
                copyable={message !== draft}
              />
            );
          })}

          {isStreaming && !hasText && !pendingInterrupt ? (
            <div
              role="status"
              aria-label="답변 진행 상황"
              aria-atomic="true"
              className="chat-progress flex min-h-12 shrink-0 items-center gap-3 px-1 text-[14px] font-medium text-muted-foreground"
            >
              <span aria-hidden="true" className="chat-signal" />
              <span key={progress} className="chat-progress-label">{progress}</span>
            </div>
          ) : null}

          {pendingInterrupt ? (
            <HitlCard
              interrupt={pendingInterrupt}
              onApprove={() => void handleHitlDecision(true)}
              onReject={() => void handleHitlDecision(false)}
              isProcessing={isResumingHitl}
            />
          ) : null}

          {visibleError ? (
            <div className="flex flex-wrap items-center justify-start gap-2">
              <p
                role="alert"
                className="max-w-full break-words rounded-control border border-danger/30 bg-danger-bg px-3.5 py-2.5 text-[13px] font-medium text-danger"
              >
                {visibleError.message}
              </p>
              {isIdle && visibleError.retryable ? (
                <button
                  type="button"
                  onClick={retryLastMessage}
                  className="press inline-flex h-8 items-center gap-1 rounded-pill border border-border bg-surface px-3 text-[12px] font-semibold text-muted-foreground hover:text-foreground"
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  다시 시도
                </button>
              ) : null}
            </div>
          ) : null}

          <div />
        </div>
        {showJumpToLatest ? (
          <button
            type="button"
            onClick={jumpToLatest}
            aria-label="최신 메시지로 이동"
            className="press absolute bottom-3 left-1/2 inline-flex h-9 -translate-x-1/2 animate-fadeIn items-center gap-1.5 rounded-pill border border-border bg-surface px-3.5 text-[12px] font-semibold text-muted-foreground shadow-e2 hover:text-foreground"
          >
            <ArrowDown size={14} aria-hidden="true" />
            최신 메시지
          </button>
        ) : null}
      </div>

      {suggestions.length > 0 ? (
        <div
          role="group"
          aria-label="추천 질문"
          className="chat-suggestions -mx-1 flex shrink-0 snap-x gap-2 overflow-x-auto px-1 pb-2 pt-1 [scrollbar-width:none]"
        >
          {suggestions.map((question) => (
            <button
              key={question}
              type="button"
              onClick={() => void sendMessage(question)}
              className="press shrink-0 snap-start whitespace-nowrap rounded-pill border border-primary/25 bg-primary-soft px-3.5 py-1.5 text-[12.5px] font-semibold text-primary-soft-foreground hover:border-primary/50"
            >
              {question}
            </button>
          ))}
        </div>
      ) : null}

      {!isAuthenticated ? (
        <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-muted/60 px-3.5 py-2.5">
          <p className="text-[13px] font-medium text-muted-foreground">
            AI 채팅은 u-SAINT 로그인 후 사용할 수 있어요.
          </p>
          <SaintLoginButton label="u-SAINT 로그인" className="h-10 px-3 text-[12.5px]" />
        </div>
      ) : null}

      {/* Composer */}
      <form onSubmit={handleSubmit} className="shrink-0 pt-1">
        <div className="flex items-end gap-2 rounded-pill border border-border bg-surface py-1.5 pl-5 pr-1.5 shadow-e1 transition-shadow focus-within:shadow-e2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={MAX_MESSAGE_LENGTH}
            disabled={!isIdle}
            rows={1}
            placeholder={
              !isAuthenticated
                ? "u-SAINT 로그인 후 사용할 수 있어요"
                : pendingInterrupt
                  ? "위 요청을 승인하거나 취소해주세요"
                  : "메시지를 입력하세요"
            }
            aria-label="채팅 메시지"
            className={cn(
              // 16px (text-base) on mobile keeps iOS Safari from auto-zooming the input.
              // field-sizing grows the box with its text up to max-h-32 (rows=1 elsewhere).
              "max-h-32 min-h-10 flex-1 resize-none self-center bg-transparent py-2 text-base leading-6 text-foreground [field-sizing:content] sm:text-[14px]",
              "placeholder:text-subtle focus-visible:outline-none",
              "disabled:cursor-not-allowed disabled:opacity-50",
            )}
          />
          {isStreaming && !isResumingHitl ? (
            <Button
              type="button"
              size="icon"
              variant="secondary"
              className="h-10 w-10 shrink-0 rounded-pill"
              onClick={stopStreaming}
              aria-label="답변 생성 멈추기"
            >
              <Square size={15} className="fill-current" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              className="h-10 w-10 shrink-0 rounded-pill"
              disabled={!input.trim() || !isIdle}
              aria-label="메시지 보내기"
            >
              {isResumingHitl ? (
                <Loader2 size={18} className="animate-spin" aria-hidden="true" />
              ) : (
                <Send size={18} aria-hidden="true" />
              )}
            </Button>
          )}
        </div>
      </form>
      {/* Keep the send target fixed when mobile WebKit blurs the textarea before click. */}
      <p className="shrink-0 pt-1.5 text-center text-[11px] leading-4 text-subtle">
        숭실대 공식 서비스가 아닌 학생 개인 프로젝트예요. 대화는 보관되고 미국 Anthropic의 AI가 처리해요. 답이
        틀릴 수 있으니 학교 시스템에서 확인해 주세요.{" "}
        {/* New tab: the chat widget stays open over the page and would hide a same-tab navigation. */}
        <Link
          href="/privacy"
          target="_blank"
          rel="noopener"
          className="underline underline-offset-2 hover:text-muted-foreground"
        >
          개인정보 처리방침(2027년 1월 4일 변경)
        </Link>
      </p>
    </section>
  );
}
