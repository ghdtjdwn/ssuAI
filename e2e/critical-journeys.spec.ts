import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    __SSUAI_VITALS__?: {
      cls: number;
      lcp: number | null;
    };
  }
}

const PUBLIC_ROUTES = [
  { path: "/", name: "홈" },
  { path: "/chat", name: "챗봇" },
  { path: "/academics", name: "학사" },
  { path: "/library", name: "도서관" },
  { path: "/campus", name: "캠퍼스" },
] as const;

async function isolateFromLiveServices(page: Page) {
  await page.route("**/api/**", async (route) => {
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        code: "E2E_OFFLINE_FIXTURE",
        message: "브라우저 검증은 외부 학교 시스템을 호출하지 않습니다.",
      }),
    });
  });
}

async function observeWebVitals(page: Page) {
  await page.addInitScript(() => {
    window.__SSUAI_VITALS__ = { cls: 0, lcp: null };

    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!(entry as PerformanceEntry & { hadRecentInput?: boolean }).hadRecentInput) {
          window.__SSUAI_VITALS__!.cls += (entry as PerformanceEntry & { value: number }).value;
        }
      }
    }).observe({ type: "layout-shift", buffered: true });

    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries.at(-1);
      if (last) window.__SSUAI_VITALS__!.lcp = last.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  });
}

for (const route of PUBLIC_ROUTES) {
  test(`${route.name} 화면은 오프라인 상태에서도 탐색 가능하고 심각한 접근성 위반이 없다`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await isolateFromLiveServices(page);
    await page.goto(route.path, { waitUntil: "networkidle" });

    await expect(page).toHaveURL(new RegExp(`${route.path === "/" ? "/?$" : `${route.path}/?$`}`));
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("navigation", { name: /주 메뉴|하단 탭/ }).first()).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const blocking = results.violations.filter(({ impact }) => impact === "critical" || impact === "serious");

    expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);
    expect(pageErrors, `React/browser errors on ${route.path}`).toEqual([]);
  });
}

test("실행 중인 Next 응답은 기본 브라우저 보안 헤더를 보낸다", async ({ request }) => {
  const response = await request.get("/");

  expect(response.ok()).toBe(true);
  expect(response.headers()).toMatchObject({
    "x-frame-options": "DENY",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
  });
});

