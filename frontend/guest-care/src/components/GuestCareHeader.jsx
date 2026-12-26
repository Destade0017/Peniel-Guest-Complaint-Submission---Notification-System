import { useEffect, useRef, useState } from "react";
import { BrandLogo } from "@shared/components/BrandLogo.jsx";
import { ArrowIcon } from "./ArrowIcon.jsx";

const SECTION_LINKS = Object.freeze([
  { href: "#care-actions", label: "Guest Care" },
  { href: "#commitments", label: "Our Approach" },
  { href: "#assistance", label: "Assistance" },
]);

export function GuestCareHeader({ links }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!menuOpen) {
      if (wasOpenRef.current) {
        menuButtonRef.current?.focus();
      }
      wasOpenRef.current = false;
      return undefined;
    }

    wasOpenRef.current = true;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [menuOpen]);

  function handleCloseMenu() {
    setMenuOpen(false);
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-guest-canvas)] shadow-[var(--shadow-xs)]">
      <div className="relative z-20 mx-auto flex h-14 max-w-[1200px] items-center justify-between gap-4 bg-[var(--bg-guest-canvas)] px-4 sm:px-6 lg:h-16 lg:px-8">
        <a
          href="#top"
          onClick={handleCloseMenu}
          className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-lg py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]"
        >
          <BrandLogo size="sm" alt="Peniel Serviced Apartments" />
          <span
            aria-hidden="true"
            className="h-4 w-px shrink-0 bg-[var(--border-hairline)] sm:h-5"
          />
          <span className="min-w-0 leading-tight">
            <span
              aria-hidden="true"
              className="hidden whitespace-nowrap text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] sm:block"
            >
              Peniel Serviced Apartments
            </span>
            <span className="block whitespace-nowrap text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] sm:text-[11px] sm:font-medium sm:tracking-[0.01em] sm:text-[var(--text-tertiary)]">
              Guest Care
            </span>
          </span>
        </a>

        <nav aria-label="Primary" className="hidden items-center gap-8 lg:flex">
          {SECTION_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="inline-flex min-h-11 items-center text-[14px] font-medium text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:text-[var(--text-primary)]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center lg:flex">
          <a
            href={links.submitComplaintUrl}
            className="group inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--brand-pine)] px-4.5 py-2 text-[14px] font-medium text-[var(--text-on-brand)] transition-[background-color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:bg-[var(--brand-pine-hover)] active:scale-[0.985]"
          >
            <span>Submit a Complaint</span>
            <ArrowIcon />
          </a>
        </div>

        <button
          ref={menuButtonRef}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-guest-care-nav"
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          onClick={() => setMenuOpen((prev) => !prev)}
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-guest-canvas)] text-[var(--text-primary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] lg:hidden cursor-pointer"
        >
          {menuOpen ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              className="h-5 w-5"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 5l10 10M15 5 5 15" />
            </svg>
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              className="h-5 w-5"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 6.5h13M3.5 13.5h13" />
            </svg>
          )}
        </button>
      </div>

      {menuOpen && (
        <>
          <div
            data-testid="mobile-nav-backdrop"
            aria-hidden="true"
            onClick={handleCloseMenu}
            className="guest-care-fade animate-peniel-fade fixed inset-x-0 top-14 bottom-0 z-10 bg-[rgba(17,33,28,0.42)] lg:hidden"
          />
          <div
            id="mobile-guest-care-nav"
            className="guest-care-fade animate-peniel-fade relative z-20 max-h-[calc(100dvh-3.5rem)] overflow-y-auto overscroll-contain border-t border-[var(--border-hairline)] bg-[var(--bg-guest-canvas)] shadow-[var(--shadow-md)] lg:hidden"
          >
          <nav
            aria-label="Mobile navigation"
            className="mx-auto flex max-w-[1200px] flex-col px-4 py-4 sm:px-6"
          >
            <div className="flex flex-col divide-y divide-[var(--border-hairline)] border-b border-[var(--border-hairline)]">
              {SECTION_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={handleCloseMenu}
                  className="flex min-h-11 items-center justify-between py-2.5 text-[15px] font-medium text-[var(--text-primary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--brand-pine)]"
                >
                  <span>{item.label}</span>
                  <ArrowIcon className="text-[var(--text-tertiary)]" />
                </a>
              ))}
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <a
                href={links.submitComplaintUrl}
                className="group inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-[var(--brand-pine)] px-5 py-3 text-[15px] font-medium text-[var(--text-on-brand)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--brand-pine-hover)]"
              >
                <span>Submit a Complaint</span>
                <ArrowIcon />
              </a>
              <div className="grid grid-cols-1 gap-1 pt-1 sm:grid-cols-2 sm:gap-2">
                <a
                  href={links.trackComplaintUrl}
                  className="group inline-flex min-h-11 items-center justify-between rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2.5 text-[14px] font-medium text-[var(--brand-pine)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)]"
                >
                  <span>Track a Complaint</span>
                  <ArrowIcon />
                </a>
                <a
                  href={links.shareFeedbackUrl}
                  className="group inline-flex min-h-11 items-center justify-between rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2.5 text-[14px] font-medium text-[var(--brand-pine)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)]"
                >
                  <span>Share Feedback</span>
                  <ArrowIcon />
                </a>
              </div>
            </div>
          </nav>
          </div>
        </>
      )}
    </header>
  );
}
