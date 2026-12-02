# ssuAI

[![CI](https://github.com/ghdtjdwn/ssuAI/actions/workflows/ci.yml/badge.svg)](https://github.com/ghdtjdwn/ssuAI/actions/workflows/ci.yml)
[![Security](https://github.com/ghdtjdwn/ssuAI/actions/workflows/security.yml/badge.svg)](https://github.com/ghdtjdwn/ssuAI/actions/workflows/security.yml)
[![CodeQL](https://github.com/ghdtjdwn/ssuAI/actions/workflows/codeql.yml/badge.svg)](https://github.com/ghdtjdwn/ssuAI/actions/workflows/codeql.yml)

**한국어** · [English](README.en.md)

공개 캠퍼스 정보, 개인 학사·LMS·도서관 데이터, 승인 기반 AI 작업을 하나의 웹 경험으로 연결한
Next.js 애플리케이션이다. 브라우저에 비밀 값을 노출하지 않으면서 대시보드와 SSE 챗봇을 제공한다.

[라이브 앱](https://ssuai.vercel.app) · [챗봇](https://ssuai.vercel.app/chat) ·
[문서 지도](docs/README.md)

![ssuAI 홈 — 오늘의 브리핑과 사용자가 구성할 수 있는 위젯 대시보드](docs/assets/dashboard.png)

## 플랫폼에서 맡는 역할

| 서비스 | 책임 | 저장소 |
| --- | --- | --- |
| **ssuAI** | **사용자 화면, same-origin BFF, 인증 상태와 SSE/HITL UX** | 현재 저장소 |
| ssuAgent | LangGraph 라우팅, 대화 상태, HITL 오케스트레이션 | [ghdtjdwn/ssuAgent](https://github.com/ghdtjdwn/ssuAgent) |
| ssuMCP | 캠퍼스 도메인 로직, MCP/REST 계약, 인증과 상태 변경 | [ghdtjdwn/ssuMCP](https://github.com/ghdtjdwn/ssuMCP) |
| ssu-ai-service | 격리된 임베딩 요청 게이트웨이 | [ghdtjdwn/ssu-ai-service](https://github.com/ghdtjdwn/ssu-ai-service) |

이 저장소는 프론트엔드와 BFF 경계만 소유한다. 학교 시스템 연동과 데이터 정합성은 `ssuMCP`,
자연어 라우팅과 대화 checkpoint는 `ssuAgent`의 책임이다.

## 제품 흐름

| 사용자 경로 | 제공 기능 | 신뢰 경계 |
| --- | --- | --- |
| 공개 조회 | 학식, 공지, 시설, 학사일정, 도서 검색, 실시간 좌석 현황 | credential 없는 GET/SSE만 backend origin으로 직접 호출 가능 |
| 연결된 대시보드 | 시간표, 성적, 졸업요건, 채플, 장학, LMS 과제, 대출 | access token은 메모리, refresh와 provider session은 same-origin 경로 |
| AI 챗봇 (u-SAINT 로그인 사용자 전용) | 도메인 handoff, 도구 진행 상태, 스트리밍 답변. 로그아웃 상태에서는 로그인 안내를 보이고 입력창을 비활성화한다. 승인 요청이 거절되면 원문 오류 대신 안내 문구(로그인 만료, 이미 처리됨)를 보여준다 | 서버 route가 agent key와 검증된 principal을 주입 |
| 상태 변경 | 좌석 예약·반납, LMS 자료 내보내기 | `prepare` 결과를 보여준 뒤 사용자 승인으로만 `resume/confirm` |
| MCP 클라이언트 도서관 연결 | Claude Desktop 같은 MCP 클라이언트가 `start_auth`로 연 도서관 로그인 화면(`/mcp/auth/library`) | 입력한 계정은 ssuMCP로만 전달되고 이 앱에 저장되지 않는다 |
| 개인정보 처리방침 | 처리 항목·보존 기간·국외 이전을 담은 [`/privacy`](https://ssuai.vercel.app/privacy). 모든 화면 하단과 로그인 화면에서 연결한다 | 정적 페이지 |

홈, 학사, 도서관, 캠퍼스, 챗봇은 데스크톱 사이드바와 모바일 하단 탐색을 공유한다. 디자인 결정과
접근성 기준은 [UI redesign ADR](docs/adr/0010-ui-redesign.md)에 기록했다.

### 웹과 모바일을 한 코드베이스로 만드는 방식

별도 네이티브 앱을 두지 않고 하나의 Next.js 반응형 웹을 사용한다. `AppShell`은 Tailwind의 `lg`
분기에서 데스크톱의 246px 고정 사이드바를 모바일의 상단 바와 5개 하단 탭으로 바꾸고, 하단 탭에는
`safe-area-inset-bottom`을 적용한다. 같은 데이터와 상태 로직을 공유하면서 홈 위젯은 3열에서 1열로,
주간 시간표는 월–금 5열에서 오늘 우선 목록으로 표현만 전환한다.

모바일 브라우저에서는 `device-width`, `dvh` 기반 채팅 높이와 16px 입력창을 사용한다. 핀치 줌을
막지 않으면서 iOS 입력 포커스의 자동 확대를 피하는 방식이다. 따라서 데스크톱과 모바일은 배포물도
하나이고, 화면 폭에 따른 탐색·배치만 달라진다.

### 챗봇에서 LMS 강의자료 일괄 받기

자연어 요청을 받은 `ssuAgent`가 LMS 도메인으로 전환해 인증과 학기 목록을 확인하고, `ssuMCP`의
비동기 내보내기를 시작한다. 준비된 제한 링크는 채팅 안에서 다운로드 버튼으로만 렌더링하며,
허용된 origin과 path를 통과하지 못한 링크는 일반 텍스트로 남긴다.

![ssuAI 챗봇이 전체 LMS 강의자료 내보내기를 준비하고 다운로드 버튼을 반환한 화면](docs/assets/chat-lms-export-download.png)

<details>
<summary>화면 더 보기</summary>

실명과 개인 학사·재정·대출·좌석 값은 공개 이미지에서 비식별화했다.

| 모바일 홈 | 모바일 챗봇 | 모바일 학사 |
| --- | --- | --- |
| ![AI 브리핑과 우선순위 카드를 1열로 배치한 모바일 홈](docs/assets/mobile-home.png) | ![하단 탭과 추천 질문을 제공하는 모바일 챗봇](docs/assets/mobile-chat.png) | ![개인 이수값을 비식별화한 모바일 학사 화면](docs/assets/mobile-academics.png) |

| 도서관 실시간 좌석 | 학사 대시보드 |
| --- | --- |
| ![도서관 좌석 현황과 도서 검색 화면](docs/assets/dashboard-library.png) | ![졸업요건, 성적과 채플 현황 화면](docs/assets/dashboard-academic.png) |

| 캠퍼스 정보 | 서비스 연결 상태 |
| --- | --- |
| ![학식, 공지, 학사일정과 시설 검색 화면](docs/assets/dashboard-campus.png) | ![u-SAINT, LMS와 도서관 연결 화면](docs/assets/service-connections.png) |

| 좌석 예약 승인 요청 | 승인 후 완료 |
| --- | --- |
| ![챗봇이 좌석 예약 실행 전 사용자 승인을 요청하는 화면](docs/assets/chat-seat-approval.png) | ![사용자 승인 후 좌석 예약을 완료한 화면](docs/assets/chat-seat-reserved.png) |

</details>

## 아키텍처

![ssuAI 프론트엔드 아키텍처 — 공개 직접 호출과 same-origin 인증·에이전트 프록시 경계](docs/assets/architecture.svg)

공개 GET/SSE는 선택적으로 backend origin을 직접 호출해 Vercel 함수 hop을 줄인다. 쿠키·Bearer·API
key가 필요한 요청과 `/api/agent/*`는 항상 same-origin 서버 경로를 통과한다. 이 분리는 public CORS를
인증 surface로 확장하지 않으면서도 공개 데이터의 지연을 줄인다. 상세 흐름은
[프론트엔드 아키텍처](docs/architecture.md)에 있다.

## 엔지니어링 근거

| 문제 | 구현과 검증 근거 |
| --- | --- |
| 공개 성능 최적화가 인증 경계를 넓힐 위험 | 공개 GET/SSE allow-list와 server-only proxy 분리 — [ADR 0087](docs/adr/0087-public-direct-origin-sse.md) · [boundary tests](lib/api/public-origin.test.ts) |
| SSO redirect에서 브라우저 쿠키가 유실되는 문제 | 1회용 code를 200 응답에서 교환 — [ADR 0089](docs/adr/0089-sso-code-exchange.md) · [return-page tests](app/auth/return/page.test.tsx) |
| UI 연결 표시와 실제 MCP 권한의 불일치 | backend grant를 단일 근거로 사용하고 session 발급을 single-flight 처리 — [ADR 0099](docs/adr/0099-authoritative-web-session-grants.md) |
| 스트림 중단 뒤 HITL 상태 또는 최종 링크 유실 | thread-stable SSE, resume endpoint, 제한된 안전 링크 렌더링 — [chat tests](components/chat/ChatPanel.test.tsx) · [message tests](components/chat/MessageBubble.test.tsx) |
| 브라우저가 agent key, principal, limiter identity를 조작할 위험 | server route가 bearer를 검증하고 pseudonymous client identity를 서명 — [ADR 0086](docs/adr/0086-server-side-principal.md) · [proxy tests](lib/server/agentProxy.test.ts) |
| 대화 capability의 장기 저장과 삭제 부재 | proxy가 strict body/ID 경계를 적용하고 owner 검증 DELETE API를 중계 — [agent client](lib/api/agent.ts) |
| 브라우저가 떠난 뒤에도 진행되는 챗봇 턴 | `/agent/stream`에만 `request.signal`을 전달하고 `vercel.json`에서 해당 함수의 취소를 켠다 — [proxy tests](lib/server/agentProxy.test.ts) · [`vercel.json`](vercel.json) |
| 변경이 UI에서만 우연히 동작하는 문제 | 의존성 audit, lint, TypeScript, Vitest, production build, Playwright 브라우저 게이트를 모두 요구 — [CI workflow](.github/workflows/ci.yml) |
| 정적 보안 회귀와 비밀 값 유출 | CodeQL v4 JS/TS 분석과 gitleaks 스캔 — [CodeQL](.github/workflows/codeql.yml) · [Security](.github/workflows/security.yml) |

주요 스택은 Next.js 16(App Router), React 19, TypeScript 6, TanStack Query, Tailwind CSS, Radix UI,
Vitest, Testing Library, Playwright, axe-core와 Vercel이다.

## 로컬 실행과 검증

Node.js 24(`.nvmrc`)과 pnpm 10을 사용한다. 로컬 backend 없이 공개 ssuMCP를 대상으로 실행할 수도 있다.

```bash
git clone https://github.com/ghdtjdwn/ssuAI.git
cd ssuAI
cp .env.example .env.local
pnpm install --frozen-lockfile
pnpm dev
```

로컬 ssuMCP 없이 공개 backend를 사용할 때는 `.env.local`의 active localhost 값을 다음처럼 바꾼다.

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

`test:e2e`는 데스크톱과 모바일 Chromium에서 핵심 5개 화면의 탐색 가능성, browser/React
`pageerror` 0건, WCAG 2.0/2.1 A·AA 중 critical/serious axe 위반, 홈 화면의 실험실
LCP 2.5초·CLS 0.1 예산, 기본 브라우저 보안 헤더를 검사한다. 학교 API
요청은 503 fixture로 차단하므로 실제 학생 데이터나 외부 시스템 상태를 건드리지 않는다. 검증
서버는 기본적으로 새로 기동하며, 의도적으로 실행 중인 ssuAI 서버를 검사할 때만
`E2E_REUSE_SERVER=true`를 설정한다. 실패 시 trace·화면·Web Vitals JSON이 test artifact로 남는다.

이 검증은 로컬 production build의 회귀 게이트이지 실사용자 네트워크의 현장 RUM, 인증 여정 또는
학교 시스템 가용성의 증거가 아니다. 서비스별 실험 조건과 운영 주장 한계는
[`docs/verification-boundary.md`](docs/verification-boundary.md)에 기록했다.
CI의 `pnpm audit:dependencies`(`pnpm audit --audit-level moderate`) 통과도 실행 시점의 registry advisory
스냅샷이며 런타임 침투 테스트를 뜻하지 않는다.

커밋 전 비밀 값 스캔을 로컬에서도 돌리려면 [gitleaks](https://github.com/gitleaks/gitleaks)를 설치한 뒤
`pnpm lefthook install`로 pre-commit 훅을 등록한다(`lefthook.yml`, `.gitleaks.toml`). 선택 사항이며 CI의
gitleaks 워크플로는 이와 무관하게 실행된다.

환경 변수와 server-only/public 구분은 [`.env.example`](.env.example)에 있다. 챗봇을 로그인 사용자로
제한하려면 서버에 `AGENT_REQUIRE_LOGIN=true`를 설정한다(운영은 켜져 있다). 검증된 사용자가 없는
`/api/agent/*` 요청은 401 `login_required`로 거절된다(`lib/server/agentProxy.ts`). 운영 proxy target과
secret 변경은 Vercel 설정과 함께 검증해야 하며, localhost 기본값으로 운영 구성을 추정하지 않는다.

## 배포와 개인정보

- 앱은 Vercel에 배포한다. 운영 proxy 대상과 `AGENT_API_KEY`는 Vercel의 server-only 환경 변수다.
- 챗봇 proxy는 Vercel이 붙이는 접속 국가·도시를 ssuAgent에 함께 보낸다(`X-Agent-Geo-*`). IP 주소 원문은
  보내지 않는다. 이 값은 ssuAgent의 접속 기록에 쓰인다.
- 대화·접속 기록의 저장 범위와 보존 기간은 ssuAgent의
  [저장하는 데이터 문서](https://github.com/ghdtjdwn/ssuAgent/blob/main/docs/privacy.md)에 있다. 이용자에게
  공개한 내용은 [개인정보 처리방침](https://ssuai.vercel.app/privacy)(`app/privacy/page.tsx`)이다.

## 문서

- [문서 지도](docs/README.md)
- [제품 범위](docs/product.md)
- [프론트엔드 아키텍처](docs/architecture.md)
- [보안 경계](docs/security.md)
- [실제 장애와 재발 방지 기록](docs/troubleshooting.md)
- [검증 범위와 주장 한계](docs/verification-boundary.md)
- [ADR 목록](docs/adr/)
- [ssuMCP의 MCP 도구 계약](https://github.com/ghdtjdwn/ssuMCP/blob/main/docs/mcp-tools.md)

## 범위와 제약

- 숭실대학교 공식 서비스가 아니며, 외부 학교 시스템의 가용성을 보장하지 않는다.
- 개인 화면과 상태 변경은 유효한 학교 계정 및 provider 연결이 필요하다.
- AI 챗봇은 u-SAINT 로그인 사용자만 쓸 수 있다.
- 기숙사 홈페이지가 서버 접속을 차단해 기숙사 주간 식단은 메뉴 대신 안내와 기숙사 홈페이지 링크를 보여준다.
- CI는 코드의 빌드·테스트를 검증하며 Vercel 환경 변수나 외부 서비스의 종단 동작까지 증명하지 않는다.

## 라이선스

[MIT](LICENSE)
