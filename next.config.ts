import type { NextConfig } from "next";

const rawApiProxyTarget =
  process.env.SSUAI_API_PROXY_TARGET?.trim() ||
  process.env.NEXT_PUBLIC_SSUAI_API_BASE?.trim() ||
  "http://localhost:8080";
const apiProxyTarget = rawApiProxyTarget.replace(/\/$/, "");

const isProd = process.env.NODE_ENV === "production";

// Origins the browser calls directly (lib/api/client.ts getPublicApiBaseUrl: fetch + the library
// seat EventSource). Empty or relative values mean same-origin, which 'self' already covers.
// The ssuAgent origin is not listed: the browser only reaches it through /api/agent/*.
const apiOrigins = [
  process.env.NEXT_PUBLIC_BACKEND_ORIGIN,
  process.env.NEXT_PUBLIC_SSUAI_API_BASE,
].flatMap((value) => {
  try {
    return [new URL(value?.trim() ?? "").origin];
  } catch {
    return [];
  }
});

// Static header on purpose: a per-request nonce would force every page to render dynamically, so
// script-src needs 'unsafe-inline' for Next's inline bootstrap scripts. The other directives carry
// the value of this policy.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  "font-src 'self' data: https://cdn.jsdelivr.net",
  "img-src 'self' data: blob:",
  `connect-src ${[
    "'self'",
    ...apiOrigins,
    ...(isProd ? [] : ["http://localhost:*", "ws://localhost:*"]),
  ].join(" ")}`,
  // DormMealEmbed shows the dormitory menu page, which is served on port 444.
  "frame-src https://ssudorm.ssu.ac.kr:444",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: {
    // The developer home contains an unrelated package-lock.json. Pinning the
    // root keeps Next.js file tracing and cache keys scoped to this repository.
    root: process.cwd(),
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  async rewrites() {
    return {
      // The campus backend is the legacy API fallback. Keeping this rewrite in
      // the fallback phase lets every local App Router handler—including
      // dynamic `/api/agent/threads/[threadId]`—win first.
      fallback: [
        {
          source: "/api/:path*",
          destination: `${apiProxyTarget}/api/:path*`,
        },
      ],
    };
  },
};

export default nextConfig;
