import { AlertCircle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export { getErrorStateDetails, type ErrorStateDetails } from "./error-state.utils";

interface ErrorStateProps {
  code: string;
  message: string;
  traceId: string;
  onRetry?: () => void;
  className?: string;
}

function userMessage(code: string, message: string) {
  if (code.startsWith("HTTP_5")) {
    return "서버가 일시적으로 응답하지 않습니다. 잠시 후 다시 시도해주세요.";
  }
  switch (code) {
    case "CONNECTOR_TIMEOUT":
      return "응답이 너무 오래 걸렸습니다. 잠시 후 다시 시도해주세요.";
    case "CONNECTOR_UNAVAILABLE":
      return "외부 서비스가 일시적으로 응답하지 않습니다.";
    case "LIBRARY_SESSION_REQUIRED":
      return "도서관 연동이 필요합니다. 도서관 좌석 카드에서 '도서관 연동' 버튼을 눌러주세요.";
    case "CHAT_UNAVAILABLE":
      return "지금은 AI 응답이 잠시 어려워요. 조금 있다가 다시 물어봐 주세요.";
    case "VALIDATION_FAILED":
      return "입력값을 확인해주세요.";
    case "INVALID_ENVELOPE":
      return "백엔드 응답 형식이 올바르지 않습니다.";
    case "NETWORK_ERROR":
      return "서버에 연결하지 못했어요. 인터넷 연결을 확인하고 잠시 후 다시 시도해주세요.";
    // The backend's default messages for these codes are English.
    case "INTERNAL_ERROR":
      return "서버에 문제가 생겼어요. 잠시 후 다시 시도해주세요.";
    case "NOT_FOUND":
      return "요청한 내용을 찾을 수 없어요.";
    case "METHOD_NOT_ALLOWED":
      return "지원하지 않는 요청이에요. 잠시 후 다시 시도해주세요.";
    case "CONFIG_ERROR":
      return message || "프론트엔드 환경 설정이 누락되었습니다.";
    default:
      return message || "알 수 없는 오류가 발생했습니다.";
  }
}

export function ErrorState({ code, message, traceId, onRetry, className }: ErrorStateProps) {
  const canRetry = code !== "VALIDATION_FAILED" && onRetry;

  return (
    <div
      className={cn(
        "flex flex-col gap-4 rounded-md border border-destructive/30 bg-destructive/5 p-4",
        className,
      )}
    >
      <div className="flex gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium text-foreground">{userMessage(code, message)}</p>
        </div>
      </div>
      {canRetry ? (
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          다시 시도
        </Button>
      ) : null}
      <details className="text-xs text-muted-foreground">
        <summary className="w-fit cursor-pointer">문의할 때 알려 주세요</summary>
        <p className="mt-1 font-mono">{code}</p>
        {traceId ? <p className="font-mono">traceId: {traceId}</p> : null}
      </details>
    </div>
  );
}
