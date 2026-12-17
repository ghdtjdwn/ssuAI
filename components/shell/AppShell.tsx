"use client";

import {
  Bot,
  Building2,
  GraduationCap,
  Home,
  BookOpen,
  LogIn,
  MessageCircle,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { ChatWidget } from "@/components/chat/ChatWidget";
import { Button } from "@/components/ui/button";
import { useSaintAuth } from "@/hooks/useSaintAuth";
import { AUTH_RETURN_PATH_KEY, SAINT_LOGIN_URL } from "@/lib/api/auth";
import {
  cn,
  formatSeoulAcademicTermLabel,
  millisecondsUntilNextSeoulMidnight,
} from "@/lib/utils";

import { AppLaunchSplash } from "./AppLaunchSplash";
import { ConnectionBadge } from "./ConnectionsPanel";
import { ThemeToggle } from "./ThemeToggle";

interface NavItem {
  href: string;
  label: string;
  icon: typeof Home;
}

const NAV: NavItem[] = [
  { href: "/", label: "홈", icon: Home },
  { href: "/chat", label: "챗봇", icon: MessageCircle },
  { href: "/academics", label: "학사", icon: GraduationCap },
  { href: "/library", label: "도서관", icon: BookOpen },
  { href: "/campus", label: "캠퍼스", icon: Building2 },
];

const TITLES: Record<string, string> = {
  "/": "홈",
  "/chat": "챗봇",
  "/academics": "학사",
  "/library": "도서관",
  "/campus": "캠퍼스",
  "/privacy": "개인정보 처리방침",
};

/**
 * Static routes may stay cached for days. Keep the server and first client
 * render deterministic, then publish the live Seoul date after hydration and
 * refresh it at the next Seoul midnight.
 */
function useTodayLabel(): string | null {
  const [label, setLabel] = useState<string | null>(null);

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const refresh = () => {
      const now = new Date();
      setLabel(formatSeoulAcademicTermLabel(now));
      timeout = setTimeout(refresh, millisecondsUntilNextSeoulMidnight(now) + 1_000);
    };

    refresh();
    return () => {
      if (timeout) clearTimeout(timeout);
    };
  }, []);

  return label;
}

function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function Avatar() {
  const { user, isAuthenticated } = useSaintAuth();
  const initial = isAuthenticated && user?.name ? user.name.charAt(0) : null;
  return (
    <span
      role="img"
      aria-label={initial ? `${user?.name} 프로필` : "비로그인"}
      className={cn(
        "flex h-9 w-9 items-center justify-center rounded-control text-[13px] font-bold",
        initial ? "bg-primary text-white" : "border border-border bg-surface text-subtle",
      )}
    >
      {initial ?? <UserRound size={17} aria-hidden />}
    </span>
  );
}

/** Signed out: a visible sign-in button (phones hide the connection label); otherwise the avatar. */
function HeaderAccount() {
  const { isAuthenticated, isLoading } = useSaintAuth();
  if (isLoading || isAuthenticated) return <Avatar />;
  return (
    <Button asChild className="px-3">
      <Link href={SAINT_LOGIN_URL}>
        <LogIn size={16} aria-hidden />
        로그인
      </Link>
    </Button>
  );
}

function SidebarProfile() {
  const { user, isAuthenticated } = useSaintAuth();
  return (
    <div className="flex items-center gap-3 border-t border-hairline px-4 py-4">
      <Avatar />
      <div className="min-w-0">
        <p className="truncate text-[13px] font-bold text-foreground">
          {isAuthenticated ? user?.name : "로그인 필요"}
        </p>
        <p className="truncate text-[11.5px] text-subtle">
          {isAuthenticated ? (user?.major ?? user?.studentId) : "u-SAINT 연결에서 로그인"}
        </p>
      </div>
    </div>
  );
}

