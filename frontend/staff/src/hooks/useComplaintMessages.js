import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  fetchStaffComplaintMessages,
  sendStaffComplaintMessage,
} from "../api/staffComplaintMessages.js";

export const MESSAGE_POLL_INTERVAL_MS = 10_000;
export const MESSAGE_MAX_LENGTH = 2000;
const RATE_LIMIT_BACKOFF_INITIAL_MS = 30_000;
const RATE_LIMIT_BACKOFF_MAX_MS = 120_000;

function generateMessageRequestId() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `msg-${globalThis.crypto.randomUUID()}`;
  }
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function compareMessagesChronological(a, b) {
  const timeA = Date.parse(a?.createdAt || "") || 0;
  const timeB = Date.parse(b?.createdAt || "") || 0;
  if (timeA !== timeB) return timeA - timeB;
  return String(a?.id || "").localeCompare(String(b?.id || ""));
}

export function mergeMessagesById(existing = [], incoming = []) {
  if (!Array.isArray(incoming) || incoming.length === 0) return existing;
  const map = new Map();
  for (const msg of existing) {
    if (msg?.id) map.set(msg.id, msg);
  }
  for (const msg of incoming) {
    if (msg?.id) map.set(msg.id, msg);
  }
  return Array.from(map.values()).sort(compareMessagesChronological);
}

function isAbortError(err) {
  return err?.name === "AbortError";
}

function isDocumentVisible() {
  if (typeof document === "undefined") return true;
  return document.visibilityState !== "hidden";
}

function isIdempotencyConflictMessage(message) {
  return typeof message === "string" && /clientRequestId/i.test(message);
}

