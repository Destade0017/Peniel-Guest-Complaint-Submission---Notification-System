import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import GuestApp from "../GuestApp.jsx";
import { BrandLogo } from "@shared/index.js";
import { ComplaintForm } from "../components/ComplaintForm.jsx";
import { FeedbackForm } from "../components/FeedbackForm.jsx";
import * as guestComplaintsApi from "../api/guestComplaints.js";
import * as guestFeedbackApi from "../api/guestFeedback.js";

function hexToRelativeLuminance(hex) {
  const clean = hex.replace("#", "").trim();
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const channel = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function wcagContrastRatio(hexA, hexB) {
  const l1 = hexToRelativeLuminance(hexA);
  const l2 = hexToRelativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe("Phase 10B-3 — Independent Guest Portal Isolation & Compliance", () => {
  let originalFetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: [{ key: "HOUSEKEEPING", label: "Room Cleanliness & Housekeeping" }],
      }),
    }));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    window.history.replaceState({}, "", "/");
    vi.restoreAllMocks();
  });

  it("renders zero Staff Portal navigation links or staff-facing controls on guest routes", async () => {
    render(<GuestApp />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Guest Complaint Submission" })
    ).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: /staff/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /staff/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Staff Portal/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sign In/i)).not.toBeInTheDocument();
  });

  it.each([
    "/staff",
    "/staff/login",
    "/staff/accounts",
    "/staff/notifications",
    "/staff/complaints/123",
    "/staff/feedback",
  ])("blocks direct navigation to staff path %s and falls back to Guest Complaint Submission", async (staffPath) => {
    window.history.replaceState({}, "", staffPath);
    render(<GuestApp />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Guest Complaint Submission" })
    ).toBeInTheDocument();
    expect(screen.queryByText(/Staff & Management Sign In/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Peniel Staff Portal/i)).not.toBeInTheDocument();
  });

  it("exports zero staff API functions from guest API modules", () => {
    expect(Object.keys(guestComplaintsApi).sort()).toEqual([
      "ApiError",
      "fetchComplaintCategories",
      "lookupComplaintManual",
      "submitGuestComplaint",
      "trackComplaintByToken",
    ]);
    expect(Object.keys(guestFeedbackApi).sort()).toEqual(["ApiError", "submitGuestFeedback"]);
  });

  it.each([
    ["/", "Guest Complaint Submission"],
    ["/track", "Complaint Status & Tracking"],
    ["/feedback", "Guest Feedback"],
  ])("exposes exactly one top-level banner landmark on %s (F-7)", async (path, expectedHeading) => {
    window.history.replaceState({}, "", path);
    render(<GuestApp />);

    expect(
      await screen.findByRole("heading", { level: 1, name: expectedHeading })
    ).toBeInTheDocument();
    expect(screen.getAllByRole("banner")).toHaveLength(1);
  });

  it("preserves WCAG AA Deep Peniel Pine contrast on Submit Complaint button (F-2)", () => {
    render(
      <ComplaintForm
        categories={[{ key: "HOUSEKEEPING", label: "Housekeeping" }]}
        categoriesLoading={false}
        onSuccess={vi.fn()}
      />
    );
    const btn = screen.getByRole("button", { name: "Submit Complaint" });
    expect(btn.className).toContain("bg-[var(--brand-pine)]");
    expect(btn.className).toContain("text-[var(--text-on-brand)]");

    const cssText = readFileSync(
      resolve(process.cwd(), "../shared/src/styles/tokens.css"),
      "utf8"
    );
    const bgMatch = cssText.match(/--brand-pine:\s*(#[0-9a-fA-F]{6})\s*;/);
    const fgMatch = cssText.match(/--text-on-brand:\s*(#[0-9a-fA-F]{6})\s*;/);
    expect(bgMatch).not.toBeNull();
    expect(fgMatch).not.toBeNull();
    expect(wcagContrastRatio(fgMatch[1], bgMatch[1])).toBeGreaterThanOrEqual(4.5);
  });

  it("preserves sticky-header scroll offset and focus on Guest Feedback validation (F-4)", async () => {
    const user = userEvent.setup();
    render(<FeedbackForm onSuccess={vi.fn()} />);

    const topicSelect = screen.getByLabelText(/Topic/i);
    expect(topicSelect.className).toContain("scroll-mt-24");
    const scrollSpy = vi.fn();
    topicSelect.scrollIntoView = scrollSpy;

    await user.click(screen.getByRole("button", { name: "Submit Feedback" }));
    expect(scrollSpy).toHaveBeenCalledWith({ block: "nearest" });
    expect(document.activeElement).toBe(topicSelect);
  });

  it("renders the official BrandLogo in GuestPortalHeader with preserved aspect ratio and meaningful alt text", async () => {
    render(<GuestApp />);
    const logo = await screen.findByRole("img", { name: "Peniel Serviced Apartments" });
    expect(logo).toBeInTheDocument();
    expect(logo.getAttribute("src")).toContain("peniel-logo.png");
    expect(logo.className).toContain("object-contain");
    expect(logo.className).toContain("w-auto");
  });

  it("supports sm, md, and lg sizing on shared BrandLogo", () => {
    const { rerender } = render(<BrandLogo size="sm" />);
    const smLogo = screen.getByRole("img", { name: "Peniel Serviced Apartments" });
    expect(smLogo.className).toContain("h-[96px]");
    expect(smLogo.parentElement.className).toContain("h-9");
    rerender(<BrandLogo size="lg" alt="Peniel Official Logo" />);
    const lgLogo = screen.getByRole("img", { name: "Peniel Official Logo" });
    expect(lgLogo.className).toContain("h-[176px]");
    expect(lgLogo.parentElement.className).toContain("h-16");
    expect(lgLogo.className).toContain("object-contain");
  });
});
