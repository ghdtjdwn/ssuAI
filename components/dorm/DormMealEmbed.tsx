"use client";

import { useEffect, useRef, useState } from "react";

import { DORM_MEAL_SOURCE_URL } from "@/lib/api/dorm";

// The dormitory site refuses our server but not a visitor's browser, so the browser shows the
// source page itself. We can display it, never read it (cross-origin).
const PAGE = { width: 1180, height: 1700 };
// shortcut: where the serving-hours note and menu table sit when the site is laid out 1180px wide
// (measured 2026-12-10: table at 336,368, 719x1054). A redesign or a much longer week shifts or
// clips this crop; the link under the frame keeps working.
const CROP = { x: 326, y: 322, width: 739, height: 1112 };
// Below this the site's 12px text is unreadable, so narrow screens scroll sideways instead.
const MIN_SCALE = 0.85;

export function DormMealEmbed() {
  const boxRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      setScale(Math.max(entry.contentRect.width / CROP.width, MIN_SCALE));
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={boxRef}
      className="overflow-x-auto overflow-y-hidden rounded-control border border-hairline bg-white"
    >
      {scale > 0 ? (
        <div
          className="overflow-hidden"
          style={{ width: CROP.width * scale, height: CROP.height * scale }}
        >
          <iframe
            src={DORM_MEAL_SOURCE_URL}
            title="기숙사 홈페이지 주간 식단표"
            // The menu is static HTML: the embedded site gets no scripts, cookies, popups or forms.
            sandbox=""
            referrerPolicy="no-referrer"
            loading="lazy"
            tabIndex={-1}
            className="pointer-events-none block border-0"
            style={{
              width: PAGE.width,
              height: PAGE.height,
              transformOrigin: "0 0",
              transform: `scale(${scale}) translate(${-CROP.x}px, ${-CROP.y}px)`,
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