export function useComplaintMessages({
  token,
  complaintId,
  active,
  onLogout,
}) {
  const [messages, setMessages] = useState([]);
  const [hasLoadedInitial, setHasLoadedInitial] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [sendError, setSendError] = useState("");
  const [pollError, setPollError] = useState("");
  const [accessLost, setAccessLost] = useState(false);
  const [pollingStopped, setPollingStopped] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [prevCursor, setPrevCursor] = useState(null);
  const [nextCursor, setNextCursor] = useState(null);
  const [permissions, setPermissions] = useState({
    canPost: false,
    readOnlyReason: null,
  });
  const [draft, setDraftState] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [isVisible, setIsVisible] = useState(isDocumentVisible);
  const [prependCount, setPrependCount] = useState(0);

  const complaintIdRef = useRef(complaintId);
  complaintIdRef.current = complaintId;
  const generationRef = useRef(0);
  const sendingRef = useRef(false);
  const loadingOlderRef = useRef(false);
  const loadingInitialRef = useRef(false);
  const pollingInFlightRef = useRef(false);
  const pollTimerRef = useRef(null);
  const rateLimitBackoffRef = useRef(0);

  // Separate controllers so closing/switching aborts everything cleanly
  const initialControllerRef = useRef(null);
  const olderControllerRef = useRef(null);
  const pollControllerRef = useRef(null);
  const sendControllerRef = useRef(null);

  // Content-bound idempotency snapshot: { id, body }
  const pendingRequestRef = useRef(null);

  // Live mirrors for async callbacks
  const nextCursorRef = useRef(null);
  const prevCursorRef = useRef(null);
  const hasOlderRef = useRef(false);
  const hasLoadedInitialRef = useRef(false);
  const activeRef = useRef(active);
  const isVisibleRef = useRef(isVisible);
  const accessLostRef = useRef(false);
  const pollingStoppedRef = useRef(false);

  nextCursorRef.current = nextCursor;
  prevCursorRef.current = prevCursor;
  hasOlderRef.current = hasOlder;
  hasLoadedInitialRef.current = hasLoadedInitial;
  activeRef.current = active;
  isVisibleRef.current = isVisible;
  accessLostRef.current = accessLost;
  pollingStoppedRef.current = pollingStopped;

  const clearPollTimer = useCallback(() => {
    if (pollTimerRef.current !== null) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const abortReadRequests = useCallback(() => {
    initialControllerRef.current?.abort();
    initialControllerRef.current = null;
    olderControllerRef.current?.abort();
    olderControllerRef.current = null;
    pollControllerRef.current?.abort();
    pollControllerRef.current = null;
    loadingInitialRef.current = false;
    loadingOlderRef.current = false;
    pollingInFlightRef.current = false;
  }, []);

  const abortAllRequests = useCallback(() => {
    abortReadRequests();
    sendControllerRef.current?.abort();
    sendControllerRef.current = null;
    sendingRef.current = false;
  }, [abortReadRequests]);

  const handleAccessLost = useCallback(
    (message = "You no longer have access to this conversation.") => {
      clearPollTimer();
      abortAllRequests();
      setMessages([]);
      setHasOlder(false);
      setPrevCursor(null);
      setNextCursor(null);
      prevCursorRef.current = null;
      nextCursorRef.current = null;
      hasOlderRef.current = false;
      setPermissions({ canPost: false, readOnlyReason: "ACCESS_LOST" });
      setAccessLost(true);
      setPollingStopped(true);
      accessLostRef.current = true;
      pollingStoppedRef.current = true;
      setLoadError(message);
      setPollError("");
      setSendError("");
      setLoadingInitial(false);
      setLoadingOlder(false);
      setSending(false);
    },
    [clearPollTimer, abortAllRequests]
  );

  // Reset all complaint-specific state when complaintId changes
  useEffect(() => {
    generationRef.current += 1;
    clearPollTimer();
    abortAllRequests();

    setMessages([]);
    setHasLoadedInitial(false);
    setLoadingInitial(false);
    setLoadingOlder(false);
    setSending(false);
    setLoadError("");
    setSendError("");
    setPollError("");
    setAccessLost(false);
    setPollingStopped(false);
    setHasOlder(false);
    setPrevCursor(null);
    setNextCursor(null);
    setPermissions({ canPost: false, readOnlyReason: null });
    setDraftState("");
    setFieldError("");
    setPrependCount(0);

    pendingRequestRef.current = null;
    nextCursorRef.current = null;
    prevCursorRef.current = null;
    hasOlderRef.current = false;
    hasLoadedInitialRef.current = false;
    accessLostRef.current = false;
    pollingStoppedRef.current = false;
    rateLimitBackoffRef.current = 0;

    return () => {
      generationRef.current += 1;
      clearPollTimer();
      abortAllRequests();
    };
  }, [complaintId, clearPollTimer, abortAllRequests]);

  // Track browser tab visibility
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const handleVisibilityChange = () => {
      const visible = document.visibilityState !== "hidden";
      setIsVisible(visible);
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const loadInitial = useCallback(async () => {
    if (!token || !complaintId || loadingInitialRef.current || accessLostRef.current) return;

    const myGen = generationRef.current;
    const targetId = complaintId;
    initialControllerRef.current?.abort();
    const controller = new AbortController();
    initialControllerRef.current = controller;
    loadingInitialRef.current = true;
    setLoadingInitial(true);
    setLoadError("");

    try {
      const result = await fetchStaffComplaintMessages(token, targetId, {
        signal: controller.signal,
      });
      if (generationRef.current !== myGen || complaintIdRef.current !== targetId) return;

      rateLimitBackoffRef.current = 0;
      setMessages(result.data);
      setHasOlder(result.pageInfo.hasMore);
      setPrevCursor(result.pageInfo.prevCursor);
      setNextCursor(result.pageInfo.nextCursor);
      hasOlderRef.current = result.pageInfo.hasMore;
      prevCursorRef.current = result.pageInfo.prevCursor;
      nextCursorRef.current = result.pageInfo.nextCursor;
      setPermissions(result.permissions);
      setHasLoadedInitial(true);
      hasLoadedInitialRef.current = true;
      setPollingStopped(false);
      pollingStoppedRef.current = false;
      setPollError("");
    } catch (err) {
      if (isAbortError(err)) return;
      if (generationRef.current !== myGen || complaintIdRef.current !== targetId) return;

      if (err instanceof ApiError) {
        if (err.status === 401) {
          clearPollTimer();
          abortAllRequests();
          setPollingStopped(true);
          pollingStoppedRef.current = true;
          onLogout?.("Your session has expired. Please sign in again.");
          return;
        }
        if (err.status === 404) {
          handleAccessLost();
          return;
        }
        if (err.status === 403) {
          clearPollTimer();
          setPollingStopped(true);
          pollingStoppedRef.current = true;
          setLoadError(err.message || "You do not have permission to view this conversation.");
          return;
        }
        if (err.status === 429) {
          const nextBackoff = rateLimitBackoffRef.current
            ? Math.min(rateLimitBackoffRef.current * 2, RATE_LIMIT_BACKOFF_MAX_MS)
            : RATE_LIMIT_BACKOFF_INITIAL_MS;
          rateLimitBackoffRef.current = nextBackoff;
          setLoadError(err.message || "Too many requests. Please wait a moment and try again.");
          return;
        }
        setLoadError(err.message || "Could not load conversation messages.");
      } else {
        setLoadError("We could not reach the server. Please try again.");
      }
    } finally {
      if (initialControllerRef.current === controller) {
        initialControllerRef.current = null;
        loadingInitialRef.current = false;
      }
      if (generationRef.current === myGen && complaintIdRef.current === targetId) {
        setLoadingInitial(false);
      }
    }
  }, [token, complaintId, onLogout, clearPollTimer, abortAllRequests, handleAccessLost]);

  const loadOlder = useCallback(async () => {
    if (
      !token ||
      !complaintId ||
      loadingOlderRef.current ||
      !hasOlderRef.current ||
      !prevCursorRef.current ||
      accessLostRef.current
    ) {
      return { ok: false };
    }

    const myGen = generationRef.current;
    const targetId = complaintId;
    const cursor = prevCursorRef.current;
    olderControllerRef.current?.abort();
    const controller = new AbortController();
    olderControllerRef.current = controller;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    setPollError("");

    try {
      const result = await fetchStaffComplaintMessages(token, targetId, {
        before: cursor,
        signal: controller.signal,
      });
      if (generationRef.current !== myGen || complaintIdRef.current !== targetId) {
        return { ok: false };
      }

      rateLimitBackoffRef.current = 0;
      setMessages((prev) => mergeMessagesById(result.data, prev));
      setHasOlder(result.pageInfo.hasMore);
      setPrevCursor(result.pageInfo.prevCursor);
      hasOlderRef.current = result.pageInfo.hasMore;
      prevCursorRef.current = result.pageInfo.prevCursor;
      setPermissions(result.permissions);
      setPrependCount((c) => c + 1);
      return { ok: true };
    } catch (err) {
      if (isAbortError(err)) return { ok: false };
      if (generationRef.current !== myGen || complaintIdRef.current !== targetId) {
        return { ok: false };
      }

      if (err instanceof ApiError) {
        if (err.status === 401) {
          clearPollTimer();
          abortAllRequests();
          setPollingStopped(true);
          pollingStoppedRef.current = true;
          onLogout?.("Your session has expired. Please sign in again.");
          return { ok: false };
        }
        if (err.status === 404) {
          handleAccessLost();
          return { ok: false };
        }
        if (err.status === 403) {
          clearPollTimer();
          setPollingStopped(true);
          pollingStoppedRef.current = true;
          setPollError(err.message || "You do not have permission to load older messages.");
          return { ok: false };
        }
        if (err.status === 429) {
          rateLimitBackoffRef.current = rateLimitBackoffRef.current
            ? Math.min(rateLimitBackoffRef.current * 2, RATE_LIMIT_BACKOFF_MAX_MS)
            : RATE_LIMIT_BACKOFF_INITIAL_MS;
          setPollError(err.message || "Too many requests. Please wait a moment before loading more.");
          return { ok: false };
        }
        setPollError(err.message || "Could not load earlier messages.");
      } else {
        setPollError("We could not reach the server to load earlier messages.");
      }
      return { ok: false };
    } finally {
      if (olderControllerRef.current === controller) {
        olderControllerRef.current = null;
        loadingOlderRef.current = false;
      }
      if (generationRef.current === myGen && complaintIdRef.current === targetId) {
        setLoadingOlder(false);
      }
    }
  }, [token, complaintId, onLogout, clearPollTimer, abortAllRequests, handleAccessLost]);

  // Trigger initial load once when workspace opens on Internal Conversation
  useEffect(() => {
    if (!active || !token || !complaintId) return;
    if (hasLoadedInitialRef.current || accessLostRef.current || pollingStoppedRef.current) return;
    if (loadError) return;
    loadInitial();
  }, [active, token, complaintId, loadError, loadInitial]);

  // Chained setTimeout polling — strictly while open, active, tab visible, loaded, and unblocked
  useEffect(() => {
    if (
      !active ||
      !isVisible ||
      !hasLoadedInitial ||
      accessLost ||
      pollingStopped ||
      !token ||
      !complaintId
    ) {
      clearPollTimer();
      pollControllerRef.current?.abort();
      pollControllerRef.current = null;
      pollingInFlightRef.current = false;
      return undefined;
    }

    let cancelled = false;
    const myGen = generationRef.current;
    const targetId = complaintId;

    const scheduleNext = () => {
      if (cancelled) return;
      clearPollTimer();
      const delay = rateLimitBackoffRef.current || MESSAGE_POLL_INTERVAL_MS;
      pollTimerRef.current = setTimeout(() => {
        runPoll();
      }, delay);
    };

    const runPoll = async () => {
      if (
        cancelled ||
        !activeRef.current ||
        !isVisibleRef.current ||
        !isDocumentVisible() ||
        accessLostRef.current ||
        pollingStoppedRef.current ||
        !hasLoadedInitialRef.current ||
        pollingInFlightRef.current
      ) {
        return;
      }

      const controller = new AbortController();
      pollControllerRef.current = controller;
      pollingInFlightRef.current = true;

      try {
        const result = await fetchStaffComplaintMessages(token, targetId, {
          ...(nextCursorRef.current ? { after: nextCursorRef.current } : {}),
          signal: controller.signal,
        });
        if (cancelled || generationRef.current !== myGen || complaintIdRef.current !== targetId) {
          return;
        }

        rateLimitBackoffRef.current = 0;
        setPollError("");
        if (result.data.length > 0) {
          setMessages((prev) => mergeMessagesById(prev, result.data));
        }
        if (result.pageInfo.nextCursor) {
          setNextCursor(result.pageInfo.nextCursor);
          nextCursorRef.current = result.pageInfo.nextCursor;
        }
        // Only update prevCursor/hasOlder when no cursor existed yet (initial empty thread)
        if (!prevCursorRef.current && result.pageInfo.hasMore && result.pageInfo.prevCursor) {
          setHasOlder(true);
          setPrevCursor(result.pageInfo.prevCursor);
          hasOlderRef.current = true;
          prevCursorRef.current = result.pageInfo.prevCursor;
        }
        setPermissions(result.permissions);
        scheduleNext();
      } catch (err) {
        if (isAbortError(err) || cancelled) return;
        if (generationRef.current !== myGen || complaintIdRef.current !== targetId) return;

        if (err instanceof ApiError) {
          if (err.status === 401) {
            clearPollTimer();
            abortAllRequests();
            setPollingStopped(true);
            pollingStoppedRef.current = true;
            onLogout?.("Your session has expired. Please sign in again.");
            return;
          }
          if (err.status === 404) {
            handleAccessLost();
            return;
          }
          if (err.status === 403) {
            clearPollTimer();
            setPollingStopped(true);
            pollingStoppedRef.current = true;
            setPollError(err.message || "You do not have permission to view this conversation.");
            return;
          }
          if (err.status === 429) {
            const nextBackoff = rateLimitBackoffRef.current
              ? Math.min(rateLimitBackoffRef.current * 2, RATE_LIMIT_BACKOFF_MAX_MS)
              : RATE_LIMIT_BACKOFF_INITIAL_MS;
            rateLimitBackoffRef.current = nextBackoff;
            setPollError(
              err.message || "Message refresh paused briefly due to rate limiting."
            );
            scheduleNext();
            return;
          }
          setPollError("Could not check for new messages. Retrying shortly.");
        } else {
          setPollError("Connection issue while checking for new messages. Retrying shortly.");
        }
        scheduleNext();
      } finally {
        if (pollControllerRef.current === controller) {
          pollControllerRef.current = null;
          pollingInFlightRef.current = false;
        }
      }
    };

    scheduleNext();

    return () => {
      cancelled = true;
      clearPollTimer();
      pollControllerRef.current?.abort();
      pollControllerRef.current = null;
      pollingInFlightRef.current = false;
    };
  }, [
    active,
    isVisible,
    hasLoadedInitial,
    accessLost,
    pollingStopped,
    token,
    complaintId,
    onLogout,
    clearPollTimer,
    abortAllRequests,
    handleAccessLost,
  ]);

  const setDraft = useCallback((value) => {
    setDraftState(value);
    setFieldError("");
  }, []);

  const sendMessage = useCallback(async () => {
    if (!token || !complaintId || sendingRef.current || accessLostRef.current) {
      return { ok: false };
    }
    if (!permissions.canPost) {
      return { ok: false };
    }

    const trimmed = draft.trim();
    if (!trimmed) {
      setFieldError("Enter a message before sending.");
      return { ok: false };
    }
    if (trimmed.length > MESSAGE_MAX_LENGTH) {
      setFieldError(`Message must be ${MESSAGE_MAX_LENGTH} characters or fewer.`);
      return { ok: false };
    }

    setFieldError("");
    setSendError("");

    const targetId = complaintId;
    const prev = pendingRequestRef.current;
    const isExactRetry =
      prev !== null && prev.complaintId === targetId && prev.body === trimmed;
    const clientRequestId = isExactRetry ? prev.id : generateMessageRequestId();
    pendingRequestRef.current = { id: clientRequestId, complaintId: targetId, body: trimmed };

    const myGen = generationRef.current;
    sendControllerRef.current?.abort();
    const controller = new AbortController();
    sendControllerRef.current = controller;
    sendingRef.current = true;
    setSending(true);

    try {
      const result = await sendStaffComplaintMessage(token, targetId, {
        body: trimmed,
        clientRequestId,
        signal: controller.signal,
      });
      if (generationRef.current !== myGen || complaintIdRef.current !== targetId) {
        return { ok: false };
      }

      if (result.message) {
        setMessages((existing) => mergeMessagesById(existing, [result.message]));
      }
      setDraftState("");
      pendingRequestRef.current = null;
      setSendError("");
      setFieldError("");
      rateLimitBackoffRef.current = 0;
      return { ok: true, duplicate: result.duplicate };
    } catch (err) {
      if (isAbortError(err)) return { ok: false };
      if (generationRef.current !== myGen || complaintIdRef.current !== targetId) {
        return { ok: false };
      }

      if (err instanceof ApiError) {
        if (err.status === 401) {
          clearPollTimer();
          abortAllRequests();
          setPollingStopped(true);
          pollingStoppedRef.current = true;
          onLogout?.("Your session has expired. Please sign in again.");
          return { ok: false };
        }
        if (err.status === 404) {
          handleAccessLost();
          return { ok: false };
        }
        if (err.status === 403) {
          clearPollTimer();
          setPollingStopped(true);
          pollingStoppedRef.current = true;
          setSendError(err.message || "You do not have permission to send messages.");
          return { ok: false };
        }
        if (err.status === 400 && err.errors?.body) {
          setFieldError(err.errors.body);
          return { ok: false };
        }
        if (err.status === 409) {
          if (isIdempotencyConflictMessage(err.message)) {
            pendingRequestRef.current = null;
          }
          setSendError(err.message || "This message could not be sent due to a complaint conflict.");
          return { ok: false };
        }
        if (err.status === 429) {
          rateLimitBackoffRef.current = rateLimitBackoffRef.current
            ? Math.min(rateLimitBackoffRef.current * 2, RATE_LIMIT_BACKOFF_MAX_MS)
            : RATE_LIMIT_BACKOFF_INITIAL_MS;
          setSendError(err.message || "Too many messages sent. Please wait a moment and try again.");
          return { ok: false };
        }
        setSendError(err.message || "Could not send message. Please try again.");
      } else {
        setSendError("We could not reach the server. Your draft is saved — please retry.");
      }
      return { ok: false };
    } finally {
      if (sendControllerRef.current === controller) {
        sendControllerRef.current = null;
        sendingRef.current = false;
      }
      if (generationRef.current === myGen && complaintIdRef.current === targetId) {
        setSending(false);
      }
    }
  }, [
    token,
    complaintId,
    draft,
    permissions.canPost,
    onLogout,
    clearPollTimer,
    abortAllRequests,
    handleAccessLost,
  ]);

  const retryInitial = useCallback(() => {
    setLoadError("");
    setPollingStopped(false);
    pollingStoppedRef.current = false;
    loadInitial();
  }, [loadInitial]);

  return {
    messages,
    hasLoadedInitial,
    loadingInitial,
    loadingOlder,
    sending,
    loadError,
    sendError,
    pollError,
    accessLost,
    hasOlder,
    permissions,
    draft,
    fieldError,
    prependCount,
    setDraft,
    loadOlder,
    sendMessage,
    retryInitial,
  };
}
