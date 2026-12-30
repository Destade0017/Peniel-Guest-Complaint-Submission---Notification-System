import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ToastViewport } from "./ToastViewport.jsx";

export const MAX_VISIBLE_TOASTS = 4;
export const TOAST_DEDUPE_WINDOW_MS = 1500;
export const TOAST_DEFAULT_DURATIONS = Object.freeze({
  success: 4500,
  info: 5000,
  warning: 6000,
  error: 7000,
});

const VALID_VARIANTS = new Set(["success", "error", "warning", "info"]);

function normalizeVariant(variant) {
  return VALID_VARIANTS.has(variant) ? variant : "info";
}

function normalizeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function createNoopToastApi() {
  return {
    add: () => null,
    success: () => null,
    error: () => null,
    warning: () => null,
    info: () => null,
    dismiss: () => {},
    clearAll: () => {},
  };
}

const NOOP_TOAST_API = Object.freeze(createNoopToastApi());
const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const toastsRef = useRef([]);
  const timersRef = useRef(new Map());
  const idCounterRef = useRef(0);
  const mountedRef = useRef(true);

  toastsRef.current = toasts;

  const clearTimer = useCallback((id) => {
    const entry = timersRef.current.get(id);
    if (!entry) return;
    if (entry.timerId !== null) {
      window.clearTimeout(entry.timerId);
    }
    timersRef.current.delete(id);
  }, []);

  const dismiss = useCallback(
    (id) => {
      if (!id) return;
      clearTimer(id);
      if (!mountedRef.current) return;
      setToasts((prev) => {
        const next = prev.filter((item) => item.id !== id);
        toastsRef.current = next;
        return next;
      });
    },
    [clearTimer]
  );

  const scheduleTimer = useCallback(
    (id, duration) => {
      clearTimer(id);
      if (!Number.isFinite(duration) || duration <= 0) return;
      const startedAt = Date.now();
      const timerId = window.setTimeout(() => {
        dismiss(id);
      }, duration);
      timersRef.current.set(id, {
        timerId,
        remainingMs: duration,
        startedAt,
        duration,
        pauseReasons: new Set(),
      });
    },
    [clearTimer, dismiss]
  );

  const pause = useCallback((id, reason = "hover") => {
    const entry = timersRef.current.get(id);
    if (!entry) return;
    if (entry.pauseReasons.has(reason)) return;
    const wasPaused = entry.pauseReasons.size > 0;
    entry.pauseReasons.add(reason);
    if (!wasPaused) {
      if (entry.timerId !== null) {
        window.clearTimeout(entry.timerId);
      }
      const elapsed = Date.now() - entry.startedAt;
      entry.remainingMs = Math.max(250, entry.remainingMs - elapsed);
      entry.timerId = null;
    }
  }, []);

  const resume = useCallback(
    (id, reason = "hover") => {
      const entry = timersRef.current.get(id);
      if (!entry) return;
      entry.pauseReasons.delete(reason);
      if (entry.pauseReasons.size > 0 || entry.timerId !== null || entry.remainingMs <= 0) {
        return;
      }
      entry.startedAt = Date.now();
      entry.timerId = window.setTimeout(() => {
        dismiss(id);
      }, entry.remainingMs);
    },
    [dismiss]
  );

  const clearAll = useCallback(() => {
    for (const entry of timersRef.current.values()) {
      if (entry.timerId !== null) {
        window.clearTimeout(entry.timerId);
      }
    }
    timersRef.current.clear();
    if (!mountedRef.current) return;
    toastsRef.current = [];
    setToasts([]);
  }, []);

  const add = useCallback(
    ({ variant = "info", message, title = "", duration, id: explicitId } = {}) => {
      const normalizedMessage = normalizeText(message);
      if (!normalizedMessage) return null;

      const normalizedVariant = normalizeVariant(variant);
      const normalizedTitle = normalizeText(title);
      const resolvedDuration =
        duration === undefined
          ? TOAST_DEFAULT_DURATIONS[normalizedVariant]
          : duration;
      const now = Date.now();

      const existing = toastsRef.current.find((item) => {
        if (explicitId && item.id === explicitId) return true;
        return (
          item.variant === normalizedVariant &&
          item.title === normalizedTitle &&
          item.message === normalizedMessage &&
          now - item.createdAt <= TOAST_DEDUPE_WINDOW_MS
        );
      });

      if (existing) {
        const refreshed = {
          ...existing,
          variant: normalizedVariant,
          title: normalizedTitle,
          message: normalizedMessage,
          duration: resolvedDuration,
          createdAt: now,
        };
        const next = toastsRef.current.map((item) =>
          item.id === existing.id ? refreshed : item
        );
        toastsRef.current = next;
        if (mountedRef.current) {
          setToasts(next);
        }
        scheduleTimer(existing.id, resolvedDuration);
        return existing.id;
      }

      idCounterRef.current += 1;
      const id = explicitId || `staff-toast-${idCounterRef.current}`;
      const newToast = {
        id,
        variant: normalizedVariant,
        title: normalizedTitle,
        message: normalizedMessage,
        duration: resolvedDuration,
        createdAt: now,
      };

      const combined = [...toastsRef.current, newToast];
      const overflowCount = Math.max(0, combined.length - MAX_VISIBLE_TOASTS);
      if (overflowCount > 0) {
        const evicted = combined.slice(0, overflowCount);
        for (const item of evicted) {
          clearTimer(item.id);
        }
      }

      const next = combined.slice(overflowCount);
      toastsRef.current = next;
      if (mountedRef.current) {
        setToasts(next);
      }
      scheduleTimer(id, resolvedDuration);
      return id;
    },
    [clearTimer, scheduleTimer]
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const entry of timersRef.current.values()) {
        if (entry.timerId !== null) {
          window.clearTimeout(entry.timerId);
        }
      }
      timersRef.current.clear();
    };
  }, []);

  const api = useMemo(
    () => ({
      add,
      success: (message, options = {}) =>
        add({ ...options, variant: "success", message }),
      error: (message, options = {}) =>
        add({ ...options, variant: "error", message }),
      warning: (message, options = {}) =>
        add({ ...options, variant: "warning", message }),
      info: (message, options = {}) =>
        add({ ...options, variant: "info", message }),
      dismiss,
      clearAll,
    }),
    [add, dismiss, clearAll]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastViewport
        toasts={toasts}
        onDismiss={dismiss}
        onPause={pause}
        onResume={resume}
      />
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext) || NOOP_TOAST_API;
}