test("시작 로고는 모바일 첫 진입에만 보이고 화면 이동 때 다시 표시되지 않는다", async ({
  page,
}, testInfo) => {
  await isolateFromLiveServices(page);
  // Hold the first refresh so a fast fixture cannot race the splash assertions.
  let releaseRefresh!: () => void;
  const refresh = new Promise<void>((resolve) => { releaseRefresh = resolve; });
  await page.route("**/api/auth/refresh", async (route) => {
    await refresh;
    await route.fulfill({ status: 401, json: {} });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const splash = page.getByTestId("app-launch-splash");
  const mobile = testInfo.project.name.endsWith("mobile");
  try {
    if (mobile) {
      const brand = splash.getByText("ssuAI", { exact: true });
      await expect(brand).toBeVisible();
      await expect(splash.locator("img")).toHaveCount(0);
      await expect(splash.locator(".launch-brand")).toHaveCSS("animation-name", "launch-settle");
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
      await expect(splash.locator(".launch-brand")).toHaveCSS("animation-name", "none");
      await expect(splash).toHaveCSS("background-color", "rgb(12, 16, 22)");
    } else {
      await expect(splash).toBeHidden();
      await expect(page.getByRole("main")).toBeVisible();
    }
  } finally {
    releaseRefresh();
  }

  await expect(splash).toHaveCount(0, { timeout: 5_000 });

  await page
    .getByRole("navigation", { name: mobile ? "하단 탭" : "주 메뉴" })
    .getByRole("link", { name: "챗봇" })
    .click();
  await expect(page).toHaveURL(/\/chat\/?$/);
  await expect(splash).toHaveCount(0);
});

test("홈의 실험실 Web Vitals 예산을 기록하고 지킨다", async ({ page }, testInfo) => {
  await isolateFromLiveServices(page);
  await observeWebVitals(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.waitForTimeout(1_000);

  const vitals = await page.evaluate(() => window.__SSUAI_VITALS__);
  expect(vitals).toBeDefined();
  expect(vitals!.lcp, "Chromium이 LCP entry를 기록해야 한다").not.toBeNull();

  await testInfo.attach("web-vitals.json", {
    body: Buffer.from(JSON.stringify({ route: "/", mode: "local-offline", ...vitals }, null, 2)),
    contentType: "application/json",
  });

  expect(vitals!.lcp!).toBeLessThanOrEqual(2_500);
  expect(vitals!.cls).toBeLessThanOrEqual(0.1);
});

test("로그인 전 수집 안내를 확인하고 잘못된 링크에서 홈으로 돌아간다", async ({ page }) => {
  await isolateFromLiveServices(page);
  await page.goto("/auth/login");
  await expect(page.getByText(/최대 1년간 보관/)).toBeVisible();
  await expect(page.getByRole("link", { name: "개인정보 처리방침 보기" })).toHaveAttribute("href", "/privacy");
  await page.goto("/missing-launch-page");
  await page.getByRole("link", { name: "오늘의 대시보드로 돌아가기" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("브라우저 저장소를 차단해도 첫 방문자가 채팅 화면을 열 수 있다", async ({ page }) => {
  await isolateFromLiveServices(page);
  await page.addInitScript(() => {
    for (const key of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, key, {
        get() { throw new DOMException("Blocked", "SecurityError"); },
      });
    }
  });
  await page.goto("/chat");
  await expect(page.getByLabel("채팅 메시지")).toBeVisible();
});

test("검색용 주소는 공개 화면만 포함하고 홈 화면 아이콘을 제공한다", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(await robots.text()).toContain("Disallow: /auth/");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/campus</loc>");
  expect(sitemap).not.toMatch(/\/(auth|api|admin|mcp)\b/);
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.start_url).toBe("/");
  expect((await request.get(manifest.icons[0].src)).ok()).toBe(true);
});

test("채팅과 LMS 연결은 수집 안내를 거쳐 선택한 학교 로그인으로만 이동한다", async ({ page }) => {
  await isolateFromLiveServices(page);
  await page.goto("/chat");
  await page.getByRole("button", { name: "u-SAINT 로그인" }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);
  await expect(page.getByText(/최대 1년간 보관/)).toBeVisible();
  await expect(page.getByRole("link", { name: "유세인트로 로그인" })).toHaveAttribute(
    "href", "/api/auth/saint/sso-init",
  );

  await page.goto("/");
  await page.getByRole("button", { name: /서비스 연결 0\/3/ }).click();
  await page.getByRole("button", { name: "LMS 연결", exact: true }).click();
  // Signed out, LMS connects through the u-SAINT sign-in: the LMS-only one gives no web session.
  await expect(page).toHaveURL(/\/auth\/login$/);
  await expect(page.getByRole("link", { name: "유세인트로 로그인" })).toHaveAttribute(
    "href", "/api/auth/saint/sso-init",
  );
});

test("일회용 코드 교환 후 한 번만 로그인하고 연결 해제 시 프로필을 지운다", async ({ page }) => {
  await isolateFromLiveServices(page);
  const calls: string[] = [];
  await page.route("**/api/auth/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    calls.push(request.method() + " " + path);
    const data = path === "/api/auth/me"
      ? { studentId: "demo", name: "테스트", major: null, enrollmentStatus: null }
      : path === "/api/auth/logout" ? null : { accessToken: "fixture", accessTtlSeconds: 900 };
    await route.fulfill({ json: { data, error: null, traceId: "fixture" } });
  });
  await page.route("**/api/mcp/auth/web-session", async (route) => {
    const data = {
      mcpSessionId: "fixture",
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
      availableProviders: ["SAINT"],
      linkedProviders: ["SAINT"],
      providerHealth: { SAINT: "VALID" },
    };
    await route.fulfill({ json: { data, error: null, traceId: "fixture" } });
  });

  await page.goto("/auth/return?code=fixture");
  await expect(page).toHaveURL(/\/$/);
  const profile = page.getByRole("img", { name: "테스트 프로필" });
  await expect(profile.last()).toBeVisible();
  await page.getByRole("button", { name: /서비스 연결 1\/3/ }).click();
  await page.getByRole("button", { name: "u-SAINT 연결 해제" }).click();
  await expect(page.getByRole("button", { name: "u-SAINT 연결", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(profile).toHaveCount(0);
  await expect(page.getByRole("link", { name: "로그인", exact: true })).toBeVisible();
  expect(calls).toEqual([
    "POST /api/auth/exchange",
    "POST /api/auth/refresh",
    "GET /api/auth/me",
    "POST /api/auth/logout",
  ]);
});

test("유세인트 로그인은 이 브라우저만 아는 값으로 시작하고 그 값으로 끝낸다", async ({ page, context }) => {
  await isolateFromLiveServices(page);
  const started: string[] = [];
  let exchangeBody: { code?: string; nonce?: string } = {};
  await page.route("**/api/auth/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/api/auth/saint/sso-init") {
      started.push(url.search);
      // Stands in for the SmartID round trip.
      await route.fulfill({ contentType: "text/html", body: "<title>school</title>" });
      return;
    }
    if (url.pathname === "/api/auth/exchange") exchangeBody = request.postDataJSON();
    const data = url.pathname === "/api/auth/me"
      ? { studentId: "demo", name: "테스트", major: null, enrollmentStatus: null }
      : { accessToken: "fixture", accessTtlSeconds: 900 };
    await route.fulfill({ json: { data, error: null, traceId: "fixture" } });
  });
  const sha256 = (value: string) => page.evaluate(async (text) => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }, value);
  const nonceCookie = async () =>
    (await context.cookies()).find((c) => c.name === "ssuai_login_nonce");

  await page.goto("/auth/login");
  await page.getByRole("link", { name: "유세인트로 로그인" }).click();
  await expect(page).toHaveTitle("school");
  const state = new URLSearchParams(started[0]).get("state")!;
  expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const nonce = (await nonceCookie())!.value;
  await page.goto("/auth/login");
  expect(await sha256(nonce)).toBe(state);

  // Sent back by the backend because the link was followed before the script ran.
  await page.goto("/auth/login?restart=1");
  await expect(page).toHaveTitle("school");
  expect(started).toHaveLength(2);
  // Back from the school page lands on the plain login page, which does not start again.
  await page.goBack();
  await expect(page).toHaveURL(/\/auth\/login$/);
  await expect(page.getByRole("link", { name: "유세인트로 로그인" })).toBeVisible();
  expect(started).toHaveLength(2);
  expect(new URLSearchParams(started[1]).get("state")).not.toBe(state);
  // A failed school authentication must not replay the previous one-time state.
  await page.goto("/auth/return?error=auth_failed");
  await expect(page.getByText("유세인트에 연결하지 못했어요")).toBeVisible();
  expect(started).toHaveLength(2);
  await page.getByRole("link", { name: "SmartID로 다시 로그인" }).click();
  await expect(page).toHaveTitle("school");
  expect(started).toHaveLength(3);
  const retryState = new URLSearchParams(started[2]).get("state");
  expect(retryState).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(retryState).not.toBe(new URLSearchParams(started[1]).get("state"));
  const retryNonce = (await nonceCookie())!.value;

  await page.goto("/auth/return?code=fixture");
  await expect(page).toHaveURL(/\/$/);
  expect(exchangeBody).toEqual({ code: "fixture", nonce: retryNonce });
  expect(await nonceCookie()).toBeUndefined();
});

async function mockAcademicLogin(page: Page) {
  await isolateFromLiveServices(page);
  await page.route("**/api/auth/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const data = path === "/api/auth/me"
      ? { studentId: "demo", name: "테스트", major: null, enrollmentStatus: null }
      : { accessToken: "fixture", accessTtlSeconds: 900 };
    await route.fulfill({ json: { data, error: null, traceId: "fixture" } });
  });
}

test("채팅은 응답 전부터 한 줄로 반응하고 동작 줄이기 설정을 따른다", async ({ page }) => {
  await mockAcademicLogin(page);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/agent/stream", async (route) => {
    await pending;
    await route.fulfill({
      contentType: "text/event-stream",
      body: 'data: {"type":"text","content":"오늘의 메뉴를 확인했어요."}\n\ndata: {"type":"done"}\n\n',
    });
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/chat");
  await page.getByRole("textbox", { name: "채팅 메시지" }).fill("오늘 학식 뭐야?");
  await page.getByRole("button", { name: "메시지 보내기" }).click();
  const progress = page.getByRole("status", { name: "답변 진행 상황" });
  try {
    await expect(progress).toHaveText("생각 중");
    await expect(progress.locator(".chat-signal")).toHaveCSS("animation-name", "chat-breathe");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(progress.locator(".chat-signal")).toHaveCSS("animation-name", "none");
  } finally {
    release();
  }
  await expect(page.getByText("오늘의 메뉴를 확인했어요.")).toBeVisible();
  await expect(progress).toHaveCount(0);
});

test("성적 조회 실패 후 성적만 다시 요청해 복구한다", async ({ page }) => {
  await mockAcademicLogin(page);
  let requests = 0;
  await page.route("**/api/saint/grades**", async (route) => {
    if (++requests === 1) {
      return route.fulfill({
        status: 503,
        json: { data: null, error: { code: "CONNECTOR_UNAVAILABLE", message: "offline" }, traceId: "fixture" },
      });
    }
    const data = { academicRecord: { gpa: 3.75, earnedCredits: 20, requestedCredits: 20 }, history: [] };
    return route.fulfill({ json: { data, error: null, traceId: "fixture" } });
  });
  await page.goto("/academics");
  const grades = page.getByText("누적 성적", { exact: true }).locator("xpath=ancestor::*[contains(@class,'h-full')][1]");
  await grades.getByRole("button", { name: "다시 시도" }).click();
  await expect(grades.getByText("3.75", { exact: false })).toBeVisible();
  expect(requests).toBe(2);
});

test("혼잡 응답(429)을 받은 채플 카드는 오류를 띄우지 않고 기다렸다가 내용을 보여 준다", async ({ page }) => {
  // The page asks again after about 5 and 10 seconds.
  test.setTimeout(90_000);
  await mockAcademicLogin(page);
  let chapelCalls = 0;
  await page.route("**/api/saint/chapel**", async (route) => {
    chapelCalls += 1;
    if (chapelCalls <= 2) {
      await route.fulfill({
        status: 429,
        json: { data: null, error: { code: "UPSTREAM_RATE_LIMITED", message: "busy" }, traceId: "fixture" },
      });
      return;
    }
    const data = {
      year: 2026, semester: "2", available: true, chapelTime: "수 10:30", chapelRoom: "한경직기념관",
      seatNumber: "A-12", absenceAllowedCount: 3, absenceUsedCount: 1, result: null,
      attendances: [], absenceApplications: [],
    };
    await route.fulfill({ json: { data, error: null, traceId: "fixture" } });
  });

  await page.goto("/academics");
  const card = page.getByText("채플", { exact: true }).locator("xpath=ancestor::*[contains(@class,'h-full')][1]");
  await expect.poll(() => chapelCalls).toBe(1);
  // Refused once: still loading, no error and no retry button in this card.
  await page.waitForTimeout(1_500);
  await expect(card.getByRole("button", { name: /다시 시도/ })).toHaveCount(0);
  await expect(card.getByText("채플 시간")).toHaveCount(0);

  const progress = page.getByText("학교에서 학사 정보를 불러오고 있어요.", { exact: false });
  await expect(progress).toBeVisible({ timeout: 8_000 });
  await expect(card.getByText("수 10:30")).toBeVisible({ timeout: 40_000 });
  await expect(card.getByRole("button", { name: /다시 시도/ })).toHaveCount(0);
  expect(chapelCalls).toBe(3);
  await expect(progress).toHaveCount(0);
});
