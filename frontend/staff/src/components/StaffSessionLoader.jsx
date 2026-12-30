import { StaffBrandMark } from "./StaffBrandMark.jsx";

export function StaffSessionLoader() {
  return (
    <div className="mx-auto w-full max-w-[440px]">
      <div className="staff-card-gold-top rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-6 py-8 shadow-[var(--shadow-xs)] sm:px-8 sm:py-9">
        <div className="flex flex-col items-center text-center">
          <StaffBrandMark size="md" alt="Peniel Apartments" />
          <p className="mt-3 text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
            Peniel Apartments
          </p>
          <p className="mt-0.5 text-[12px] font-medium text-[var(--text-tertiary)]">
            Staff Portal
          </p>
        </div>

        <div
          aria-hidden="true"
          className="my-6 border-t border-[var(--border-hairline)]"
        />

        <div
          role="status"
          aria-live="polite"
          aria-busy="true"
          className="flex flex-col items-center text-center"
        >
          <span
            aria-hidden="true"
            className="inline-block h-[18px] w-[18px] rounded-full border-2 border-[var(--staff-navy-border)] border-t-[var(--staff-navy)] animate-spin motion-reduce:animate-none"
          />
          <p className="mt-3 text-[14px] font-medium text-[var(--text-primary)]">
            Verifying session...
          </p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
            Restoring your workspace securely.
          </p>
        </div>
      </div>
    </div>
  );
}
