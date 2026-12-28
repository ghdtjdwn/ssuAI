import { safeRandomId } from "@/lib/utils";

/**
 * The LangGraph conversation thread id the chat UI sends to ssuAgent, and the
 * visible messages of that thread.
 *
 * Both live in localStorage so a conversation survives leaving the chat tab,
 * a reload, or opening the app in another window. ssuAgent binds each thread
 * to the mcp_session_id that first used it and returns 403 on an owner
 * mismatch. The mcp session rotates on every SSO re-login, so a thread that
 * survives logout would lock the *same user* out of their own conversation
 * after they reconnect, and its messages must not reach the next account on
 * this browser. Both are therefore cleared whenever the u-SAINT session ends —
 * `useSaintAuth.logout()` calls {@link clearAgentThread} so the clear happens
 * even when the chat tab is not mounted.
 */
export const AGENT_THREAD_ID_KEY = "ssuagent_thread_id";
export const AGENT_MESSAGES_KEY = "ssuagent_messages";
// Separate from the messages: another window rewrites those whenever it adopts them.
const AGENT_UNFINISHED_KEY = "ssuagent_unfinished";
// Keeps localStorage small; older turns stay in the agent's own thread state.
const MAX_STORED_MESSAGES = 100;

export function getOrCreateAgentThreadId(): string {
  if (typeof window === "undefined") return safeRandomId();
  try {
    const stored = localStorage.getItem(AGENT_THREAD_ID_KEY);
    if (stored) return stored;
    const fresh = safeRandomId();
    localStorage.setItem(AGENT_THREAD_ID_KEY, fresh);
    return fresh;
  } catch {
    return safeRandomId();
  }
}

export interface StoredAgentHistory<T> {
  threadId: string;
  /** studentId of the account that wrote the history; another account never sees it. */
  owner: string;
  messages: T[];
}

/** The saved conversation, or null when none is stored or it cannot be read. */
export function loadAgentHistory<T>(): StoredAgentHistory<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(AGENT_MESSAGES_KEY) ?? "null") as Partial<
      StoredAgentHistory<T>
    > | null;
    return parsed &&
      typeof parsed.threadId === "string" &&
      typeof parsed.owner === "string" &&
      Array.isArray(parsed.messages)
      ? (parsed as StoredAgentHistory<T>)
      : null;
  } catch {
    return null;
  }
}

export function saveAgentHistory<T>(history: StoredAgentHistory<T>): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      AGENT_MESSAGES_KEY,
      JSON.stringify({ ...history, messages: history.messages.slice(-MAX_STORED_MESSAGES) }),
    );
  } catch {
    // Quota or privacy-mode failures only cost the saved history, never the live chat.
  }
}

/** Whether the last request of this thread was still running or waiting for approval. */
export function isAgentThreadUnfinished(threadId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(AGENT_UNFINISHED_KEY) === threadId;
  } catch {
    return false;
  }
}

/** Marks the thread with an unfinished request; null once it is settled. */
export function saveUnfinishedAgentThread(threadId: string | null): void {
  try {
    if (threadId) localStorage.setItem(AGENT_UNFINISHED_KEY, threadId);
    else localStorage.removeItem(AGENT_UNFINISHED_KEY);
  } catch {
    // Without storage only the notice after leaving the chat is lost.
  }
}

export function clearAgentThread(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(AGENT_THREAD_ID_KEY);
    localStorage.removeItem(AGENT_MESSAGES_KEY);
    localStorage.removeItem(AGENT_UNFINISHED_KEY);
  } catch {
    // Browsers can deny storage access independently of cookie access.
  }
  try {
    // Earlier builds kept the thread id per tab.
    sessionStorage.removeItem(AGENT_THREAD_ID_KEY);
  } catch {
    // Logout must still complete when session storage is blocked.
  }
}
