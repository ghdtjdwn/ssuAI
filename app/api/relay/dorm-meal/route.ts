export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Fixed upstream: nothing from the incoming request may reach this URL, so the
// route cannot be used as an open proxy.
const DORM_MEAL_URL =
  "https://ssudorm.ssu.ac.kr:444/SShostel/mall_main.php?viewform=B0001_foodboard_list&board_no=1";
const UPSTREAM_TIMEOUT_MS = 10_000;
// ASCII CSS class of the meal table; the dorm site's placeholder page lacks it.
const MEAL_TABLE_MARKER = Buffer.from("boxstyle02");

function unavailable(reason: string) {
  // The 502 body stays generic; the reason is only for the function log.
  console.warn(`dorm-meal relay unavailable: ${reason}`);
  return Response.json(
    { error: "dorm_meal_upstream_unavailable" },
    { status: 502, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET() {
  try {
    const upstream = await fetch(DORM_MEAL_URL, {
      headers: {
        "User-Agent": "ssuAI-dorm-meal-relay",
        "Accept-Language": "ko-KR,ko;q=0.9",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (upstream.status !== 200) return unavailable(`status=${upstream.status}`);

    // EUC-KR body: keep raw bytes, never decode.
    const body = Buffer.from(await upstream.arrayBuffer());
    if (!body.includes(MEAL_TABLE_MARKER)) return unavailable(`no meal table, bytes=${body.length}`);

    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=euc-kr",
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? ` cause=${error.cause.message}` : "";
    return unavailable(`${error instanceof Error ? error.name : "error"}${cause}`);
  }
}
