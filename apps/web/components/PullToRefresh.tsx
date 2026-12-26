"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  PULL_REFRESH_HOLD_PX,
  PULL_START_THRESHOLD_PX,
  canStartPull,
  pullDistance,
  pullLabel,
  pullPhase,
  shouldRefreshOnRelease,
} from "@/lib/pull-to-refresh";

interface PullToRefreshProps {
  /** Called once when the finger is released past the threshold. */
  onRefresh: () => void | Promise<void>;
  /** Disables the gesture, e.g. while no asset is loaded yet. */
  disabled?: boolean;
}

/**
 * Mobile pull-to-refresh for coverage data. The manual Refresh button and
 * auto-refresh stay available, so this gesture is an enhancement and never
 * the only way to refresh. The indicator is a polite live region.
 */
export function PullToRefresh({ onRefresh, disabled = false }: PullToRefreshProps) {
  const [distance, setDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const onRefreshRef = useRef(onRefresh);
  const disabledRef = useRef(disabled);
  const busyRef = useRef(false);
  const trackingRef = useRef(false);
  const startYRef = useRef(0);
  const distanceRef = useRef(0);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  const reset = useCallback(() => {
    distanceRef.current = 0;
    setDistance(0);
  }, []);

  const trigger = useCallback(() => {
    if (busyRef.current) return;
    busyRef.current = true;
    distanceRef.current = PULL_REFRESH_HOLD_PX;
    setDistance(PULL_REFRESH_HOLD_PX);
    setRefreshing(true);
    void Promise.resolve()
      .then(() => onRefreshRef.current())
      .catch(() => {
        // The page shows its own error state; the gesture must not leave the
        // indicator stuck if the refresh rejects.
      })
      .finally(() => {
        busyRef.current = false;
        setRefreshing(false);
        reset();
      });
  }, [reset]);

  useEffect(() => {
    const onStart = (event: TouchEvent) => {
      if (disabledRef.current || busyRef.current) {
        trackingRef.current = false;
        return;
      }
      const touch = event.touches[0];
      if (!touch || !canStartPull(window.scrollY, event.touches.length)) {
        trackingRef.current = false;
        return;
      }
      trackingRef.current = true;
      startYRef.current = touch.clientY;
    };

    const onMove = (event: TouchEvent) => {
      if (!trackingRef.current || busyRef.current) return;
      const touch = event.touches[0];
      if (!touch) return;
      const delta = touch.clientY - startYRef.current;
      if (delta <= 0) {
        trackingRef.current = false;
        distanceRef.current = 0;
        setDistance(0);
        return;
      }
      if (delta < PULL_START_THRESHOLD_PX) return;
      if (event.cancelable) event.preventDefault();
      const next = pullDistance(delta);
      distanceRef.current = next;
      setDistance(next);
    };

    const onEnd = () => {
      if (!trackingRef.current) return;
      trackingRef.current = false;
      if (busyRef.current) return;
      const releasedAt = distanceRef.current;
      if (shouldRefreshOnRelease(releasedAt)) {
        trigger();
      } else {
        distanceRef.current = 0;
        setDistance(0);
      }
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [trigger]);

  const phase = pullPhase(distance, refreshing);
  const visible = phase !== "idle";

  return (
    <div
      className="pull-to-refresh"
      data-testid="pull-to-refresh"
      data-phase={phase}
      aria-hidden={visible ? undefined : true}
    >
      <div
        className="pull-to-refresh-pill"
        role="status"
        aria-live="polite"
        style={{
          transform: `translateY(${visible ? distance : 0}px)`,
          opacity: visible ? 1 : 0,
        }}
      >
        <span
          className={`pull-to-refresh-spinner${refreshing ? " spinning" : ""}`}
          aria-hidden="true"
        />
        <span>{pullLabel(phase)}</span>
      </div>
    </div>
  );
}
