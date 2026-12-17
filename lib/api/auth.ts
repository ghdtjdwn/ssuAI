import { fetchJson } from "./client";

export interface AuthMe {
  studentId: string;
  name: string;
  major: string | null;
  enrollmentStatus: string | null;
}

export interface RefreshResponse {
  accessToken: string;
  accessTtlSeconds: number;
}

export async function refreshAccessToken(): Promise<RefreshResponse> {
  return fetchJson<RefreshResponse>("/api/auth/refresh", {
    method: "POST",
    credentials: "include",
  });
}

export const SAINT_SSO_INIT_URL = "/api/auth/saint/sso-init";
// Holds the login nonce for one SSO round trip; see saintSsoInitUrl.
const LOGIN_NONCE_COOKIE = "ssuai_login_nonce";

/**
 * Exchange the one-time SSO authorization code (from the backend's
 * `/auth/return?code=...` redirect) for the `ssuai_refresh` cookie via a
 * same-origin, non-redirect POST. Mirrors `refreshAccessToken`'s response
 * shape — the backend replies with the same `ApiResponse<RefreshResponse>`
 * envelope and a `Set-Cookie` on success. The code is single-use: a repeat
 * call with the same code fails with 401.
 */
export async function exchangeAuthCode(code: string): Promise<RefreshResponse> {
  const nonce = document.cookie.match(new RegExp(`(?:^|; )${LOGIN_NONCE_COOKIE}=([^;]+)`))?.[1];
  // Single use, like the code.
  document.cookie = `${LOGIN_NONCE_COOKIE}=; Path=/auth/return; Max-Age=0`;
  return fetchJson<RefreshResponse>("/api/auth/exchange", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ code, nonce }),
  });
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/**
 * Starts a u-SAINT login only this browser can finish. A random nonce stays here in a cookie;
 * its SHA-256 travels through SmartID as `state`, and the backend hands the session only to an
 * exchange that presents the nonce. Without it, a link carrying someone else's finished SmartID
 * login would sign this browser in to their account.
 */
export async function saintSsoInitUrl(): Promise<string> {
  const nonce = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nonce));
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LOGIN_NONCE_COOKIE}=${nonce}; Path=/auth/return; Max-Age=900; SameSite=Lax${secure}`;
  return `${SAINT_SSO_INIT_URL}?state=${base64Url(new Uint8Array(digest))}`;
}

export async function fetchMe(accessToken: string): Promise<AuthMe> {
  return fetchJson<AuthMe>("/api/auth/me", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
}

/**
 * Tell the backend to clear the refresh cookie. The browser drops its
 * copy via the Set-Cookie {@code Max-Age=0} the server echoes back.
 * Best-effort: ssuAI's refresh JWTs are stateless, so this only clears
 * the cookie on the current device.
 */
export async function callLogout(): Promise<void> {
  await fetchJson<unknown>("/api/auth/logout", {
    method: "POST",
    credentials: "include",
  });
}

// Entry points show the collection notice before the user leaves for SmartID.
export const SAINT_LOGIN_URL = "/auth/login";
export const LMS_LOGIN_URL = "/auth/login?provider=lms";
// sessionStorage key: the app page to reopen after the SSO round trip.
export const AUTH_RETURN_PATH_KEY = "ssuai_auth_return_path";
