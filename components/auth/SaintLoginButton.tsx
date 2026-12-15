"use client";

import { LogIn } from "lucide-react";

import { Button } from "@/components/ui/button";
import { SAINT_LOGIN_URL } from "@/lib/api/auth";

interface SaintLoginButtonProps {
  label?: string;
  className?: string;
}

export function SaintLoginButton({
  label = "유세인트로 로그인",
  className,
}: SaintLoginButtonProps) {
  function handleClick() {
    window.location.href = SAINT_LOGIN_URL;
  }

  return (
    <Button onClick={handleClick} className={className}>
      <LogIn className="h-4 w-4" aria-hidden="true" />
      {label}
    </Button>
  );
}
