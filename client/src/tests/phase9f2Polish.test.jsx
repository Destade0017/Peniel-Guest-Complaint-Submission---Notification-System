import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import App from "../App.jsx";
import { FeedbackForm } from "../components/FeedbackForm.jsx";
import { StaffPortalHeader } from "../components/StaffPortalHeader.jsx";
import { StaffFeedbackListPage } from "../pages/StaffFeedbackListPage.jsx";
import { StaffFeedbackDetailPage } from "../pages/StaffFeedbackDetailPage.jsx";
import { StaffNotificationsPage } from "../pages/StaffNotificationsPage.jsx";

describe("Phase 9F-2 — F-3 Staff Feedback Pages Consistency", () => {
  let originalFetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("StaffFeedbackListPage uses FB-... placeholder and renders no duplicate Sign Out button", async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          items: [
            {
              id: "fb-1",
              reference: "FB-20261216-AAA111",
              kind: "COMPLIMENT",
              topic: "Staff",
              message: "Warm hospitality at check-in.",
              rating: 5,
              status: "NEW",
              guestName: "Ada",
              email: "ada@example.invalid",
              phone: "+2348000000001",
              roomNumber: "204",
              block: "ELIM",
              createdAt: "2026-12-16T10:00:00.000Z",
            },
          ],
          pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        },
      }),
    }));

    render(
      <StaffFeedbackListPage
        token="jwt-mgmt"
        user={{ role: "MANAGEMENT", email: "mgmt@peniel.example" }}
        onSelectFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("FB-20261216-AAA111")).toBeInTheDocument();
    const searchInput = screen.getByLabelText("Search by reference");
    expect(searchInput).toHaveAttribute(
      "placeholder",
      "Search by feedback reference (e.g. FB-...)"
    );
    expect(screen.queryByRole("button", { name: "Sign Out" })).not.toBeInTheDocument();
  });

  it("StaffFeedbackDetailPage renders no duplicate Sign Out button while preserving workflow actions", async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          id: "fb-1",
          reference: "FB-20261216-AAA111",
          kind: "SUGGESTION",
          topic: "Facilities",
          message: "Add lounge umbrellas by the terrace.",
          rating: 4,
          status: "NEW",
          createdAt: "2026-12-16T10:00:00.000Z",
          activities: [],
        },
      }),
    }));

    render(
      <StaffFeedbackDetailPage
        token="jwt-mgmt"
        user={{ role: "MANAGEMENT", email: "mgmt@peniel.example" }}
        feedbackId="fb-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("FB-20261216-AAA111")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign Out" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Back to Feedback/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark as Reviewed" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Archive Feedback" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Internal Note" })).toBeInTheDocument();
  });
});

describe("Phase 9F-2 — F-4 Guest Feedback Validation Scroll Offset", () => {
  it("applies scroll-mt-24 / scroll-padding-top and scrolls + focuses the first invalid field", async () => {
    const user = userEvent.setup();
    render(<FeedbackForm onSuccess={vi.fn()} />);

    const topicSelect = screen.getByLabelText(/Topic/i);
    const messageTextarea = screen.getByLabelText(/Feedback Message/i);
    expect(topicSelect.className).toContain("scroll-mt-24");
    expect(messageTextarea.className).toContain("scroll-mt-24");

    const scrollSpy = vi.fn();
    topicSelect.scrollIntoView = scrollSpy;

    await user.click(screen.getByRole("button", { name: "Submit Feedback" }));

    expect(scrollSpy).toHaveBeenCalledWith({ block: "nearest" });
    expect(document.activeElement).toBe(topicSelect);

    const cssText = readFileSync(
      resolve(process.cwd(), "../frontend/shared/src/styles/tokens.css"),
      "utf8"
    );
    expect(cssText).toMatch(/scroll-padding-top:\s*6rem/);
  });
});

describe("Phase 9F-2 — F-5 Notification Statistics Semantic Landmark", () => {
  let originalFetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("renders notification delivery statistics inside a semantic <section> landmark", async () => {
    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).includes("/stats")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              total: 5,
              sent: 2,
              pending: 1,
              pendingScheduledRetry: 0,
              processing: 0,
              failed: 2,
              failedRetryable: 2,
              failedInvalidContext: 0,
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } },
        }),
      };
    });

    render(
      <StaffNotificationsPage
        token="jwt-mgmt"
        user={{ role: "MANAGEMENT", email: "mgmt@peniel.example" }}
        onLogout={vi.fn()}
      />
    );

    const statsRegion = await screen.findByRole("region", {
      name: "Notification delivery statistics",
    });
    expect(statsRegion.tagName).toBe("SECTION");
  });
});

