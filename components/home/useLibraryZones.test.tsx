import type { ReactNode } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getLibrarySeatStatus } from "@/lib/api/library";
import type { LibraryFloorCode } from "@/lib/api/types";

import { useLibraryZones } from "./useLibraryZones";

vi.mock("@/lib/api/library", () => ({ getLibrarySeatStatus: vi.fn() }));

class FakeEventSource {
  static readonly CLOSED = 2;
  static byUrl = new Map<string, FakeEventSource>();
  readyState = 0;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private listeners: ((event: MessageEvent) => void)[] = [];

  constructor(url: string) {
    FakeEventSource.byUrl.set(url, this);
  }

  addEventListener(_type: string, listener: (event: MessageEvent) => void) {
    this.listeners.push(listener);
  }

  close() {
    this.readyState = FakeEventSource.CLOSED;
  }

  emit() {
    this.listeners.forEach((l) => l(new MessageEvent("seat-update", { data: "{}" })));
  }
}

function callsFor(floor: LibraryFloorCode) {
  return vi.mocked(getLibrarySeatStatus).mock.calls.filter(([f]) => f === floor).length;
}

describe("useLibraryZones", () => {
  beforeEach(() => {
    vi.stubGlobal("EventSource", FakeEventSource);
    // Zero spread keeps the test on real timers.
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.mocked(getLibrarySeatStatus).mockImplementation(async (floor) => ({
      floor,
      floorLabel: `${floor}F`,
      zones: [],
    }) as unknown as Awaited<ReturnType<typeof getLibrarySeatStatus>>);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.mocked(getLibrarySeatStatus).mockReset();
  });

  it("sends one request per floor per seat update even with three home surfaces mounted", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const surfaces = [1, 2, 3].map(() => renderHook(() => useLibraryZones(), { wrapper }));
    await waitFor(() => expect(callsFor(5)).toBe(1));

    FakeEventSource.byUrl.get("/api/library/seats/events?floor=5")!.emit();

    await waitFor(() => expect(callsFor(5)).toBe(2));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(callsFor(5)).toBe(2);
    expect(callsFor(2)).toBe(1);

    surfaces.forEach((s) => s.unmount());
  });
});
