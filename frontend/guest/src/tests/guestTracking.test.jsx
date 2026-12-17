import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GuestTrackingPage } from "../pages/GuestTrackingPage.jsx";

function makeGuestComplaint(overrides = {}) {
  return {
    reference: "PEN-20261216-TRK001",
    subject: "Hot water pressure low",
    category: "PLUMBING_WATER",
    categoryLabel: "Plumbing / Water Supply",
    status: "SUBMITTED",
    createdAt: "2026-12-16T09:00:00.000Z",
    resolutionSummary: null,
    resolvedAt: null,
    closedAt: null,
    updates: [],
    ...overrides,
  };
}

describe("Phase 9B-3 — Premium Secure Guest Complaint Tracking", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/track");
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/track");
  });

  it("1, 2 & 7. strips incoming ?token= URL immediately, shows loading skeleton, and loads via in-memory token without leaking token", async () => {
    const rawToken = "secure-track-token-9b3-0123456789abcdef";
    window.history.replaceState({}, "", `/track?token=${rawToken}`);

    let resolveFetch;
    const pendingFetch = new Promise((resolve) => {
      resolveFetch = resolve;
    });
    vi.spyOn(globalThis, "fetch").mockReturnValueOnce(pendingFetch);

    render(<GuestTrackingPage initialToken={rawToken} />);

    // URL stripped immediately before fetch even resolves
    expect(window.location.pathname).toBe("/track");
    expect(window.location.search).toBe("");
    // Loading skeleton shown while fetching
    expect(screen.getByLabelText("Loading complaint status")).toHaveAttribute("aria-busy", "true");

    resolveFetch({
      ok: true,
      json: async () => ({ data: makeGuestComplaint({ status: "ASSIGNED" }) }),
    });

    expect(await screen.findByText("Hot water pressure low")).toBeInTheDocument();
    expect(screen.getByTestId("tracked-reference")).toHaveTextContent("PEN-20261216-TRK001");
    expect(screen.queryByLabelText("Loading complaint status")).not.toBeInTheDocument();
    expect(JSON.stringify(window.history.state || {})).not.toContain(rawToken);
  });

  it("3, 14 & 15. supports manual lookup, prevents duplicate submissions while pending, and allows performing another lookup", async () => {
    let resolveLookup;
    const pendingLookup = new Promise((resolve) => {
      resolveLookup = resolve;
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockReturnValueOnce(pendingLookup);
    const user = userEvent.setup();
    render(<GuestTrackingPage />);

    await user.type(screen.getByLabelText(/Reference Number/i), "pen-20261216-trk001");
    await user.type(screen.getByLabelText(/Email Address/i), "guest@example.com");

    const checkBtn = screen.getByRole("button", { name: "Check Status" });
    await user.click(checkBtn);
    // Second click while loading must not issue a duplicate POST
    await user.click(screen.getByRole("button", { name: /Checking/i }));
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    resolveLookup({
      ok: true,
      json: async () => ({ data: makeGuestComplaint({ status: "IN_PROGRESS" }) }),
    });

    expect(await screen.findByText("Hot water pressure low")).toBeInTheDocument();

    // Perform another lookup clears result and focuses reference input
    await user.click(screen.getByRole("button", { name: "Check another complaint" }));
    expect(screen.queryByText("Hot water pressure low")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByLabelText(/Reference Number/i));
    expect(screen.getByLabelText(/Reference Number/i)).toHaveValue("");
  });

  it("4, 5 & 6. displays generic 404 (without leaking token or cause), 429 rate-limit warning, and network error with working Retry", async () => {
    const rawToken = "revoked-secret-token-abcdef0123456789";

    // 4. Token 404 returns generic message and never exposes rawToken
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({ message: "Tracking link is invalid or has expired." }),
    });
    const { unmount } = render(<GuestTrackingPage initialToken={rawToken} />);
    const tokenErr = await screen.findByRole("alert");
    expect(tokenErr).toHaveTextContent(/invalid or has expired/i);
    expect(tokenErr.textContent).not.toContain(rawToken);
    expect(tokenErr.textContent).not.toMatch(/anonymis|revoked/i);
    unmount();

    // 5 & 6. Manual 429 rate limit, then network error + Retry -> success
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        json: async () => ({ message: "Too many submissions." }),
      })
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: makeGuestComplaint({ status: "ASSIGNED" }) }),
      });

    render(<GuestTrackingPage />);
    await user.type(screen.getByLabelText(/Reference Number/i), "PEN-20261216-TRK001");
    await user.type(screen.getByLabelText(/Email Address/i), "guest@example.com");
    await user.click(screen.getByRole("button", { name: "Check Status" }));

    expect(await screen.findByRole("status")).toHaveTextContent(/Too many tracking requests/i);

    // Retry hits network failure -> shows error alert with Retry button
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not reach the server/i);

    // Second Retry succeeds
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Hot water pressure low")).toBeInTheDocument();
  });

  it("8, 9, 10, 11 & 16. renders all v2.2 statuses accurately including Awaiting Review, Not Progressed (without rejectionReason), Completed CLOSED, and legacy RESOLVED", async () => {
    const statuses = [
      { status: "SUBMITTED", expectedText: "Submitted" },
      { status: "ASSIGNED", expectedText: "Assigned" },
      { status: "IN_PROGRESS", expectedText: "In Progress" },
      { status: "RESOLUTION_SUBMITTED", expectedText: "Awaiting Review" },
      { status: "CLOSED", expectedText: "Closed" },
      { status: "REJECTED", expectedText: "Not Progressed" },
      { status: "RESOLVED", expectedText: "Resolved" },
    ];

    for (const item of statuses) {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: makeGuestComplaint({
            status: item.status,
            rejectionReason: "INTERNAL_SECRET_DUPLICATE_REASON",
            resolutionSummary:
              item.status === "CLOSED" ? "Replaced pressure valve and tested hot water." : null,
            closedAt: item.status === "CLOSED" ? "2026-12-16T15:00:00.000Z" : null,
            resolvedAt: item.status === "RESOLVED" ? "2026-12-16T14:00:00.000Z" : null,
          }),
        }),
      });

      const { unmount } = render(<GuestTrackingPage initialToken={`tok-${item.status}-0123456789`} />);
      expect(await screen.findByText("Hot water pressure low")).toBeInTheDocument();
      expect(screen.getAllByText(item.expectedText).length).toBeGreaterThanOrEqual(1);

      if (item.status === "RESOLUTION_SUBMITTED") {
        expect(screen.getByText(/Management review in progress/i)).toBeInTheDocument();
        expect(screen.queryByText("Completed")).not.toBeInTheDocument();
      }
      if (item.status === "REJECTED") {
        expect(screen.queryByText("INTERNAL_SECRET_DUPLICATE_REASON")).not.toBeInTheDocument();
        expect(screen.getByText(/closed without further progression/i)).toBeInTheDocument();
      }
      if (item.status === "CLOSED") {
        expect(screen.getByText("Completed")).toBeInTheDocument();
        expect(
          screen.getByText("Replaced pressure valve and tested hot water.")
        ).toBeInTheDocument();
      }

      unmount();
    }
  });

  it("12 & 13. renders guest-visible updates chronologically and never exposes internal operational fields", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: makeGuestComplaint({
          status: "IN_PROGRESS",
          // Simulate unexpected internal fields to verify strict guest-safe rendering
          departmentKey: "FACILITY_INTERNAL_SECRET",
          rejectionReason: "INTERNAL_REJECTION_SECRET",
          escalationReason: "INTERNAL_ESCALATION_SECRET",
          assignedByLabel: "INTERNAL_MANAGER_SECRET",
          updates: [
            {
              id: "u1",
              authorLabel: "Front Desk",
              message: "We have logged your request and scheduled an inspection.",
              createdAt: "2026-12-16T09:30:00.000Z",
            },
            {
              id: "u2",
              authorLabel: "Front Desk",
              message: "Our technician is currently on site checking the heater.",
              createdAt: "2026-12-16T10:15:00.000Z",
            },
          ],
        }),
      }),
    });

    render(<GuestTrackingPage initialToken="tok-updates-0123456789abcdef" />);

    expect(await screen.findByText("Hot water pressure low")).toBeInTheDocument();
    const listItems = screen.getAllByRole("listitem").filter((el) =>
      el.textContent.includes("Front Desk")
    );
    expect(listItems).toHaveLength(2);
    expect(listItems[0]).toHaveTextContent("scheduled an inspection");
    expect(listItems[1]).toHaveTextContent("currently on site");

    // Verify zero internal fields rendered anywhere in the DOM
    const bodyText = document.body.textContent;
    expect(bodyText).not.toContain("FACILITY_INTERNAL_SECRET");
    expect(bodyText).not.toContain("INTERNAL_REJECTION_SECRET");
    expect(bodyText).not.toContain("INTERNAL_ESCALATION_SECRET");
    expect(bodyText).not.toContain("INTERNAL_MANAGER_SECRET");
    await waitFor(() => {
      expect(window.location.search).toBe("");
    });
  });
});
