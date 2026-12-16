import { fetchJson } from "./client";

// The browser calls the same-origin Next proxy (/api/agent/*), which injects the
// X-Agent-Key credential server-side and forwards to ssuAgent — so the key is never
// shipped to the client (security follow-up #11). See lib/server/agentProxy.ts.
const AGENT_PROXY_BASE = "/api/agent";

// SSE event types from ssuAgent
export type AgentEvent =
  | { type: "text"; content: string }
  | { type: "handoff"; agent: string; message: string }
  | { type: "tool"; name: string; label?: string }
  | { type: "interrupt"; data: InterruptData }
  | { type: "error"; message: string; code?: string }
  | { type: "done" };

export interface InterruptData {
  type: string;
  action_id?: number;
  details?: Record<string, unknown>;
}

/** Parse a single SSE data line to AgentEvent. Returns null if malformed. */
function parseSseData(raw: string): AgentEvent | null {
  try {
    return JSON.parse(raw) as AgentEvent;
  } catch {
    return null;
  }
}

/**
 * Normalize SSE line endings without consuming a trailing CR. A CRLF sequence
 * may be split across network chunks, so the last CR is retained until the
 * following chunk (or stream close) tells us whether it is paired with LF.
 */
function normalizeSseLineEndings(value: string, flush = false): string {
  return value
    .replace(/\r\n/g, "\n")
    .replace(flush ? /\r/g : /\r(?!$)/g, "\n");
}

/** Async generator that yields AgentEvents from a fetch SSE response body. */
export async function* readAgentStream(response: Response): AsyncGenerator<AgentEvent> {
  const reader = response.body?.getReader();
  if (!reader) return;

  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = normalizeSseLineEndings(buffer);

      // SSE messages are separated by a blank line. Keep an incomplete frame
      // for the next chunk; a proxy is free to split a frame anywhere.
      const parts = buffer.split("\n\n");
      buffer = parts.pop() ?? "";

      for (const part of parts) {
        const data = part
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).replace(/^ /, ""))
          .join("\n");
        if (data) {
          const event = parseSseData(data);
          if (event) yield event;
        }
      }
    }
    // Flush TextDecoder's trailing bytes and a final frame even if the upstream
    // closes without the optional terminating blank line.
    buffer += decoder.decode();
    buffer = normalizeSseLineEndings(buffer, true);
    const trailingData = buffer
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).replace(/^ /, ""))
      .join("\n");
    if (trailingData) {
      const event = parseSseData(trailingData);
      if (event) yield event;
    }
  } finally {
    reader.releaseLock();
  }
}

/** Carries the HTTP status so callers can react (e.g. a 403 owner mismatch). */
export class AgentStreamError extends Error {
  readonly status: number;
  constructor(endpoint: string, status: number) {
    super(
      status === 429
        ? "요청이 많아요. 잠시 후 다시 시도해 주세요."
        : status >= 500 && endpoint === "/agent/resume"
          ? "처리 결과를 확인할 수 없어요. 잠시 후 처리 상태를 먼저 확인해 주세요."
          : status >= 500
            ? "AI 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요."
            : `요청을 처리하지 못했어요. (오류 ${status})`,
    );
    this.name = "AgentStreamError";
    this.status = status;
  }
}

/** Start or continue a conversation. Returns the fetch Response for SSE reading. */
export async function startAgentStream(
  message: string,
  threadId: string,
  mcpSessionId: string | null,
  libraryConnected: boolean,
  accessToken: string | null,
  signal?: AbortSignal,
): Promise<Response> {
  const response = await fetch(`${AGENT_PROXY_BASE}/stream`, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({
      message,
      thread_id: threadId,
      mcp_session_id: mcpSessionId,
      library_connected: libraryConnected,
    }),
  });
  if (!response.ok) {
    throw new AgentStreamError("/agent/stream", response.status);
  }
  return response;
}

/** Resume a graph paused by HITL interrupt. Returns the fetch Response for SSE reading. */
export async function resumeAgentStream(
  threadId: string,
  approved: boolean,
  actionId: number | null,
  mcpSessionId: string | null,
  libraryConnected: boolean,
  accessToken: string | null,
  signal?: AbortSignal,
): Promise<Response> {
  const response = await fetch(`${AGENT_PROXY_BASE}/resume`, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({
      thread_id: threadId,
      approved,
      action_id: actionId,
      mcp_session_id: mcpSessionId,
      library_connected: libraryConnected,
    }),
  });
  if (!response.ok) {
    throw new AgentStreamError("/agent/resume", response.status);
  }
  return response;
}

/** Permanently delete one owned conversation and its pending HITL state. */
export async function deleteAgentThread(
  threadId: string,
  mcpSessionId: string | null,
  accessToken: string | null,
): Promise<void> {
  const response = await fetch(`${AGENT_PROXY_BASE}/threads/${encodeURIComponent(threadId)}`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ mcp_session_id: mcpSessionId }),
  });
  if (!response.ok) {
    throw new AgentStreamError(`/agent/threads/${threadId}`, response.status);
  }
}

export type McpProvider = "SAINT" | "LMS" | "LIBRARY";
export type McpProviderHealth = "VALID" | "UNKNOWN" | "ERROR" | "EXPIRED";

export interface McpWebSessionResponse {
  mcpSessionId: string;
  expiresAt: string;
  /** Provider grants; retained as the legacy compatibility source during rollout. */
  linkedProviders?: McpProvider[];
  /** Providers currently usable for tool calls. Preferred when present. */
  availableProviders?: McpProvider[];
  /** Optional during rollout. Missing entries keep linkedProviders as the compatibility source. */
  providerHealth?: Partial<Record<McpProvider, McpProviderHealth>>;
}

/** Exchange optional JWT or library cookie session for an isolated MCP provider-grant session. */
export function createMcpWebSession(accessToken: string | null) {
  return fetchJson<McpWebSessionResponse>("/api/mcp/auth/web-session", {
    method: "POST",
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    credentials: "include",
  });
}

/** Re-read the live grants of an existing browser-owned MCP session without rotating it. */
export function getMcpWebSessionStatus(mcpSessionId: string, accessToken: string | null) {
  return fetchJson<McpWebSessionResponse>("/api/mcp/auth/web-session/status", {
    method: "POST",
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    credentials: "include",
    body: JSON.stringify({ mcpSessionId }),
  });
}
