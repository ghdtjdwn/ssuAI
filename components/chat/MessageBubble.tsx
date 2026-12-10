import { Check, Copy, Download, ExternalLink, Loader2 } from "lucide-react";
import { memo, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export type ChatMessageRole = "user" | "assistant";

interface MessageBubbleProps {
  role: ChatMessageRole;
  content: string;
  isLoading?: boolean;
  model?: string | null;
  /** Show a copy action under a finished assistant answer. */
  copyable?: boolean;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked (insecure context, denied permission); the text stays selectable.
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={copied ? "복사됨" : "답변 복사"}
      className="press mt-1 inline-flex h-7 items-center gap-1 rounded-control px-1.5 text-[11.5px] font-medium text-subtle hover:bg-muted hover:text-foreground"
    >
      {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
      {copied ? "복사됨" : "복사"}
    </button>
  );
}

const LINK_PATTERN =
  /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<]+)/g;
const BARE_URL_TRAILING_PUNCTUATION = /[),.!?;:}\]]+$/;
const LMS_EXPORT_PATH = /^\/api\/lms\/exports\/[^/]+\/download$/;
const DEFAULT_SSUMCP_ORIGIN = "https://ssumcp.duckdns.org";

interface SafeLink {
  href: string;
  hostname: string;
  isLmsExport: boolean;
}

function trustedSsuMcpOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_SSUAI_API_BASE?.trim();
  try {
    return new URL(configured || DEFAULT_SSUMCP_ORIGIN).origin;
  } catch {
    return DEFAULT_SSUMCP_ORIGIN;
  }
}

function safeHttpLink(candidate: string): SafeLink | null {
  try {
    const parsed = new URL(candidate);
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    return {
      href: parsed.toString(),
      hostname: parsed.hostname,
      isLmsExport:
        parsed.origin === trustedSsuMcpOrigin() &&
        LMS_EXPORT_PATH.test(parsed.pathname) &&
        Boolean(parsed.searchParams.get("token")),
    };
  } catch {
    return null;
  }
}

