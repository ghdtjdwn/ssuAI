import { useEffect, useRef } from "react";

import { getPublicApiBaseUrl } from "@/lib/api/client";

/**
 * Subscribe to real-time seat updates for one floor.
 *
 * The EventSource is SHARED across the whole app, one per floor, and
 * ref-counted: the first subscriber opens the stream, the last one closes it.
 * Several default-on home surfaces read seat data at once (briefing hero,
 * priority cards, seats widget), so without sharing, the home page alone would
 * open 3 components × 3 floors = 9 EventSource connections to only 3 distinct
 * endpoints — enough to exhaust the browser's ~6-connections-per-host budget
 * under HTTP/1.1 and starve other requests. Sharing collapses that to one
 * connection per floor regardless of how many components subscribe.
 */

type Listener = () => void;

interface FloorChannel {
  source: EventSource | null;
  listeners: Set<Listener>;
  failures: number;
  retryTimer?: ReturnType<typeof setTimeout>;
  notifyTimer?: ReturnType<typeof setTimeout>;
}

const channels = new Map<number, FloorChannel>();
let visibilityBound = false;

export function getLibrarySeatEventsUrl(floor: number) {
  const params = new URLSearchParams({ floor: String(floor) });
  return `${getPublicApiBaseUrl()}/api/library/seats/events?${params}`;
}

function notify(channel: FloorChannel) {
  channel.listeners.forEach((l) => l());
}

function open(floor: number, channel: FloorChannel) {
  const source = new EventSource(getLibrarySeatEventsUrl(floor), {
    withCredentials: false,
  });
  source.onopen = () => {
    channel.failures = 0;
  };
  source.addEventListener("seat-update", (event) => {
    if (process.env.NODE_ENV === "development") {
      console.log("Real-time seat update received:", event.data);
    }
    // Random spread so every open tab does not refetch in the same instant; bursts collapse into one.
    if (channel.notifyTimer) return;
    channel.notifyTimer = setTimeout(() => {
      channel.notifyTimer = undefined;
      notify(channel);
    }, Math.random() * 2_000);
  });
  source.onerror = (err) => {
    if (process.env.NODE_ENV === "development") {
      console.error("SSE connection error:", err);
    }
    // CONNECTING means the browser reconnects by itself; CLOSED (e.g. the server refused) never recovers.
    if (source.readyState !== EventSource.CLOSED) return;
    source.close();
    channel.source = null;
    const delay = Math.min(5_000 * 2 ** channel.failures, 20_000) * (1 + 2 * Math.random());
    channel.failures += 1;
    channel.retryTimer = setTimeout(() => {
      channel.retryTimer = undefined;
      if (channels.get(floor) === channel && document.visibilityState === "visible") {
        open(floor, channel);
      }
    }, delay);
  };
  channel.source = source;
}

function close(channel: FloorChannel) {
  channel.source?.close();
  channel.source = null;
  clearTimeout(channel.retryTimer);
  clearTimeout(channel.notifyTimer);
  channel.retryTimer = undefined;
  channel.notifyTimer = undefined;
}

function handleVisibilityChange() {
  channels.forEach((channel, floor) => {
    if (document.visibilityState !== "visible") {
      close(channel);
    } else if (!channel.source) {
      open(floor, channel);
      // Updates were missed while hidden.
      notify(channel);
    }
  });
}

function subscribe(floor: number, listener: Listener): () => void {
  if (!visibilityBound) {
    document.addEventListener("visibilitychange", handleVisibilityChange);
    visibilityBound = true;
  }
  let channel = channels.get(floor);
  if (!channel) {
    channel = { source: null, listeners: new Set(), failures: 0 };
    channels.set(floor, channel);
    if (document.visibilityState === "visible") open(floor, channel);
  }
  channel.listeners.add(listener);

  return () => {
    const current = channels.get(floor);
    if (!current) return;
    current.listeners.delete(listener);
    if (current.listeners.size === 0) {
      close(current);
      channels.delete(floor);
    }
  };
}

export function useLibrarySeatSse(floor: number, onUpdate: () => void) {
  const onUpdateRef = useRef(onUpdate);

  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") {
      return;
    }
    return subscribe(floor, () => onUpdateRef.current());
  }, [floor]);
}
