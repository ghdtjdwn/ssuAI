import { Bot, LogIn } from "lucide-react";
import Link from "next/link";

import { SaintSsoLink } from "@/components/auth/SaintSsoLink";
import { Button } from "@/components/ui/button";

// Prevent Vercel edge caching so the post-SSO return always renders with the
// latest JS bundles rather than a stale cached HTML shell (same class of bug
// previously fixed for / and /chat).
export const dynamic = "force-dynamic";

export const metadata = {
  title: "SmartID 로그인",
};

export default async function AuthLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ provider?: string | string[]; restart?: string | string[] }>;
}) {
  const { provider, restart } = await searchParams;
  const isLms = provider === "lms";
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-12 sm:px-6">
      <div className="w-full max-w-md animate-fadeUp rounded-card border border-hairline bg-surface p-8 shadow-e2">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-[11px] bg-primary shadow-[0_2px_8px_rgba(11,77,162,.28)]">
            <Bot size={22} className="text-white" aria-hidden />
          </span>
          <div>
            <p className="text-[15px] font-extrabold leading-tight text-foreground">ssuAI</p>
            <p className="text-[11px] leading-tight text-subtle">숭실대 어시스턴트</p>
          </div>
        </div>

        <h1 className="mt-7 text-[23px] font-bold text-foreground">SmartID 로그인</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          숭실대학교 비공식 서비스(학생 개인 프로젝트)예요. 비밀번호는 학교 SmartID 화면에 입력하고,
          ssuAI는 저장하지 않아요.
        </p>

        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          로그인하면 학번·이름·학과·학적 상태를 받고, 접속 기록과 AI 챗봇 대화를 최대 1년간 보관해요. 챗봇
          대화는 답을 만들려고 미국의 Anthropic에 보내요.{" "}
          <Link href="/privacy" className="font-semibold text-primary underline underline-offset-2">
            개인정보 처리방침 보기
          </Link>
        </p>
        {isLms ? (
          <Button asChild className="mt-5 w-full">
            <a href="/api/auth/lms/sso-init">
              <LogIn className="h-4 w-4" aria-hidden />
              LMS로 로그인
            </a>
          </Button>
        ) : (
          <SaintSsoLink autoStart={restart === "1"} />
        )}

        <p className="mt-5 border-t border-hairline pt-4 text-xs leading-relaxed text-subtle">
          로그인하지 않아도{" "}
          <Link href="/" className="font-semibold text-primary underline underline-offset-2">
            대시보드
          </Link>
          의 공개 기능은 쓸 수 있어요.
        </p>
      </div>
    </main>
  );
}