function AssistantLink({ href, isLmsExport, label }: SafeLink & { label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} (새 탭에서 열림)`}
      data-download-action={isLmsExport ? "lms-export" : undefined}
      className={cn(
        "mx-1 my-1 inline-flex max-w-full items-center gap-1.5 whitespace-normal rounded-control font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isLmsExport
          ? "bg-primary px-3 py-2 text-[13px] text-primary-foreground shadow-e1 hover:bg-primary-600 dark:hover:bg-primary-300 dark:hover:text-primary-800"
          : "text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary",
      )}
    >
      {isLmsExport ? (
        <Download size={15} className="shrink-0" aria-hidden="true" />
      ) : (
        <ExternalLink size={14} className="shrink-0" aria-hidden="true" />
      )}
      <span>{label}</span>
    </a>
  );
}

// Model answers often bold key words with **…**; show the emphasis instead of the asterisks.
function renderEmphasis(text: string, keyPrefix: string): ReactNode[] {
  return text.split(/\*\*([^*\n]+?)\*\*/g).map((part, index) =>
    index % 2 === 1 ? (
      <strong key={`${keyPrefix}-${index}`} className="font-bold">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

function renderAssistantContent(content: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = new RegExp(LINK_PATTERN.source, LINK_PATTERN.flags);
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(content)) !== null) {
    if (match.index > cursor) {
      nodes.push(...renderEmphasis(content.slice(cursor, match.index), `t${cursor}`));
    }

    const markdownLabel = match[1];
    const rawCandidate = match[2] ?? match[3] ?? "";
    let candidate = rawCandidate;
    let trailing = "";
    if (!markdownLabel) {
      const trailingMatch = candidate.match(BARE_URL_TRAILING_PUNCTUATION);
      if (trailingMatch) {
        trailing = trailingMatch[0];
        candidate = candidate.slice(0, -trailing.length);
      }
    }

    const link = safeHttpLink(candidate);
    if (link) {
      let label = markdownLabel;
      if (link.isLmsExport) {
        label ||= "강의 파일 다운로드";
      } else {
        label = label ? `${label} (${link.hostname})` : `${link.hostname} 열기`;
      }
      nodes.push(
        <AssistantLink
          key={`${match.index}-${link.href}`}
          {...link}
          label={label}
        />,
      );
      if (trailing) nodes.push(trailing);
    } else {
      nodes.push(match[0]);
    }
    cursor = pattern.lastIndex;
  }

  if (cursor < content.length) {
    nodes.push(...renderEmphasis(content.slice(cursor), `t${cursor}`));
  }
  return nodes;
}

// Models head sections with "## 제목"; show it as a bold line instead of the hash marks.
function boldHeadings(text: string): string {
  return text.replace(
    /^#{1,6}[ \t]+(.+)$/gm,
    (_, title: string) => `**${title.replace(/\*\*/g, "")}**`,
  );
}

type AssistantBlock = { text: string } | { head: string[]; rows: string[][] };

const TABLE_SEPARATOR = /^\s*\|[\s|:-]*-[\s|:-]*$/;

function isTableRow(line: string | undefined): line is string {
  return line !== undefined && line.trimStart().startsWith("|");
}

// shortcut: an escaped "\|" inside a cell still splits it, upgrade if answers start using one.
function tableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());
}

// Splits an answer into prose and GFM tables. A table starts only once its |---| line has
// arrived, so a header that is still streaming stays prose and later rows just append.
function splitAssistantBlocks(content: string): AssistantBlock[] {
  const lines = content.split("\n");
  const blocks: AssistantBlock[] = [];
  let textStart = 0;

  // Text is pushed only right before a table or at the very end, so a non-empty `blocks`
  // means a table precedes it. Blank lines touching a table are dropped: the table has margins.
  function pushText(end: number) {
    let from = textStart;
    let to = end;
    if (blocks.length > 0) while (from < to && !lines[from].trim()) from++;
    if (end < lines.length) while (to > from && !lines[to - 1].trim()) to--;
    if (from < to || (blocks.length === 0 && end === lines.length)) {
      blocks.push({ text: lines.slice(from, to).join("\n") });
    }
  }

  let i = 0;
  while (i < lines.length) {
    if (isTableRow(lines[i]) && TABLE_SEPARATOR.test(lines[i + 1] ?? "")) {
      pushText(i);
      const head = tableCells(lines[i]);
      const rows: string[][] = [];
      i += 2;
      while (isTableRow(lines[i])) rows.push(tableCells(lines[i++]));
      blocks.push({ head, rows });
      textStart = i;
    } else {
      i++;
    }
  }
  pushText(lines.length);
  return blocks;
}

function AssistantTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    // Focusable so a keyboard user can scroll a table wider than the bubble.
    <div
      role="region"
      aria-label="표"
      tabIndex={0}
      className="my-2 overflow-x-auto rounded-control border border-hairline first:mt-0 last:mb-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <table className="w-full border-collapse text-left text-[13.5px]">
        <thead className="bg-muted/60">
          <tr>
            {head.map((cell, column) => (
              <th key={column} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">
                {renderAssistantContent(cell)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t border-hairline align-top">
              {head.map((_, column) => (
                <td key={column} className="px-3 py-2">
                  {renderAssistantContent(row[column] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Memoized: during streaming the whole thread re-renders on every token, but
// the already-settled bubbles have unchanged (primitive) props, so memo keeps
// them from re-rendering — only the streaming bubble updates.
export const MessageBubble = memo(function MessageBubble({
  role,
  content,
  isLoading = false,
  model,
  copyable = false,
}: MessageBubbleProps) {
  const isUser = role === "user";

  return (
    <div
      className={cn(
        "flex w-full animate-fadeIn flex-col",
        isUser ? "items-end" : "items-start",
      )}
    >
      <div
        className={cn(
          "max-w-[min(42rem,85%)] break-words px-4 py-3 text-[15px] leading-[1.55]",
          isUser
            ? "rounded-card rounded-tr-[4px] bg-primary text-primary-foreground"
            : "rounded-card rounded-tl-[4px] border border-hairline bg-surface text-foreground shadow-e1",
        )}
      >
        {isLoading ? (
          <span className="flex items-center gap-2 text-muted-foreground">
            <Loader2 size={15} className="shrink-0 animate-spin" aria-hidden="true" />
            답변 준비 중...
          </span>
        ) : (
          <>
            {isUser ? (
              <p className="whitespace-pre-wrap">{content}</p>
            ) : (
              splitAssistantBlocks(content).map((block, index) =>
                "head" in block ? (
                  <AssistantTable key={index} {...block} />
                ) : (
                  <p key={index} className="whitespace-pre-wrap">
                    {renderAssistantContent(boldHeadings(block.text))}
                  </p>
                ),
              )
            )}
            {!isUser && model ? (
              <p className="mt-2 text-right font-mono text-[10px] text-subtle">{model}</p>
            ) : null}
          </>
        )}
      </div>
      {copyable && !isUser && !isLoading && content ? <CopyButton text={content} /> : null}
    </div>
  );
});
