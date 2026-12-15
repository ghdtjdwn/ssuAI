import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getLibrarySeatEventsUrl, useLibrarySeatSse } from "./useLibrarySeatSse";

class FakeEventSource {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  static instances: FakeEventSource[] = [];

  readyState = FakeEventSource.CONNECTING;
  onopen: (() => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  private seatListeners: ((event: MessageEvent) => void)[] = [];

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }

  addEventListener(_type: string, listener: (event: MessageEvent) => void) {
    this.seatListeners.push(listener);
  }

  close() {
    this.readyState = FakeEventSource.CLOSED;
  }

  emitSeatUpdate() {
    this.seatListeners.forEach((l) => l(new MessageEvent("seat-update", { data: "{}" })));
  }

  failClosed() {
    this.readyState = FakeEventSource.CLOSED;
    this.onerror?.(new Event("error"));
  }
}

let visibility: DocumentVisibilityState = "visible";

function setVisibility(next: DocumentVisibilityState) {
  visibility = next;
  document.dispatchEvent(new Event("visibilitychange"));
}

function openSources() {
  return FakeEventSource.instances.filter((s) => s.readyState !== FakeEventSource.CLOSED);
}

afterEach(() => {
  delete process.env.NEXT_PUBLIC_BACKEND_ORIGIN;
  delete process.env.NEXT_PUBLIC_SSUAI_API_BASE;
});

describe("getLibrarySeatEventsUrl", () => {
  it("targets the backend origin when configured", () => {
    process.env.NEXT_PUBLIC_BACKEND_ORIGIN = "https://backend.example.com/";

    expect(getLibrarySeatEventsUrl(5)).toBe(
      "https://backend.example.com/api/library/seats/events?floor=5",
    );
  });

  it("falls back to the same-origin proxy when no backend origin is configured", () => {
    expect(getLibrarySeatEventsUrl(2)).toBe("/api/library/seats/events?floor=2");
  });
});

describe("useLibrarySeatSse", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    FakeEventSource.instances = [];
    visibility = "visible";
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shares one stream per floor and fires one delayed update per burst", () => {
    const first = vi.fn();
    const second = vi.fn();
    const a = renderHook(() => useLibrarySeatSse(5, first));
    const b = renderHook(() => useLibrarySeatSse(5, second));

    expect(FakeEventSource.instances).toHaveLength(1);
    FakeEventSource.instances[0].emitSeatUpdate();
    FakeEventSource.instances[0].emitSeatUpdate();
    expect(first).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2_000);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    a.unmount();
    b.unmount();
    expect(openSources()).toHaveLength(0);
  });

  it("closes streams while hidden and reopens with one refresh when visible", () => {
    const onUpdate = vi.fn();
    const { unmount } = renderHook(() => useLibrarySeatSse(2, onUpdate));
    expect(openSources()).toHaveLength(1);

    setVisibility("hidden");
    expect(openSources()).toHaveLength(0);

    setVisibility("visible");
    expect(openSources()).toHaveLength(1);
    expect(FakeEventSource.instances).toHaveLength(2);
    expect(onUpdate).toHaveBeenCalledTimes(1);

    unmount();
  });

  it("retries a refused stream after a spread delay, only while visible", () => {
    const { unmount } = renderHook(() => useLibrarySeatSse(6, vi.fn()));

    FakeEventSource.instances[0].failClosed();
    // Math.random() = 0.5 makes the first delay 5s * 2 = 10s.
    vi.advanceTimersByTime(9_999);
    expect(FakeEventSource.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeEventSource.instances).toHaveLength(2);

    // Second failure backs off to 10s * 2 = 20s, and nothing reconnects while hidden.
    FakeEventSource.instances[1].failClosed();
    vi.advanceTimersByTime(10_000);
    setVisibility("hidden");
    vi.advanceTimersByTime(60_000);
    expect(FakeEventSource.instances).toHaveLength(2);

    setVisibility("visible");
    expect(openSources()).toHaveLength(1);

    unmount();
  });

  it("leaves a reconnecting (not closed) stream to the browser", () => {
    const { unmount } = renderHook(() => useLibrarySeatSse(-1, vi.fn()));

    FakeEventSource.instances[0].onerror?.(new Event("error"));
    vi.advanceTimersByTime(120_000);
    expect(FakeEventSource.instances).toHaveLength(1);

    unmount();
  });
});
