import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/ui/toast";

import { useSaintSessionGuard } from "./useSaintSessionGuard";

const logout = vi.fn(() => Promise.resolve());

vi.mock("./useSaintAuth", () => ({
  useSaintAuth: () => ({ logout }),
}));

function Card({ errorCode }: { errorCode?: string }) {
  useSaintSessionGuard(errorCode);
  return null;
}

it("logs out and explains the expiry once, however many cards notice it", () => {
  const { rerender } = render(
    <ToastProvider>
      <Card />
      <Card />
    </ToastProvider>,
  );
  expect(logout).not.toHaveBeenCalled();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();

  rerender(
    <ToastProvider>
      <Card errorCode="SAINT_SESSION_EXPIRED" />
      <Card errorCode="SAINT_SESSION_EXPIRED" />
    </ToastProvider>,
  );

  expect(logout).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("status")).toHaveTextContent(
    "로그인이 만료되었어요. 다시 로그인해 주세요.",
  );
});
