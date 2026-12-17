"use client";

import { Bot, Maximize2, MessageCircle, Minimize2, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { ChatPanel } from "@/components/chat/ChatPanel";
import { Portal } from "@/components/ui/portal";
import { useModalFocus } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const LAYOUT_KEY = "ssuai_chat_widget";
const MARGIN = 8;
const MIN_W = 320;
const MIN_H = 380;
const DESKTOP_QUERY = "(min-width: 640px)";
// AppShell shows the bottom tab bar below lg; the launcher must stay above it.
const TAB_BAR_QUERY = "(max-width: 1023.98px)";
const LAUNCHER_ABOVE_TAB_BAR_PX = 100;
// Pointer travel that turns a press on the launcher into a drag instead of a click.
const DRAG_THRESHOLD_PX = 6;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Layout {
  /** Floating window on wide screens; null until the user moves or resizes it. */
  rect: Rect | null;
  /** Bottom sheet height on phones, as a share of the viewport height. */
  sheet: number;
  /** Launcher distance from the bottom edge on phones; null keeps it above the tab bar. */
  launcherBottom: number | null;
}

const DEFAULT_LAYOUT: Layout = { rect: null, sheet: 0.82, launcherBottom: null };

function loadLayout(): Layout {
  if (typeof window === "undefined") return DEFAULT_LAYOUT;
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "null") as Partial<Layout> | null;
    return { ...DEFAULT_LAYOUT, ...saved };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

function saveLayout(layout: Layout): void {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // Losing the saved position only resets the window next time.
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/** Keeps the window inside the viewport and at least its minimum size. */
export function fitRect(rect: Rect, viewportW: number, viewportH: number): Rect {
  const w = clamp(rect.w, MIN_W, viewportW - MARGIN * 2);
  const h = clamp(rect.h, MIN_H, viewportH - MARGIN * 2);
  return {
    w,
    h,
    x: clamp(rect.x, MARGIN, viewportW - w - MARGIN),
    y: clamp(rect.y, MARGIN, viewportH - h - MARGIN),
  };
}

function defaultRect(viewportW: number, viewportH: number, launcherBottom: number): Rect {
  const w = 400;
  // Open just above the launcher (56px tall) with a 16px gap.
  const gap = launcherBottom + 56 + 16;
  const h = Math.min(640, viewportH - gap - 24);
  return fitRect({ x: viewportW - w - 24, y: viewportH - h - gap, w, h }, viewportW, viewportH);
}

function subscribeMedia(callback: () => void) {
  const queries = [DESKTOP_QUERY, TAB_BAR_QUERY].map((query) => window.matchMedia(query));
  queries.forEach((media) => media.addEventListener("change", callback));
  return () => queries.forEach((media) => media.removeEventListener("change", callback));
}

function subscribeViewport(callback: () => void) {
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}

/** Follows the pointer until release; `onMove` gets the travel since the press. */
function trackPointer(
  event: ReactPointerEvent,
  onMove: (dx: number, dy: number) => void,
  onEnd: () => void,
) {
  const startX = event.clientX;
  const startY = event.clientY;
  const move = (e: PointerEvent) => onMove(e.clientX - startX, e.clientY - startY);
  const end = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    onEnd();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

type Edge = "move" | "nw" | "se";

/**
 * Chat launcher at the bottom-right of every screen. Opens the same conversation as /chat
 * in a window that can be moved and resized on wide screens, or in a bottom sheet with an
 * adjustable height on phones. The conversation keeps running while the window is closed.
 */
export function ChatWidget() {
  const isDesktop = useSyncExternalStore(
    subscribeMedia,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => true,
  );
  const hasTabBar = useSyncExternalStore(
    subscribeMedia,
    () => window.matchMedia(TAB_BAR_QUERY).matches,
    () => false,
  );
  const viewport = useSyncExternalStore(
    subscribeViewport,
    () => `${window.innerWidth}x${window.innerHeight}`,
    () => "1280x800",
  );
  const [viewportW, viewportH] = viewport.split("x").map(Number) as [number, number];

  const [open, setOpen] = useState(false);
  // The panel mounts on first open and then stays mounted, so an answer keeps streaming
  // after the window is closed.
  const [mounted, setMounted] = useState(false);
  const [layout, setLayout] = useState<Layout>(loadLayout);
  const layoutRef = useRef(layout);
  const launcherDragged = useRef(false);
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const update = useCallback((next: Layout) => {
    layoutRef.current = next;
    setLayout(next);
  }, []);

  const toggle = useCallback(() => {
    setMounted(true);
    setOpen((value) => !value);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    launcherRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  // The phone sheet is modal; the launcher unmounts while it is open, so focus returns to its remount.
  useModalFocus(open && !isDesktop, closeButtonRef, launcherRef);

  // Phones may drag the launcher higher; it never goes below the tab bar.
  const launcherBottomPx = hasTabBar
    ? Math.max(isDesktop ? 0 : (layout.launcherBottom ?? 0), LAUNCHER_ABOVE_TAB_BAR_PX)
    : 24;
  const rect = fitRect(
    layout.rect ?? defaultRect(viewportW, viewportH, launcherBottomPx),
    viewportW,
    viewportH,
  );
  const isMaximized = isDesktop
    ? rect.w >= viewportW - MARGIN * 2 && rect.h >= viewportH - MARGIN * 2
    : layout.sheet >= 0.97;

  function startWindowDrag(event: ReactPointerEvent, edge: Edge) {
    if (event.button !== 0) return;
    if (edge === "move" && (event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    const start = rect;
    trackPointer(
      event,
      (dx, dy) => {
        let next: Rect;
        if (edge === "move") next = { ...start, x: start.x + dx, y: start.y + dy };
        else if (edge === "se") next = { ...start, w: start.w + dx, h: start.h + dy };
        else {
          // Top-left corner: the bottom-right corner stays where it is.
          const w = clamp(start.w - dx, MIN_W, start.x + start.w - MARGIN);
          const h = clamp(start.h - dy, MIN_H, start.y + start.h - MARGIN);
          next = { x: start.x + start.w - w, y: start.y + start.h - h, w, h };
        }
        update({ ...layoutRef.current, rect: fitRect(next, viewportW, viewportH) });
      },
      () => saveLayout(layoutRef.current),
    );
  }

  function startSheetDrag(event: ReactPointerEvent) {
    if (event.button !== 0 || (event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    const start = layout.sheet;
    trackPointer(
      event,
      (_dx, dy) => update({ ...layoutRef.current, sheet: clamp(start - dy / viewportH, 0.4, 1) }),
      () => {
        // Dragging the sheet most of the way down closes it, like other bottom sheets.
        if (start - layoutRef.current.sheet > 0.25 && layoutRef.current.sheet <= 0.45) {
          update({ ...layoutRef.current, sheet: start });
          close();
        }
        saveLayout(layoutRef.current);
      },
    );
  }

  function startLauncherDrag(event: ReactPointerEvent) {
    launcherDragged.current = false;
    if (isDesktop || event.button !== 0) return;
    const start = launcherBottomPx;
    trackPointer(
      event,
      (_dx, dy) => {
        if (Math.abs(dy) < DRAG_THRESHOLD_PX && !launcherDragged.current) return;
        launcherDragged.current = true;
        update({
          ...layoutRef.current,
          launcherBottom: clamp(start - dy, LAUNCHER_ABOVE_TAB_BAR_PX, viewportH - 140),
        });
      },
      () => saveLayout(layoutRef.current),
    );
  }

  function toggleMaximized() {
    const next: Layout = isDesktop
      ? {
          ...layout,
          rect: isMaximized
            ? defaultRect(viewportW, viewportH, launcherBottomPx)
            : { x: MARGIN, y: MARGIN, w: viewportW - MARGIN * 2, h: viewportH - MARGIN * 2 },
        }
      : { ...layout, sheet: isMaximized ? DEFAULT_LAYOUT.sheet : 1 };
    update(next);
    saveLayout(next);
  }

  return (
    <>
      {/* Portaled so the modal phone sheet sits outside the inert app-shell regions; the tree is
          identical on desktop so resizing never remounts the running conversation. */}
      <Portal>
        {!isDesktop && open ? (
          <div
            aria-hidden="true"
            onClick={close}
            className="fixed inset-0 z-40 animate-fadeIn bg-black/30"
          />
        ) : null}

        {mounted ? (
          <div
            id="ssuai-chat-widget"
            role="dialog"
            aria-label="ssuAI 챗봇 창"
            hidden={!open}
            className={cn(
              "fixed z-50 flex flex-col overflow-hidden border border-border bg-background shadow-e2",
              isDesktop
                ? "rounded-card"
                : "inset-x-0 bottom-0 rounded-t-[20px] pb-[env(safe-area-inset-bottom)]",
              !open && "hidden",
            )}
            style={
              isDesktop
                ? { left: rect.x, top: rect.y, width: rect.w, height: rect.h }
                : { height: `${Math.round(layout.sheet * 100)}dvh` }
            }
          >
            <div
              onPointerDown={(event) => (isDesktop ? startWindowDrag(event, "move") : startSheetDrag(event))}
              className={cn(
                "flex shrink-0 touch-none select-none items-center gap-2.5 border-b border-hairline bg-surface px-3",
                isDesktop ? "h-12 cursor-move" : "relative h-14 pt-2",
              )}
            >
              {!isDesktop ? (
                <span
                  aria-hidden="true"
                  className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-border"
                />
              ) : null}
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-primary">
                <Bot size={16} className="text-white" aria-hidden="true" />
              </span>
              <p className="min-w-0 flex-1 truncate text-[14px] font-extrabold text-foreground">ssuAI Agent</p>
              <button
                type="button"
                onClick={toggleMaximized}
                aria-label={isMaximized ? "창 원래 크기로" : "창 크게 보기"}
                title={isMaximized ? "원래 크기" : "크게 보기"}
                className="press flex h-8 w-8 items-center justify-center rounded-control text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {isMaximized ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
              </button>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={close}
                aria-label="챗봇 닫기"
                title="닫기"
                className="press flex h-8 w-8 items-center justify-center rounded-control text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col px-3 pb-3 pt-2">
              <ChatPanel variant="widget" />
            </div>

            {isDesktop ? (
              <>
                <div
                  aria-hidden="true"
                  onPointerDown={(event) => startWindowDrag(event, "nw")}
                  className="absolute left-0 top-0 h-6 w-6 cursor-nwse-resize touch-none"
                />
                <div
                  aria-hidden="true"
                  onPointerDown={(event) => startWindowDrag(event, "se")}
                  className="absolute bottom-0 right-0 h-6 w-6 cursor-nwse-resize touch-none"
                >
                  <span className="absolute bottom-2 right-2 h-2.5 w-2.5 border-b-2 border-r-2 border-subtle/60" />
                </div>
              </>
            ) : null}
          </div>
        ) : null}
      </Portal>

      {isDesktop || !open ? (
        <button
          ref={launcherRef}
          type="button"
          onPointerDown={startLauncherDrag}
          onClick={() => {
            if (launcherDragged.current) return;
            toggle();
          }}
          aria-label={open ? "챗봇 닫기" : "챗봇 열기"}
          aria-expanded={open}
          aria-controls={mounted ? "ssuai-chat-widget" : undefined}
          className={cn(
            "press fixed right-4 z-50 flex h-14 w-14 touch-none items-center justify-center rounded-full bg-primary text-white shadow-[0_6px_20px_rgba(11,77,162,.35)] transition-transform hover:scale-105 sm:right-6",
          )}
          style={{ bottom: `calc(${launcherBottomPx}px + env(safe-area-inset-bottom))` }}
        >
          {open ? <X size={24} aria-hidden="true" /> : <MessageCircle size={26} aria-hidden="true" />}
        </button>
      ) : null}
    </>
  );
}
