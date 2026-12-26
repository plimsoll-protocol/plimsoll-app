"use client";

import { useRef, useSyncExternalStore } from "react";
import { toastStore, type Toast } from "@/lib/toast";

/**
 * Fixed stack of transaction notifications.
 *
 * Two live regions always sit in the page: polite for information, success and
 * pending toasts, assertive for errors. They exist before any toast arrives,
 * so screen readers announce each new one. Hovering or focusing the stack
 * holds the auto-dismiss timers, so nothing disappears while it is read.
 */

function ToastItem({ toast }: { toast: Toast }) {
  return (
    <li className={`toast toast-${toast.kind}`}>
      <div className="toast-body">
        {toast.kind === "pending" ? <span className="toast-spinner" aria-hidden="true" /> : null}
        <div className="toast-copy">
          <p className="toast-title">{toast.title}</p>
          {toast.message ? <p className="toast-message">{toast.message}</p> : null}
          {toast.action ? (
            <a className="toast-action" href={toast.action.href} target="_blank" rel="noreferrer">
              {toast.action.label}
            </a>
          ) : null}
        </div>
      </div>
      <button
        type="button"
        className="toast-close"
        onClick={() => toastStore.dismiss(toast.id)}
        aria-label={`Dismiss notification: ${toast.title}`}
      >
        ✕
      </button>
    </li>
  );
}

export function Toaster() {
  const toasts = useSyncExternalStore(
    toastStore.subscribe,
    toastStore.getSnapshot,
    toastStore.getServerSnapshot,
  );
  const hovering = useRef(false);
  const focused = useRef(false);

  function syncTimers() {
    if (hovering.current || focused.current) toastStore.pause();
    else toastStore.resume();
  }

  function handleMouseEnter() {
    hovering.current = true;
    syncTimers();
  }

  function handleMouseLeave() {
    hovering.current = false;
    syncTimers();
  }

  function handleFocus() {
    focused.current = true;
    syncTimers();
  }

  function handleBlur() {
    focused.current = false;
    syncTimers();
  }

  const polite = toasts.filter((toast) => toast.kind !== "error");
  const alerts = toasts.filter((toast) => toast.kind === "error");

  return (
    <div
      className="toaster"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocusCapture={handleFocus}
      onBlurCapture={handleBlur}
    >
      <div className="toaster-region" role="status" aria-live="polite" aria-label="Notifications">
        <ul className="toast-list">
          {polite.map((toast) => (
            <ToastItem key={toast.id} toast={toast} />
          ))}
        </ul>
      </div>
      <div
        className="toaster-region"
        role="alert"
        aria-live="assertive"
        aria-label="Transaction errors"
      >
        <ul className="toast-list">
          {alerts.map((toast) => (
            <ToastItem key={toast.id} toast={toast} />
          ))}
        </ul>
      </div>
    </div>
  );
}
