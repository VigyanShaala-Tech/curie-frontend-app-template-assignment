import { useEffect, useRef, useState } from 'react';
import { PENDING_POLL_INTERVAL_MS } from '../lifecycle/constants';

interface Options<T> {
  enabled: boolean;
  isPending: boolean;
  observePending?: boolean;
  fetcher: () => Promise<T>;
  onResult: (value: T) => void;
  intervalMs?: number;
  maxIntervalMs?: number;
  refreshKey?: string;
  /** Submission plus attempt/version identity. Changing it resets live-failure memory. */
  identity?: string | number | null;
}

/**
 * Refreshes every enabled submission on mount/focus, preserving the legacy
 * finalized-feedback refresh. Adds one timer only while a CURIE (or legacy
 * unreviewed) review is pending, and remembers that this session observed
 * pending (live-failure vs cold-failure).
 */
export function usePendingReviewPolling<T>({
  enabled,
  isPending,
  observePending = isPending,
  fetcher,
  onResult,
  intervalMs = PENDING_POLL_INTERVAL_MS,
  maxIntervalMs = intervalMs,
  refreshKey,
  identity = null,
}: Options<T>): { observedPending: boolean } {
  const [observedPending, setObservedPending] = useState(false);
  const fetcherRef = useRef(fetcher);
  const onResultRef = useRef(onResult);
  fetcherRef.current = fetcher;
  onResultRef.current = onResult;

  useEffect(() => {
    setObservedPending(false);
  }, [identity]);

  useEffect(() => {
    if (observePending) {
      setObservedPending(true);
    }
  }, [observePending, identity]);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    let cancelled = false;
    let requestId = 0;
    let intervalId: ReturnType<typeof setInterval> | undefined;

    let activeIntervalMs = intervalMs;
    let pollsAtCurrentInterval = 0;
    let slowRefreshInFlight = false;
    const usesBackoff = isPending && maxIntervalMs > intervalMs;

    const refresh = () => {
      if (document.hidden || (usesBackoff && slowRefreshInFlight)) {
        return;
      }
      slowRefreshInFlight = usesBackoff;
      const id = requestId + 1;
      requestId = id;
      fetcherRef.current()
        .then((value) => {
          if (!cancelled && id === requestId) {
            onResultRef.current(value);
          }
        })
        .catch(() => {})
        .finally(() => {
          slowRefreshInFlight = false;
        });
    };

    const poll = () => {
      if (document.hidden || (usesBackoff && slowRefreshInFlight)) {
        return;
      }
      refresh();
      pollsAtCurrentInterval += 1;
      if (activeIntervalMs < maxIntervalMs && pollsAtCurrentInterval === 2) {
        clearInterval(intervalId);
        activeIntervalMs = Math.min(activeIntervalMs * 2, maxIntervalMs);
        pollsAtCurrentInterval = 0;
        intervalId = setInterval(poll, activeIntervalMs);
      }
    };

    refresh();
    if (isPending) {
      intervalId = setInterval(poll, activeIntervalMs);
    }
    window.addEventListener('focus', refresh);

    return () => {
      cancelled = true;
      if (intervalId) {
        clearInterval(intervalId);
      }
      window.removeEventListener('focus', refresh);
    };
  }, [enabled, isPending, intervalMs, maxIntervalMs, identity, refreshKey]);

  return { observedPending };
}
