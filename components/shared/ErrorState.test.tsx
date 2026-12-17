import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ErrorState } from "./ErrorState";

describe("ErrorState", () => {
  it.each([
    ["CONNECTOR_TIMEOUT", "응답이 너무 오래 걸렸습니다. 잠시 후 다시 시도해주세요."],
    ["CONNECTOR_UNAVAILABLE", "외부 서비스가 일시적으로 응답하지 않습니다."],
    ["CHAT_UNAVAILABLE", "지금은 AI 응답이 잠시 어려워요. 조금 있다가 다시 물어봐 주세요."],
    ["VALIDATION_FAILED", "입력값을 확인해주세요."],
    ["INVALID_ENVELOPE", "백엔드 응답 형식이 올바르지 않습니다."],
    ["NETWORK_ERROR", "서버에 연결하지 못했어요. 인터넷 연결을 확인하고 잠시 후 다시 시도해주세요."],
    ["INTERNAL_ERROR", "서버에 문제가 생겼어요. 잠시 후 다시 시도해주세요."],
    ["NOT_FOUND", "요청한 내용을 찾을 수 없어요."],
    ["METHOD_NOT_ALLOWED", "지원하지 않는 요청이에요. 잠시 후 다시 시도해주세요."],
    ["CONFIG_ERROR", "프론트엔드 환경 설정이 누락되었습니다."],
    ["UNKNOWN_ERROR", "알 수 없는 오류가 발생했습니다."],
  ])("renders the user-facing message for %s", (code, expectedMessage) => {
    render(<ErrorState code={code} message="" traceId="trace-1" />);

    expect(screen.getByText(expectedMessage)).toBeInTheDocument();
    expect(screen.getByText(code)).toBeInTheDocument();
    expect(screen.getByText("traceId: trace-1")).toBeInTheDocument();
  });

  it("keeps the code and traceId inside a collapsed disclosure", () => {
    const { container } = render(<ErrorState code="INTERNAL_ERROR" message="Internal server error" traceId="t-9" />);

    const details = container.querySelector("details");
    expect(details).not.toHaveAttribute("open");
    expect(details).toHaveTextContent("문의할 때 알려 주세요");
    expect(details).toHaveTextContent("t-9");
    expect(screen.queryByText("Internal server error")).not.toBeInTheDocument();
  });

  it("calls onRetry from the retry button when retry is allowed", async () => {
    const onRetry = vi.fn();

    render(<ErrorState code="NETWORK_ERROR" message="" traceId="" onRetry={onRetry} />);
    screen.getByRole("button", { name: "다시 시도" }).click();

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("does not render retry for validation errors", () => {
    render(<ErrorState code="VALIDATION_FAILED" message="" traceId="" onRetry={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
  });
});
