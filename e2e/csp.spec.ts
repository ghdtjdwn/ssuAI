import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    __CSP_VIOLATIONS__?: string[];
  }
}

const DORM_ORIGIN = "https://ssudorm.ssu.ac.kr:444";

// Every route under app/ a visitor can open. /admin renders the not-found page without a session.
const ROUTES = [
  "/",
  "/chat",
  "/academics",
  "/library",
  "/campus",
  "/privacy",
  "/auth/login",
  "/auth/return",
  "/mcp/auth/library",
  "/admin",
  "/no-such-page",
];

async function stubExternalServices(page: Page, signedIn = false) {
  const dorm = { requested: false };
  await page.route("**/api/**", async (route) => {
    const blocked = route.request().url().includes("/api/dorm/meals/this-week");
    await route.fulfill({
      status: blocked ? 502 : 503,
      contentType: "application/json",
      body: JSON.stringify(
        blocked
          ? { data: null, error: { code: "SOURCE_ACCESS_BLOCKED", message: "e2e" }, traceId: "e2e" }
          : { code: "E2E_OFFLINE_FIXTURE", message: "e2e" },
      ),
    });
  });
  if (signedIn) {
    await page.route("**/api/auth/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      const data = path === "/api/auth/me"
        ? { studentId: "demo", name: "테스트", major: null, enrollmentStatus: null }
        : { accessToken: "fixture", accessTtlSeconds: 900 };
      await route.fulfill({ json: { data, error: null, traceId: "e2e" } });
    });
    await page.route("**/api/mcp/auth/web-session", async (route) => {
      const data = {
        mcpSessionId: "fixture",
        expiresAt: new Date(Date.now() + 900_000).toISOString(),
        availableProviders: ["SAINT"],
        linkedProviders: ["SAINT"],
        providerHealth: { SAINT: "VALID" },
      };
      await route.fulfill({ json: { data, error: null, traceId: "e2e" } });
    });
  }
  // A request that reaches this handler passed the CSP check; nothing leaves the machine.
  await page.route(`${DORM_ORIGIN}/**`, async (route) => {
    dorm.requested = true;
    await route.fulfill({ contentType: "text/html", body: "<p>stub</p>" });
  });
  await page.route("https://cdn.jsdelivr.net/**", (route) =>
    route.fulfill({ contentType: "text/css", body: "" }),
  );
  return dorm;
}

async function recordViolations(page: Page) {
  const consoleMessages: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) consoleMessages.push(message.text());
  });
  await page.addInitScript(() => {
    window.__CSP_VIOLATIONS__ = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__CSP_VIOLATIONS__!.push(`${event.violatedDirective} blocked ${event.blockedURI} at ${event.sourceFile}:${event.lineNumber} ${event.sample}`);
    });
  });
  return async () => [
    ...(await page.evaluate(() => window.__CSP_VIOLATIONS__ ?? [])),
    ...consoleMessages,
  ];
}

test("응답에 Content-Security-Policy 헤더가 있다", async ({ request }) => {
  const response = await request.get("/");

  expect(response.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
});

for (const [path, signedIn] of ROUTES.flatMap((route) => [[route, false], [route, true]] as const)) {
  test(`${path} 화면은 CSP 위반이 없다 (${signedIn ? "로그인" : "비로그인"})`, async ({ page }) => {
    await stubExternalServices(page, signedIn);
    const violations = await recordViolations(page);

    await page.goto(path, { waitUntil: "networkidle" });
    if (path === "/chat" && signedIn) {
      await page.getByRole("textbox", { name: "채팅 메시지" }).fill("안녕");
      await page.getByRole("button", { name: "메시지 보내기" }).click();
    }
    // Not mouse.wheel: mobile WebKit does not support it.
    await page.evaluate(() => window.scrollTo(0, 4000));
    await page.waitForLoadState("networkidle");

    expect(await violations()).toEqual([]);
  });
}

test("기숙사 식단 iframe은 CSP에 막히지 않는다", async ({ page }) => {
  const dorm = await stubExternalServices(page);
  const violations = await recordViolations(page);

  await page.goto("/campus", { waitUntil: "networkidle" });
  const frame = page.locator(`iframe[src^="${DORM_ORIGIN}"]`);
  await frame.scrollIntoViewIfNeeded();
  await expect(frame).toBeAttached();
  await expect.poll(() => dorm.requested).toBe(true);

  expect(await violations()).toEqual([]);
});
