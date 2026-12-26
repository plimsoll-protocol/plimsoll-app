/**
 * Toast notifications for transaction status updates.
 *
 * A small framework-free store: components subscribe, callers push. It keeps
 * the rules in one place so every transaction flow behaves the same way:
 *
 * - `pending` toasts stay until the flow updates or dismisses them.
 * - `success` and `info` toasts dismiss themselves; `error` toasts stay longer.
 * - A toast with a `key` replaces the earlier toast with that key.
 * - At most `MAX_TOASTS` are shown; the oldest resolved one makes room.
 * - `pause()` holds auto-dismiss timers (hover or focus in the UI).
 *
 * The store never touches `window`, so it is safe in a static export, in tests
 * and during server rendering.
 */

export type ToastKind = "info" | "success" | "error" | "pending";

export interface ToastAction {
  /** Link text, for example "View transaction". */
  label: string;
  /** Absolute URL, opened in a new tab. */
  href: string;
}

export interface Toast {
  id: string;
  kind: ToastKind;
  title: string;
  message?: string;
  action?: ToastAction;
  /** Stable key; a later toast with the same key replaces this one. */
  key?: string;
  /** Milliseconds before auto-dismiss. `null` keeps the toast until dismissed. */
  durationMs: number | null;
  createdAt: number;
}

export interface ToastInput {
  kind: ToastKind;
  title: string;
  message?: string;
  action?: ToastAction;
  key?: string;
  /** Overrides the default duration for the kind. */
  durationMs?: number | null;
}

export interface ToastPatch {
  kind?: ToastKind;
  title?: string;
  message?: string;
  action?: ToastAction;
  durationMs?: number | null;
}

/** Default auto-dismiss delays, in milliseconds. */
export const DEFAULT_DURATIONS: Readonly<Record<ToastKind, number | null>> = {
  info: 6_000,
  success: 6_000,
  error: 10_000,
  pending: null,
};

/** Maximum number of toasts on screen at the same time. */
export const MAX_TOASTS = 4;

export interface ToastStoreOptions {
  /** Clock, injectable for tests. */
  now?: () => number;
  schedule?: (run: () => void, ms: number) => ReturnType<typeof setTimeout>;
  cancel?: (handle: ReturnType<typeof setTimeout>) => void;
  max?: number;
  durations?: Partial<Record<ToastKind, number | null>>;
}

type TimerHandle = ReturnType<typeof setTimeout>;

interface TimerEntry {
  handle: TimerHandle | null;
  /** When the timer would fire, before any pause. */
  expiresAt: number;
  remainingMs: number;
}

const EMPTY_TOASTS: readonly Toast[] = Object.freeze([]);

