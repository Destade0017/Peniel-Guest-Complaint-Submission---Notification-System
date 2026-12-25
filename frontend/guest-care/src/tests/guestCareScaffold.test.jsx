import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import GuestCareApp from "../GuestCareApp.jsx";
import {
  DEFAULT_LOCAL_GUEST_PORTAL_URL,
  DEFAULT_LOCAL_STAFF_PORTAL_URL,
  DEFAULT_PROD_GUEST_PORTAL_URL,
  DEFAULT_PROD_STAFF_PORTAL_URL,
  resolvePortalLinks,
} from "../config/portalLinks.js";

describe("Phase 2 — Peniel Guest Care scaffold", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the Guest Care application successfully with zero backend calls or forms", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<GuestCareApp />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Every stay deserves quiet attention." })
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Peniel Serviced Apartments/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("link", { name: /Submit a Complaint/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("link", { name: /Track/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("link", { name: /Share Feedback/i }).length).toBeGreaterThanOrEqual(1);

    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "Staff Login" })).toHaveAttribute(
      "rel",
      "nofollow"
    );

    expect(document.querySelector("form")).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("resolves Guest and Staff Portal destinations using safe local development defaults", () => {
    const links = resolvePortalLinks({ PROD: false });

    expect(links.guestOrigin).toBe(DEFAULT_LOCAL_GUEST_PORTAL_URL);
    expect(links.submitComplaintUrl).toBe("http://localhost:5173/");
    expect(links.trackComplaintUrl).toBe("http://localhost:5173/track");
    expect(links.shareFeedbackUrl).toBe("http://localhost:5173/feedback");
    expect(links.staffOrigin).toBe(DEFAULT_LOCAL_STAFF_PORTAL_URL);
    expect(links.staffLoginUrl).toBe("http://localhost:5175/login");
  });

  it("resolves Guest and Staff Portal destinations using production defaults when PROD is true", () => {
    const links = resolvePortalLinks({ PROD: true });

    expect(links.guestOrigin).toBe(DEFAULT_PROD_GUEST_PORTAL_URL);
    expect(links.submitComplaintUrl).toBe("https://guest.penielapartments.com/");
    expect(links.trackComplaintUrl).toBe("https://guest.penielapartments.com/track");
    expect(links.shareFeedbackUrl).toBe("https://guest.penielapartments.com/feedback");
    expect(links.staffOrigin).toBe(DEFAULT_PROD_STAFF_PORTAL_URL);
    expect(links.staffLoginUrl).toBe("https://staff.penielapartments.com/login");
  });

  it("respects VITE_GUEST_PORTAL_URL and VITE_STAFF_PORTAL_URL overrides and trims whitespace/slashes", () => {
    const links = resolvePortalLinks({
      PROD: true,
      VITE_GUEST_PORTAL_URL: "  https://preview-guest.example.com///  ",
      VITE_STAFF_PORTAL_URL: " https://preview-staff.example.com/ ",
    });

    expect(links.submitComplaintUrl).toBe("https://preview-guest.example.com/");
    expect(links.trackComplaintUrl).toBe("https://preview-guest.example.com/track");
    expect(links.shareFeedbackUrl).toBe("https://preview-guest.example.com/feedback");
    expect(links.staffLoginUrl).toBe("https://preview-staff.example.com/login");

    render(<GuestCareApp links={links} />);
    const submitLinks = screen.getAllByRole("link", { name: /Submit a Complaint/i });
    expect(submitLinks.length).toBeGreaterThanOrEqual(1);
    for (const el of submitLinks) {
      expect(el).toHaveAttribute("href", "https://preview-guest.example.com/");
    }

    const trackLinks = screen.getAllByRole("link", { name: /Track/i });
    expect(trackLinks.length).toBeGreaterThanOrEqual(1);
    for (const el of trackLinks) {
      expect(el).toHaveAttribute("href", "https://preview-guest.example.com/track");
    }

    const feedbackLinks = screen.getAllByRole("link", { name: /Share Feedback/i });
    expect(feedbackLinks.length).toBeGreaterThanOrEqual(1);
    for (const el of feedbackLinks) {
      expect(el).toHaveAttribute("href", "https://preview-guest.example.com/feedback");
    }

    expect(screen.getByRole("link", { name: "Staff Login" })).toHaveAttribute(
      "href",
      "https://preview-staff.example.com/login"
    );
  });

  it("runs independently without existing backend or portal configuration", () => {
    const links = resolvePortalLinks({});
    expect(links.submitComplaintUrl).toBe("http://localhost:5173/");
    expect(links.staffLoginUrl).toBe("http://localhost:5175/login");

    const emptyOverrideLinks = resolvePortalLinks({
      PROD: true,
      VITE_GUEST_PORTAL_URL: "   ",
      VITE_STAFF_PORTAL_URL: "",
    });
    expect(emptyOverrideLinks.submitComplaintUrl).toBe("https://guest.penielapartments.com/");
    expect(emptyOverrideLinks.staffLoginUrl).toBe("https://staff.penielapartments.com/login");
  });
});
