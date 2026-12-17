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
          ssuAI는 숭실대학교가 운영하지 않는 비공식 서비스로, 학생 개인 프로젝트예요. 학교 로그인은 내
          시간표·성적·LMS 과제를 나에게 보여 주려고 써요. 비밀번호는 이 사이트가 아니라 학교 SmartID
          로그인 화면에 입력하고, 본인 확인 후 돌아오면 바로 볼 수 있어요. 학교 비밀번호는 저장하지
          않아요. 도서관 연결은 따로 하며, 이때는 이 사이트에서 학번과 비밀번호(유세인트와 같은 비밀번호)를 받아 도서관
          로그인에만 쓰고 저장하지 않아요.
        </p>

        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
          로그인하면 학번·이름·학과·학적 상태를 받아요. 학번과 연결된 접속 시각, 이용한 기능,
          처리 결과 등 접속 기록은 1년간 보관해요. AI 챗봇 대화는 최대 1년간 보관하며, 답을 만들려고 학교
          시스템에서 조회한 성적 같은 결과를 포함한 대화 내용을 미국의 Anthropic에 보내요.{" "}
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
          의 공개 기능(학식, 기숙사, 시설, 도서관 좌석·도서)은 그대로 쓸 수 있어요. AI 챗봇은 로그인한 뒤
          쓸 수 있어요.
        </p>
      </div>
    </main>
  );
}