describe("Phase 9F-2 — F-6 Compact Collapsible Mobile Staff Navigation", () => {
  it("opens, enforces role-based links, closes on navigation and sign-out, and restores focus on Escape", async () => {
    const user = userEvent.setup();
    const onNavigateFeedback = vi.fn();
    const onLogout = vi.fn();

    render(
      <StaffPortalHeader
        user={{ displayName: "QA Management", email: "mgmt@peniel.example", role: "MANAGEMENT" }}
        activeSection="complaints"
        onNavigateComplaints={vi.fn()}
        onNavigateFeedback={onNavigateFeedback}
        onNavigateAccounts={vi.fn()}
        onNavigateNotifications={vi.fn()}
        onNavigateChangePassword={vi.fn()}
        onNavigateGuestPortal={vi.fn()}
        onLogout={onLogout}
      />
    );

    const toggle = screen.getByRole("button", { name: "Open navigation menu" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-controls", "staff-mobile-menu");
    expect(document.getElementById("staff-mobile-menu")).toBeNull();

    // Open mobile menu
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const mobilePanel = document.getElementById("staff-mobile-menu");
    expect(mobilePanel).not.toBeNull();

    const mobileNav = within(mobilePanel).getByRole("navigation", {
      name: "Mobile staff navigation",
    });
    expect(within(mobileNav).getByRole("button", { name: "Complaints" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(within(mobileNav).getByRole("button", { name: "Accounts" })).toBeInTheDocument();
    expect(within(mobileNav).getByRole("button", { name: "Notifications" })).toBeInTheDocument();

    // Escape closes and restores focus to toggle
    await user.keyboard("{Escape}");
    expect(document.getElementById("staff-mobile-menu")).toBeNull();
    expect(document.activeElement).toBe(toggle);

    // Re-open and navigate -> closes automatically
    await user.click(toggle);
    const panel2 = document.getElementById("staff-mobile-menu");
    await user.click(within(panel2).getByRole("button", { name: "Feedback" }));
    expect(onNavigateFeedback).toHaveBeenCalledTimes(1);
    expect(document.getElementById("staff-mobile-menu")).toBeNull();

    // Re-open and Sign Out -> closes automatically
    await user.click(toggle);
    const panel3 = document.getElementById("staff-mobile-menu");
    await user.click(within(panel3).getByRole("button", { name: "Sign Out" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(document.getElementById("staff-mobile-menu")).toBeNull();
  });

  it("hides Management-only links in mobile menu for Front Desk and Department roles", async () => {
    const user = userEvent.setup();
    render(
      <StaffPortalHeader
        user={{ displayName: "QA Front Desk", email: "fd@peniel.example", role: "FRONT_DESK" }}
        activeSection="complaints"
        onNavigateComplaints={vi.fn()}
        onNavigateFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));
    const mobileNav = screen.getByRole("navigation", { name: "Mobile staff navigation" });
    expect(within(mobileNav).getByRole("button", { name: "Complaints" })).toBeInTheDocument();
    expect(within(mobileNav).getByRole("button", { name: "Feedback" })).toBeInTheDocument();
    expect(within(mobileNav).queryByRole("button", { name: "Accounts" })).not.toBeInTheDocument();
    expect(
      within(mobileNav).queryByRole("button", { name: "Notifications" })
    ).not.toBeInTheDocument();
  });
});

describe("Phase 9F-2 — F-7 Single Guest Banner Landmark", () => {
  let originalFetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: [{ key: "HOUSEKEEPING", label: "Housekeeping" }] }),
    }));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    window.history.replaceState({}, "", "/");
    vi.restoreAllMocks();
  });

  it.each([
    ["/", "Guest Complaint Submission"],
    ["/track", "Complaint Status & Tracking"],
    ["/feedback", "Guest Feedback"],
  ])("exposes exactly one top-level banner landmark on %s", async (path, expectedHeading) => {
    window.history.replaceState({}, "", path);
    render(<App />);

    expect(
      await screen.findByRole("heading", { level: 1, name: expectedHeading })
    ).toBeInTheDocument();
    expect(screen.getAllByRole("banner")).toHaveLength(1);
  });
});
