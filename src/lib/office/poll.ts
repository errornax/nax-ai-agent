/**
 * The office refresh loop.
 *
 * One request at a time. A failed request leaves the last snapshot in place.
 * Stopping the loop aborts the request that is already on the wire.
 */

import { isOfficeSnapshot, type OfficeSnapshot } from "@/lib/office/snapshot";

export interface OfficePoller {
  start(): void;
  stop(): void;
}

interface OfficePollerOptions {
  intervalMs: number;
  fetchSnapshot: (signal: AbortSignal) => Promise<OfficeSnapshot>;
  onSuccess: (snapshot: OfficeSnapshot) => void;
  onError: () => void;
  setTimer?: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (handle: ReturnType<typeof setTimeout>) => void;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/**
 * Read the office snapshot.
 *
 * A non-200 response or a payload the scene cannot use becomes a refresh
 * error. The caller keeps the previous employees, camera and selection.
 */
export async function fetchOfficeSnapshot(signal: AbortSignal): Promise<OfficeSnapshot> {
  const response = await fetch("/api/office/snapshot", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal,
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error("Office snapshot request failed");
  }

  const body: unknown = await response.json();
  if (!isOfficeSnapshot(body)) {
    throw new Error("Office snapshot was not usable");
  }

  return body;
}

/**
 * Poll while the office is open.
 *
 * The first request waits one interval, because the page already rendered
 * a snapshot. A request still in flight is left to finish; another is not
 * started over it.
 */
export function createOfficePoller(options: OfficePollerOptions): OfficePoller {
  const setTimer = options.setTimer ?? ((callback, delayMs) => setTimeout(callback, delayMs));
  const clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle));

  let stopped = false;
  let inflight = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let controller: AbortController | null = null;

  const schedule = () => {
    if (stopped || timer !== null) return;
    timer = setTimer(() => {
      timer = null;
      void tick();
    }, options.intervalMs);
  };

  const tick = async () => {
    if (stopped) return;

    // Arm the next interval before the request starts, so a slow response
    // cannot pile up and a stopped loop can still clear the pending timer.
    schedule();

    if (inflight) return;

    inflight = true;
    const active = new AbortController();
    controller = active;

    try {
      const snapshot = await options.fetchSnapshot(active.signal);
      if (stopped || active.signal.aborted) return;
      options.onSuccess(snapshot);
    } catch (error) {
      if (stopped || active.signal.aborted || isAbortError(error)) return;
      options.onError();
    } finally {
      if (controller === active) controller = null;
      inflight = false;
    }
  };

  return {
    start() {
      if (stopped) return;
      schedule();
    },
    stop() {
      stopped = true;
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
      controller?.abort();
    },
  };
}