/**
 * App shell: 246px sidebar + top bar on lg+, top bar + bottom tab bar below lg.
 * Auth/return popup routes render bare (no chrome).
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const todayLabel = useTodayLabel();

  const bare = pathname.startsWith("/auth/") || pathname.startsWith("/mcp/auth/");

  // Every sign-in entry leaves an app page for /auth/login, so the last app page seen is where
  // /auth/return should bring the student back.
  // shortcut: a query-only change on the same path is not recorded; listen to search params if one matters.
  useEffect(() => {
    if (bare) return;
    try {
      sessionStorage.setItem(AUTH_RETURN_PATH_KEY, pathname + window.location.search);
    } catch {
      // Storage can be blocked; the return page then opens home.
    }
  }, [bare, pathname]);

  if (bare) {
    return <>{children}</>;
  }

  const title = TITLES[pathname] ?? NAV.find((n) => isActive(pathname, n.href))?.label ?? "ssuAI";

  return (
    <div className="flex min-h-dvh">
      <AppLaunchSplash />
      {/* Desktop sidebar */}
      <aside
        data-app-shell-region
        className="fixed inset-y-0 left-0 z-30 hidden w-[246px] flex-col border-r border-hairline bg-surface lg:flex"
      >
        <div className="flex items-center gap-3 px-5 py-5">
          <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-primary shadow-[0_2px_8px_rgba(11,77,162,.28)]">
            <Bot size={20} className="text-white" aria-hidden />
          </span>
          <div>
            <p className="text-[15px] font-extrabold leading-tight text-foreground">ssuAI</p>
            <p className="text-[11px] leading-tight text-subtle">숭실대 어시스턴트</p>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3 pt-2" aria-label="주 메뉴">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "press flex h-[42px] items-center gap-3 rounded-[11px] px-3 text-[13.5px] transition-colors",
                  active
                    ? "bg-primary-soft font-bold text-primary-soft-foreground"
                    : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon size={20} aria-hidden strokeWidth={active ? 2.4 : 2} />
                {label}
              </Link>
            );
          })}
        </nav>
        <SidebarProfile />
      </aside>

      <div data-app-shell-region className="flex min-w-0 flex-1 flex-col lg:pl-[246px]">
        {/* Top bar */}
        <header className="sticky top-0 z-20 border-b border-hairline bg-background/85 backdrop-blur">
          <div className="flex h-[60px] items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              {/* Mobile logo */}
              <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-primary lg:hidden">
                <Bot size={19} className="text-white" aria-hidden />
              </span>
              <div className="min-w-0">
                <h1 className="truncate text-[17px] font-extrabold leading-tight text-foreground">
                  {/* Phones: the brand on home, the screen name elsewhere (the tab bar shows which). */}
                  <span className="lg:hidden">{pathname === "/" ? "ssuAI" : title}</span>
                  <span className="hidden lg:inline">{title}</span>
                </h1>
                <p className="truncate text-[11.5px] leading-tight text-subtle">
                  {todayLabel ?? "오늘의 캠퍼스"}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <ConnectionBadge />
              <ThemeToggle />
              <HeaderAccount />
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 lg:pb-10">
          {children}
          {/* The chat page fills the viewport; a footer below it would scroll the whole page. */}
          {pathname === "/chat" ? null : (
            <footer className="mt-10 border-t border-hairline pt-4 text-[11.5px] text-subtle">
              <p className="mb-1">숭실대학교 공식 서비스가 아닌 학생 개인 프로젝트예요.</p>
              <Link href="/privacy" className="hover:text-muted-foreground hover:underline">
                개인정보 처리방침
              </Link>
            </footer>
          )}
        </main>

        {/* /chat already is the conversation; the floating window would open a second copy. */}
        {pathname === "/chat" ? null : <ChatWidget />}

        {/* Mobile bottom tab bar */}
        <nav
          aria-label="하단 탭"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          <div className="grid grid-cols-5">
            {NAV.map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-[67px] flex-col items-center justify-center gap-1 text-[12.5px]",
                    active ? "font-bold text-primary" : "font-medium text-subtle",
                  )}
                >
                  <Icon
                    size={26}
                    aria-hidden
                    strokeWidth={active ? 2.5 : 2}
                    fill={active ? "currentColor" : "none"}
                    fillOpacity={active ? 0.15 : 0}
                  />
                  {label}
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
