import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";

const UPSTREAM_URL =
  "https://ssudorm.ssu.ac.kr:444/SShostel/mall_main.php?viewform=B0001_foodboard_list&board_no=1";

// 0xC7 0xD1 is EUC-KR "한"; it is invalid UTF-8, so any decode/re-encode would corrupt it.
const GOOD_BODY = Uint8Array.from([
  ...Buffer.from('<table class="boxstyle02">'),
  0xc7,
  0xd1,
  ...Buffer.from("</table>"),
]);

function stubFetch(impl: () => Promise<Response>) {
  const fetchMock = vi.fn<typeof fetch>(impl);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GET /api/relay/dorm-meal", () => {
  it("passes the upstream bytes through unchanged with content-type and cache headers", async () => {
    stubFetch(async () => new Response(GOOD_BODY, { status: 200 }));

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/html; charset=euc-kr");
    expect(response.headers.get("Cache-Control")).toBe(
      "public, s-maxage=3600, stale-while-revalidate=86400",
    );
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(GOOD_BODY);
  });

  it("always fetches the fixed upstream URL", async () => {
    const fetchMock = stubFetch(async () => new Response(GOOD_BODY, { status: 200 }));

    // The handler takes no arguments; passing a request proves its query cannot matter.
    const callWithRequest = GET as (request: Request) => Promise<Response>;
    await callWithRequest(
      new Request("https://ssuai.vercel.app/api/relay/dorm-meal?board_no=9&url=http://evil"),
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(UPSTREAM_URL);
  });

  it.each([
    ["upstream 500", () => new Response(GOOD_BODY, { status: 500 })],
    ["body without the marker", () => new Response("<html>placeholder</html>", { status: 200 })],
  ])("returns uncached 502 on %s", async (_name, make) => {
    stubFetch(async () => make());

    const response = await GET();

    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "dorm_meal_upstream_unavailable" });
  });

  it("returns uncached 502 when fetch rejects", async () => {
    stubFetch(async () => {
      throw new DOMException("aborted", "TimeoutError");
    });

    const response = await GET();

    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