export class ToastStore {
  private toasts: Toast[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly timers = new Map<string, TimerEntry>();
  private paused = false;
  private sequence = 0;
  private readonly clock: () => number;
  private readonly scheduleTimer: (run: () => void, ms: number) => TimerHandle;
  private readonly cancelTimer: (handle: TimerHandle) => void;
  private readonly max: number;
  private readonly durations: Readonly<Record<ToastKind, number | null>>;

  constructor(options: ToastStoreOptions = {}) {
    this.clock = options.now ?? (() => Date.now());
    this.scheduleTimer = options.schedule ?? ((run, ms) => setTimeout(run, ms));
    this.cancelTimer = options.cancel ?? ((handle) => clearTimeout(handle));
    this.max = Math.max(1, options.max ?? MAX_TOASTS);
    this.durations = { ...DEFAULT_DURATIONS, ...options.durations };
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Current toasts. The array only changes when the toasts change. */
  readonly getSnapshot = (): readonly Toast[] => this.toasts;

  /** Server rendering always starts with an empty stack. */
  readonly getServerSnapshot = (): readonly Toast[] => EMPTY_TOASTS;

  /** Add a toast, or replace the toast with the same key. Returns its id. */
  show(input: ToastInput): string {
    const existing = input.key ? this.toasts.find((toast) => toast.key === input.key) : undefined;
    const toast: Toast = {
      id: existing?.id ?? this.nextId(),
      kind: input.kind,
      title: input.title,
      message: input.message,
      action: input.action,
      key: input.key,
      durationMs: this.resolveDuration(input.kind, input.durationMs),
      createdAt: this.clock(),
    };

    this.toasts = this.trim([...this.toasts.filter((item) => item.id !== toast.id), toast]);
    this.startTimer(toast);
    this.notify();
    return toast.id;
  }

  /** Change a toast in place. Returns false when the toast is gone. */
  update(id: string, patch: ToastPatch): boolean {
    const existing = this.toasts.find((toast) => toast.id === id);
    if (!existing) return false;

    const kind = patch.kind ?? existing.kind;
    const durationChanged = patch.kind !== undefined || patch.durationMs !== undefined;
    const next: Toast = {
      ...existing,
      kind,
      title: patch.title ?? existing.title,
      message: patch.message ?? existing.message,
      action: patch.action ?? existing.action,
      durationMs: durationChanged
        ? this.resolveDuration(kind, patch.durationMs)
        : existing.durationMs,
    };

    this.toasts = this.toasts.map((toast) => (toast.id === id ? next : toast));
    if (durationChanged) this.startTimer(next);
    this.notify();
    return true;
  }

  dismiss(id: string): void {
    this.clearTimer(id);
    this.remove(id);
  }

  dismissAll(): void {
    for (const id of [...this.timers.keys()]) this.clearTimer(id);
    if (this.toasts.length === 0) return;
    this.toasts = [];
    this.notify();
  }

  /** Hold every auto-dismiss timer, keeping the time that was left. */
  pause(): void {
    if (this.paused) return;
    this.paused = true;
    const at = this.clock();
    for (const [id, entry] of this.timers) {
      if (entry.handle === null) continue;
      this.cancelTimer(entry.handle);
      this.timers.set(id, {
        handle: null,
        expiresAt: 0,
        remainingMs: Math.max(0, entry.expiresAt - at),
      });
    }
  }

  /** Restart the held timers with the time that was left. */
  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    for (const [id, entry] of [...this.timers]) {
      if (entry.handle !== null) continue;
      const remaining = Math.max(0, entry.remainingMs);
      const handle = this.scheduleTimer(() => this.expire(id), remaining);
      this.timers.set(id, {
        handle,
        expiresAt: this.clock() + remaining,
        remainingMs: remaining,
      });
    }
  }

  /** Drop every toast and timer. Useful when a test ends. */
  destroy(): void {
    this.dismissAll();
    this.listeners.clear();
    this.paused = false;
  }

  private nextId(): string {
    this.sequence += 1;
    return `toast-${this.sequence}`;
  }

  private resolveDuration(kind: ToastKind, explicit: number | null | undefined): number | null {
    if (explicit !== undefined) return explicit;
    return this.durations[kind] ?? null;
  }

  private startTimer(toast: Toast): void {
    this.clearTimer(toast.id);
    const duration = toast.durationMs;
    if (duration === null || duration <= 0) return;
    if (this.paused) {
      this.timers.set(toast.id, { handle: null, expiresAt: 0, remainingMs: duration });
      return;
    }
    const handle = this.scheduleTimer(() => this.expire(toast.id), duration);
    this.timers.set(toast.id, {
      handle,
      expiresAt: this.clock() + duration,
      remainingMs: duration,
    });
  }

  private expire(id: string): void {
    this.timers.delete(id);
    this.remove(id);
  }

  private clearTimer(id: string): void {
    const entry = this.timers.get(id);
    if (!entry) return;
    if (entry.handle !== null) this.cancelTimer(entry.handle);
    this.timers.delete(id);
  }

  private remove(id: string): void {
    if (!this.toasts.some((toast) => toast.id === id)) return;
    this.toasts = this.toasts.filter((toast) => toast.id !== id);
    this.notify();
  }

  /** Keep the stack short by dropping the oldest resolved toast first. */
  private trim(items: Toast[]): Toast[] {
    const next = [...items];
    while (next.length > this.max) {
      const resolved = next.findIndex((toast) => toast.kind !== "pending");
      const [dropped] = next.splice(resolved === -1 ? 0 : resolved, 1);
      if (dropped) this.clearTimer(dropped.id);
    }
    return next;
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

/** The app-wide store, used by the Toaster component and every transaction flow. */
export const toastStore = new ToastStore();

/** Show a toast in the app-wide store. */
export function showToast(input: ToastInput): string {
  return toastStore.show(input);
}

/** Dismiss a toast from the app-wide store. */
export function dismissToast(id: string): void {
  toastStore.dismiss(id);
}
