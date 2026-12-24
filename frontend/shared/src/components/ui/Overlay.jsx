import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import Button from "./Button.jsx";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

const overlayStack = [];
let savedBodyOverflow = null;

function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hasAttribute("hidden")) return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    return true;
  });
}

function handleOverlayKeyDown(event) {
  if (overlayStack.length === 0) return;
  const top = overlayStack[overlayStack.length - 1];

  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    top.onCloseRef.current?.();
    return;
  }

  if (event.key !== "Tab") return;

  const panel = top.panelRef.current;
  if (!panel) return;

  const focusables = getFocusableElements(panel);
  if (focusables.length === 0) {
    event.preventDefault();
    panel.focus();
    return;
  }

  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;

  if (!panel.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }

  if (event.shiftKey) {
    if (active === first || active === panel) {
      event.preventDefault();
      last.focus();
    }
  } else if (active === last) {
    event.preventDefault();
    first.focus();
  }
}

function registerOverlay(entry) {
  if (overlayStack.length === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleOverlayKeyDown);
  }
  overlayStack.push(entry);
}

function unregisterOverlay(entry) {
  const index = overlayStack.indexOf(entry);
  if (index !== -1) {
    overlayStack.splice(index, 1);
  }
  if (overlayStack.length === 0) {
    document.removeEventListener("keydown", handleOverlayKeyDown);
    if (savedBodyOverflow !== null) {
      document.body.style.overflow = savedBodyOverflow;
      savedBodyOverflow = null;
    }
  }
}

export function hasActiveOverlay() {
  return overlayStack.length > 0;
}

export function useDialogLifecycle(open, onClose) {
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;

    const previouslyFocused = document.activeElement;
    const entry = { panelRef, onCloseRef };
    registerOverlay(entry);
    panelRef.current?.focus();

    return () => {
      unregisterOverlay(entry);
      if (
        previouslyFocused &&
        previouslyFocused.isConnected &&
        typeof previouslyFocused.focus === "function"
      ) {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  return panelRef;
}

function renderInPortal(node) {
  if (typeof document === "undefined") return node;
  return createPortal(node, document.body);
}

export function Modal({
  open,
  onClose,
  title,
  description,
  footer,
  maxWidth = "max-w-md",
  children,
}) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useDialogLifecycle(open, onClose);

  if (!open) return null;

  return renderInPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[rgba(27,33,30,0.42)] animate-peniel-fade"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={`w-full ${maxWidth} max-h-[calc(100vh-2rem)] supports-[height:100dvh]:max-h-[calc(100dvh-2rem)] flex flex-col rounded-[20px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] shadow-[var(--shadow-lg)] animate-peniel-modal overflow-hidden focus:outline-none`}
      >
        <div className="shrink-0 px-6 pt-6 pb-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            {title && (
              <h2
                id={titleId}
                className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]"
              >
                {title}
              </h2>
            )}
            {description && (
              <p id={descId} className="mt-1 text-[14px] text-[var(--text-secondary)] leading-relaxed">
                {description}
              </p>
            )}
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors duration-150 cursor-pointer"
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5">
                <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
              </svg>
            </button>
          )}
        </div>
        {children && (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-5">
            {children}
          </div>
        )}
        {footer && (
          <div className="shrink-0 px-6 py-4 bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  confirmVariant = "primary",
  loading = false,
  children,
}) {
  return (
    <Modal
      open={open}
      onClose={loading ? undefined : onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={confirmVariant} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  description,
  footer,
  widthClass = "max-w-lg",
  children,
}) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useDialogLifecycle(open, onClose);

  if (!open) return null;

  return renderInPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[rgba(27,33,30,0.42)] animate-peniel-fade"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={`w-full ${widthClass} h-full bg-[var(--bg-elevated)] border-l border-[var(--border-hairline)] shadow-[var(--shadow-lg)] animate-peniel-drawer flex flex-col focus:outline-none rounded-l-[20px]`}
      >
        <div className="shrink-0 px-6 pt-6 pb-4 border-b border-[var(--border-hairline)] flex items-start justify-between gap-4">
          <div className="min-w-0">
            {title && (
              <h2
                id={titleId}
                className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]"
              >
                {title}
              </h2>
            )}
            {description && (
              <p id={descId} className="mt-1 text-[13px] text-[var(--text-secondary)]">
                {description}
              </p>
            )}
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors duration-150 cursor-pointer"
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5">
                <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
              </svg>
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5">
          {children}
        </div>
        {footer && (
          <div className="shrink-0 px-6 py-4 bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
