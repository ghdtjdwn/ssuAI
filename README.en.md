# ssuAI

[![CI](https://github.com/ghdtjdwn/ssuAI/actions/workflows/ci.yml/badge.svg)](https://github.com/ghdtjdwn/ssuAI/actions/workflows/ci.yml)
[![Security](https://github.com/ghdtjdwn/ssuAI/actions/workflows/security.yml/badge.svg)](https://github.com/ghdtjdwn/ssuAI/actions/workflows/security.yml)
[![CodeQL](https://github.com/ghdtjdwn/ssuAI/actions/workflows/codeql.yml/badge.svg)](https://github.com/ghdtjdwn/ssuAI/actions/workflows/codeql.yml)

[한국어](README.md) · **English**

A Next.js application that brings public campus information, private academic/LMS/library data,
and approval-gated AI actions into one web experience. It provides dashboards and an SSE chat UI
without exposing server credentials to the browser.

[Live app](https://ssuai.vercel.app) · [Chat](https://ssuai.vercel.app/chat) ·
[Documentation map](docs/README.md)

![ssuAI home with a daily briefing and user-configurable dashboard widgets](docs/assets/dashboard.png)

## Role in the platform

| Service | Responsibility | Repository |
| --- | --- | --- |
| **ssuAI** | **User interface, same-origin BFF, authentication state, and SSE/HITL UX** | This repository |
| ssuAgent | LangGraph routing, conversation state, and HITL orchestration | [ghdtjdwn/ssuAgent](https://github.com/ghdtjdwn/ssuAgent) |
| ssuMCP | Campus domain logic, MCP/REST contracts, authentication, and state changes | [ghdtjdwn/ssuMCP](https://github.com/ghdtjdwn/ssuMCP) |
| ssu-ai-service | Isolated embedding-request gateway | [ghdtjdwn/ssu-ai-service](https://github.com/ghdtjdwn/ssu-ai-service) |

This repository owns only the frontend and BFF boundary. `ssuMCP` owns university integrations and
data consistency; `ssuAgent` owns natural-language routing and conversation checkpoints.

## Product flows

| User path | Capability | Trust boundary |
| --- | --- | --- |
| Public lookups | Meals, notices, facilities, calendar, books, and live seat status | Only credential-free GET/SSE may call the backend origin directly |
| Connected dashboard | Schedule, grades, graduation, chapel, scholarships, LMS, and loans | Access token stays in memory; refresh and provider sessions remain same-origin |
| AI chat (u-SAINT signed-in users only) | Domain handoff, tool progress, and streamed answers. When signed out, the panel shows a login notice and disables the composer. A rejected approval request shows a guidance message (login expired, already handled) instead of the raw error | A server route injects the agent key and verified principal |
| State changes | Seat actions and LMS exports | A `prepare` result is shown before user approval triggers `resume/confirm` |
| MCP client library sign-in | The library sign-in page (`/mcp/auth/library`) that an MCP client such as Claude Desktop opens through `start_auth` | Credentials go only to ssuMCP and are not stored by this app |
| Privacy notice | [`/privacy`](https://ssuai.vercel.app/privacy) (Korean): processed items, retention, overseas transfer. Linked from every page footer and the sign-in page | Static page |

Home, academics, library, campus, and chat share a desktop sidebar and mobile bottom navigation.
The design and accessibility decisions are recorded in the [UI redesign ADR](docs/adr/0010-ui-redesign.md)
(Korean).

### One codebase for desktop and mobile

ssuAI is one responsive Next.js web application rather than separate web and native-mobile codebases.
At Tailwind's `lg` breakpoint, `AppShell` replaces the 246px fixed desktop sidebar with a mobile top bar
and five bottom tabs; the mobile navigation also respects `safe-area-inset-bottom`. Data and state stay
shared while the home widgets change from three columns to one and the weekly timetable changes from a
five-day grid to a today-first list.

Mobile browsers use a `device-width` viewport, `dvh`-based chat sizing, and 16px inputs. This avoids iOS
focus zoom without disabling pinch zoom. Desktop and mobile therefore ship as one deployment and vary
only in navigation and presentation for the available width.

### Downloading all LMS course materials from chat

After a natural-language request, `ssuAgent` hands off to the LMS domain, verifies authentication and the
term list, and starts the asynchronous export through `ssuMCP`. The final restricted link is rendered as
a download action only when its origin and path pass the allow-list; other links remain plain text.

![The ssuAI chat prepares an export of all LMS course materials and returns a download button](docs/assets/chat-lms-export-download.png)

<details>
<summary>More product screens</summary>

Names and personal academic, financial, loan, and seat values are de-identified in public images.

| Mobile home | Mobile chat | Mobile academics |
| --- | --- | --- |
| ![Mobile home with the AI briefing and priority cards in one column](docs/assets/mobile-home.png) | ![Mobile chat with bottom navigation and suggested questions](docs/assets/mobile-chat.png) | ![Mobile academics with personal completion values de-identified](docs/assets/mobile-academics.png) |

| Live library seats | Academic dashboard |
| --- | --- |
| ![Live library-seat status and book search](docs/assets/dashboard-library.png) | ![Graduation, grades, and chapel status](docs/assets/dashboard-academic.png) |

| Campus information | Connected services |
| --- | --- |
| ![Meals, notices, calendar, and facility search](docs/assets/dashboard-campus.png) | ![u-SAINT, LMS, and library connection status](docs/assets/service-connections.png) |

| Seat reservation approval | Completed after approval |
| --- | --- |
| ![The chat asks for approval before reserving a seat](docs/assets/chat-seat-approval.png) | ![The reservation completes after explicit approval](docs/assets/chat-seat-reserved.png) |

</details>

## Architecture

![ssuAI frontend architecture showing the public direct path and same-origin authentication and agent proxy boundary](docs/assets/architecture.svg)

Public GET/SSE requests may call the backend origin directly to avoid an unnecessary Vercel function
hop. Requests carrying cookies, bearer tokens, API keys, or `/api/agent/*` traffic always stay on
same-origin server paths. This keeps public CORS from expanding into authenticated surfaces while
reducing latency for public data. See the [frontend architecture](docs/architecture.md) for details.

## Engineering evidence

| Problem | Implementation and verification |
| --- | --- |
| Public-read optimization expanding the authentication boundary | Separate public GET/SSE allow-list and server-only proxy — [ADR 0087](docs/adr/0087-public-direct-origin-sse.md) · [boundary tests](lib/api/public-origin.test.ts) |
| Browser cookies disappearing during an SSO redirect | Exchange a single-use code in a 200 response — [ADR 0089](docs/adr/0089-sso-code-exchange.md) · [return-page tests](app/auth/return/page.test.tsx) |
| UI connection state disagreeing with real MCP grants | Treat backend grants as authoritative and issue sessions through single-flight — [ADR 0099](docs/adr/0099-authoritative-web-session-grants.md) |
| HITL state or final links disappearing after a stream settles | Stable-thread SSE, resume endpoint, and restricted safe-link rendering — [chat tests](components/chat/ChatPanel.test.tsx) · [message tests](components/chat/MessageBubble.test.tsx) |
| Browser control of the agent key, principal, or limiter identity | Server route verifies the bearer and signs a pseudonymous client identity — [ADR 0086](docs/adr/0086-server-side-principal.md) · [proxy tests](lib/server/agentProxy.test.ts) |
| Long-lived conversation capabilities with no deletion path | Strict proxy body/ID boundaries and an ownership-checked delete relay — [agent client](lib/api/agent.ts) |
| Chat turns continuing after the browser leaves | Pass `request.signal` for `/agent/stream` only and enable cancellation for that function in `vercel.json` — [proxy tests](lib/server/agentProxy.test.ts) · [`vercel.json`](vercel.json) |
| UI behavior that only works by accident locally | Dependency audit, lint, TypeScript, Vitest, production build, and the Playwright browser gate are all required — [CI workflow](.github/workflows/ci.yml) |
| Static security regressions and leaked secrets | CodeQL v4 JS/TS analysis and gitleaks scanning — [CodeQL](.github/workflows/codeql.yml) · [Security](.github/workflows/security.yml) |

The main stack is Next.js 16 (App Router), React 19, TypeScript 6, TanStack Query, Tailwind CSS, Radix UI,
Vitest, Testing Library, Playwright, axe-core, and Vercel.

## Local development and verification

Use Node.js 24 (`.nvmrc`) and pnpm 10. The app can target the public ssuMCP deployment without a local backend.

```bash
git clone https://github.com/ghdtjdwn/ssuAI.git
cd ssuAI
cp .env.example .env.local
pnpm install --frozen-lockfile
pnpm dev
```

To run without a local ssuMCP, replace the active localhost value in `.env.local` with the public
backend:

```dotenv
NEXT_PUBLIC_SSUAI_API_BASE=https://ssumcp.duckdns.org
NEXT_PUBLIC_BACKEND_ORIGIN=https://ssumcp.duckdns.org
```

```bash
pnpm audit:dependencies
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

`test:e2e` checks the five core routes in desktop and mobile Chromium. It requires zero browser/React
`pageerror` events, rejects critical or serious WCAG 2.0/2.1 A/AA axe violations, and applies
laboratory LCP ≤2.5 s and CLS ≤0.1 budgets to the home page, and verifies the default browser security headers. School API calls are blocked by an
explicit 503 fixture, so the suite does not touch
student data or real upstream state. It starts a fresh verification server by default; set
`E2E_REUSE_SERVER=true` only when intentionally testing an already running ssuAI server. Failures
retain traces, screenshots, and Web Vitals JSON as test artifacts.

These checks are regression evidence for a local production build, not field RUM, authenticated-
journey, or school-system availability evidence. Service-specific conditions and claim boundaries
are recorded in [`docs/verification-boundary.md`](docs/verification-boundary.md).
A passing CI `pnpm audit:dependencies` (`pnpm audit --audit-level moderate`) is likewise a point-in-time
registry advisory result, not a runtime penetration test.

To run the secret scan before each commit locally, install [gitleaks](https://github.com/gitleaks/gitleaks) and
register the pre-commit hook with `pnpm lefthook install` (`lefthook.yml`, `.gitleaks.toml`). This is optional;
the gitleaks workflow in CI runs regardless.

See [`.env.example`](.env.example) for public versus server-only variables. To restrict the chat to signed-in users, set `AGENT_REQUIRE_LOGIN=true` on the server (production does);
`/api/agent/*` requests without a verified user are then rejected with 401 `login_required` (`lib/server/agentProxy.ts`). Production proxy targets
and secrets must be verified with Vercel configuration; localhost defaults do not describe production.

## Deployment and privacy

- The app is deployed on Vercel. Production proxy targets and `AGENT_API_KEY` are server-only Vercel
  environment variables.
- The chat proxy forwards the visitor's country and city, as set by Vercel, to ssuAgent
  (`X-Agent-Geo-*`). The raw IP address is not forwarded. ssuAgent uses the values in its access records.
- What is stored about conversations and access, and for how long, is in ssuAgent's
  [stored data document](https://github.com/ghdtjdwn/ssuAgent/blob/main/docs/privacy.md) (Korean). The
  notice shown to users is the [privacy page](https://ssuai.vercel.app/privacy) (`app/privacy/page.tsx`).

## Documentation

- [Documentation map](docs/README.md)
- [Product scope](docs/product.md) (Korean)
- [Frontend architecture](docs/architecture.md) (Korean)
- [Security boundary](docs/security.md) (Korean)
- [Production failures and regression prevention](docs/troubleshooting.md)
- [Verification scope and claim boundaries](docs/verification-boundary.md)
- [Architecture decision records](docs/adr/) (Korean)
- [ssuMCP tool contract](https://github.com/ghdtjdwn/ssuMCP/blob/main/docs/mcp-tools.md) (Korean)

## Scope and limitations

- This is not an official Soongsil University service and cannot guarantee upstream availability.
- Private views and state changes require a valid university account and provider connection.
- The AI chat is available only to u-SAINT signed-in users.
- The dormitory site blocks server access, so the weekly dorm meal shows a notice and a link to the dormitory site instead of a menu.
- CI verifies the code build and tests, not Vercel environment wiring or external end-to-end health.

## License

[MIT](LICENSE)
