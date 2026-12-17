import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../GuestApp.jsx";
import { StatusBadge } from "@shared/components/StatusBadge.jsx";
import { ConfirmationCard } from "../components/ConfirmationCard.jsx";

const MOCK_CATEGORIES = [
  { key: "MAINTENANCE_FACILITIES", label: "Maintenance / Facilities" },
  { key: "HOUSEKEEPING_CLEANING", label: "Housekeeping / Cleaning" },
];

describe("Phase 9B-2 — Guest Shell, StatusBadge v2.2 & Complaint Submission Refresh", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/");
  });

  it("renders all six v2.2 complaint statuses plus legacy RESOLVED in StatusBadge", () => {
    const cases = [
      ["SUBMITTED", "Submitted"],
      ["ASSIGNED", "Assigned"],
      ["IN_PROGRESS", "In Progress"],
      ["RESOLUTION_SUBMITTED", "Resolution Submitted"],
      ["CLOSED", "Closed"],
      ["REJECTED", "Rejected"],
      ["RESOLVED", "Resolved"],
    ];

    const { rerender } = render(<StatusBadge status="SUBMITTED" />);
    for (const [status, expectedLabel] of cases) {
      rerender(<StatusBadge status={status} />);
      expect(screen.getByText(expectedLabel)).toBeInTheDocument();
    }
  });

  it("renders GuestPortalHeader with active route indicators, intentional coming-soon feedback link, and clean route switching", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ data: MOCK_CATEGORIES }),
    });

    const user = userEvent.setup();
    render(<App />);

    const nav = screen.getByRole("navigation", { name: "Guest portal navigation" });
    expect(nav).toBeInTheDocument();

    const submitNavBtn = screen.getAllByRole("button", { name: "Submit Complaint" })[0];
    const trackNavBtn = screen.getByRole("button", { name: "Track Complaint" });
    const feedbackNavBtn = screen.getByRole("button", { name: /Share Feedback/i });

    expect(submitNavBtn).toHaveAttribute("aria-current", "page");
    expect(trackNavBtn).not.toHaveAttribute("aria-current");
    expect(feedbackNavBtn).not.toBeDisabled();
    expect(feedbackNavBtn).not.toHaveAttribute("aria-current");

    await user.click(feedbackNavBtn);
    expect(window.location.pathname).toBe("/feedback");
    expect(feedbackNavBtn).toHaveAttribute("aria-current", "page");

    await user.click(trackNavBtn);
    expect(window.location.pathname).toBe("/track");
    expect(trackNavBtn).toHaveAttribute("aria-current", "page");
    expect(submitNavBtn).not.toHaveAttribute("aria-current");
  });

  it("supports category retry recovery, server-side 400 field errors, and duplicate submission prevention", async () => {
    let resolvePost;
    const postPromise = new Promise((resolve) => {
      resolvePost = resolve;
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      // 1st GET categories fails
      .mockRejectedValueOnce(new Error("Network error"))
      // Retry GET categories succeeds
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: MOCK_CATEGORIES }),
      })
      // 1st POST returns 400 field error
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({
          message: "Please correct the highlighted fields.",
          errors: { email: "Server rejected email format." },
        }),
      })
      // 2nd POST hangs to test duplicate-submit guard
      .mockReturnValueOnce(postPromise);

    const user = userEvent.setup();
    render(<App />);

    expect(
      await screen.findByText(/Unable to load complaint categories/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("option", { name: "Maintenance / Facilities" })).toBeInTheDocument();

    // Fill valid fields
    await user.type(screen.getByLabelText(/Full Name/i), "Ada Obi");
    await user.type(screen.getByLabelText(/Apartment \/ Room Number/i), "B-202");
    await user.selectOptions(screen.getByLabelText(/Block/i), "BETHANY");
    await user.type(screen.getByLabelText(/Phone Number/i), "+2348011122233");
    await user.type(screen.getByLabelText(/Email Address/i), "ada@example.com");
    await user.selectOptions(screen.getByLabelText(/Complaint Category/i), "MAINTENANCE_FACILITIES");
    await user.type(screen.getByLabelText(/Subject/i), "Leaking sink pipe");
    await user.type(
      screen.getByLabelText(/Complaint Description/i),
      "The bathroom sink pipe has been leaking steadily since morning."
    );

    const submitButtons = screen.getAllByRole("button", { name: "Submit Complaint" });
    const formSubmit = submitButtons[submitButtons.length - 1];
    await user.click(formSubmit);

    // Server field error displayed & inputs preserved
    expect(await screen.findByText("Server rejected email format.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Full Name/i)).toHaveValue("Ada Obi");

    // Fix email and double-click submit -> only one POST fired while pending
    await user.clear(screen.getByLabelText(/Email Address/i));
    await user.type(screen.getByLabelText(/Email Address/i), "ada.valid@example.com");
    await user.click(formSubmit);
    await user.click(screen.getByRole("button", { name: /Submitting complaint/i }));

    // 2 GETs + 2 POSTs total (second click during pending did NOT send a 3rd POST)
    expect(fetchSpy).toHaveBeenCalledTimes(4);

    resolvePost({
      ok: true,
      status: 201,
      json: async () => ({
        data: { reference: "PEN-20261216-9B2001", trackingToken: "tok-secret-9b2-1234567890" },
      }),
    });
    expect(await screen.findByTestId("complaint-reference")).toHaveTextContent("PEN-20261216-9B2001");
  });

  it("displays accurate Management-review copy and accessible clipboard feedback in ConfirmationCard", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);

    render(
      <ConfirmationCard
        reference="PEN-20261216-COPY01"
        canTrack
        onTrackNow={vi.fn()}
        onSubmitAnother={vi.fn()}
      />
    );

    expect(screen.getByText(/Management review and team assignment/i)).toBeInTheDocument();
    expect(screen.queryByText(/routed it to the responsible team/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Copy reference" }));
    expect(writeText).toHaveBeenCalledWith("PEN-20261216-COPY01");
    expect(await screen.findByText("Reference copied to clipboard.")).toBeInTheDocument();
  });

  it("hands off tracking token strictly in memory without exposing it in URL, history state, or storage, while preserving emailed ?token= links", async () => {
    const rawToken = "secret-in-memory-token-0123456789abcdef";
    const pushStateSpy = vi.spyOn(window.history, "pushState");

    vi.spyOn(globalThis, "fetch")
      // 1. GET categories
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: MOCK_CATEGORIES }),
      })
      // 2. POST complaint
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          data: {
            reference: "PEN-20261216-MEM001",
            trackingToken: rawToken,
            trackingUrl: `http://localhost:5173/track?token=${rawToken}`,
          },
        }),
      })
      // 3. GET tracking by token
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            reference: "PEN-20261216-MEM001",
            subject: "Window latch stuck",
            category: "MAINTENANCE_FACILITIES",
            categoryLabel: "Maintenance / Facilities",
            status: "SUBMITTED",
            createdAt: "2026-12-16T10:00:00.000Z",
            resolutionSummary: null,
            resolvedAt: null,
            closedAt: null,
            updates: [],
          },
        }),
      });

    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole("option", { name: "Maintenance / Facilities" });
    await user.type(screen.getByLabelText(/Full Name/i), "Tunde Balogun");
    await user.type(screen.getByLabelText(/Apartment \/ Room Number/i), "C-104");
    await user.selectOptions(screen.getByLabelText(/Block/i), "ELIM");
    await user.type(screen.getByLabelText(/Phone Number/i), "+2348022233344");
    await user.type(screen.getByLabelText(/Email Address/i), "tunde@example.com");
    await user.selectOptions(screen.getByLabelText(/Complaint Category/i), "MAINTENANCE_FACILITIES");
    await user.type(screen.getByLabelText(/Subject/i), "Window latch stuck");
    await user.type(
      screen.getByLabelText(/Complaint Description/i),
      "The balcony window latch does not lock properly."
    );

    const submitBtns = screen.getAllByRole("button", { name: "Submit Complaint" });
    await user.click(submitBtns[submitBtns.length - 1]);

    await screen.findByTestId("complaint-reference");
    await user.click(screen.getByRole("button", { name: "Track Complaint Status" }));

    // Tracking view loaded using the in-memory token
    expect(await screen.findByText("Window latch stuck")).toBeInTheDocument();

    // Verify ZERO leakage to URL, pushState args, history.state, localStorage, sessionStorage
    expect(window.location.pathname).toBe("/track");
    expect(window.location.search).toBe("");
    expect(JSON.stringify(window.history.state || {})).not.toContain(rawToken);
    for (const call of pushStateSpy.mock.calls) {
      expect(JSON.stringify(call)).not.toContain(rawToken);
    }
    expect(JSON.stringify(window.localStorage ?? {}) || "").not.toContain(rawToken);
    expect(JSON.stringify(window.sessionStorage ?? {}) || "").not.toContain(rawToken);

    // Now verify existing emailed ?token= flow still works and strips URL immediately
    cleanup();
    const emailedToken = "emailed-link-token-abcdef0123456789";
    window.history.replaceState({}, "", `/track?token=${emailedToken}`);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url).includes("/api/v1/tracking/token/")) {
        return {
          ok: true,
          json: async () => ({
            data: {
              reference: "PEN-20261216-EML001",
              subject: "Emailed link complaint",
              category: "MAINTENANCE_FACILITIES",
              categoryLabel: "Maintenance / Facilities",
              status: "ASSIGNED",
              createdAt: "2026-12-16T11:00:00.000Z",
              resolutionSummary: null,
              resolvedAt: null,
              closedAt: null,
              updates: [],
            },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({ data: MOCK_CATEGORIES }),
      };
    });

    render(<App />);
    expect(await screen.findByText("Emailed link complaint")).toBeInTheDocument();
    expect(screen.getAllByText("Assigned").length).toBeGreaterThanOrEqual(1);
    await waitFor(() => {
      expect(window.location.pathname).toBe("/track");
      expect(window.location.search).toBe("");
    });
  });

  it("LOW-2: clears submissionResult after tracking handoff, on header navigation away, and on browser Back/Forward", async () => {
    const rawToken = "low2-ephemeral-token-0123456789abcdef";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (String(url).includes("/api/v1/complaints/categories")) {
        return { ok: true, json: async () => ({ data: MOCK_CATEGORIES }) };
      }
      if (String(url).endsWith("/api/v1/complaints") && init?.method === "POST") {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            data: {
              reference: "PEN-20261217-LOW201",
              trackingToken: rawToken,
              trackingUrl: `http://localhost:5173/track?token=${rawToken}`,
            },
          }),
        };
      }
      if (String(url).includes(`/api/v1/tracking/token/${rawToken}`)) {
        return {
          ok: true,
          json: async () => ({
            data: {
              reference: "PEN-20261217-LOW201",
              subject: "AC thermostat check",
              category: "MAINTENANCE_FACILITIES",
              categoryLabel: "Maintenance / Facilities",
              status: "SUBMITTED",
              createdAt: "2026-12-17T10:00:00.000Z",
              resolutionSummary: null,
              resolvedAt: null,
              closedAt: null,
              updates: [],
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ data: [] }) };
    });

    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole("option", { name: "Maintenance / Facilities" });
    await user.type(screen.getByLabelText(/Full Name/i), "Tunde Ojo");
    await user.type(screen.getByLabelText(/Apartment \/ Room Number/i), "E-102");
    await user.selectOptions(screen.getByLabelText(/Block/i), "ELIM");
    await user.type(screen.getByLabelText(/Phone Number/i), "+2348011122233");
    await user.type(screen.getByLabelText(/Email Address/i), "tunde@example.com");
    await user.selectOptions(screen.getByLabelText(/Complaint Category/i), "MAINTENANCE_FACILITIES");
    await user.type(screen.getByLabelText(/Subject/i), "AC thermostat check");
    await user.type(
      screen.getByLabelText(/Complaint Description/i),
      "The living room AC thermostat is not responding to temperature changes."
    );

    const submitBtns = screen.getAllByRole("button", { name: /Submit Complaint/i });
    await user.click(submitBtns[submitBtns.length - 1]);

    // 1. Confirmation renders with Track button, then handoff loads /track
    expect(await screen.findByTestId("complaint-reference")).toHaveTextContent("PEN-20261217-LOW201");
    await user.click(screen.getByRole("button", { name: "Track Complaint Status" }));

    expect(await screen.findByText("AC thermostat check")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/track");
    expect(window.location.search).toBe("");

    // 2. Browser Back to "/" must NOT restore stale ConfirmationCard or its token
    window.history.replaceState({}, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Guest Complaint Submission" })
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Complaint Category/i)).toBeInTheDocument();
    expect(screen.queryByTestId("complaint-reference")).not.toBeInTheDocument();

    // 3. Submit again, then navigate away via Share Feedback -> returning to "/" via popstate shows fresh form
    await user.type(screen.getByLabelText(/Full Name/i), "Tunde Ojo");
    await user.type(screen.getByLabelText(/Apartment \/ Room Number/i), "E-102");
    await user.selectOptions(screen.getByLabelText(/Block/i), "ELIM");
    await user.type(screen.getByLabelText(/Phone Number/i), "+2348011122233");
    await user.type(screen.getByLabelText(/Email Address/i), "tunde@example.com");
    await user.selectOptions(screen.getByLabelText(/Complaint Category/i), "MAINTENANCE_FACILITIES");
    await user.type(screen.getByLabelText(/Subject/i), "AC thermostat check");
    await user.type(
      screen.getByLabelText(/Complaint Description/i),
      "The living room AC thermostat is not responding to temperature changes."
    );
    const submitBtns2 = screen.getAllByRole("button", { name: /Submit Complaint/i });
    await user.click(submitBtns2[submitBtns2.length - 1]);
    expect(await screen.findByTestId("complaint-reference")).toHaveTextContent("PEN-20261217-LOW201");

    await user.click(screen.getByRole("button", { name: "Share Feedback" }));
    expect(window.location.pathname).toBe("/feedback");

    window.history.replaceState({}, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Guest Complaint Submission" })
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Complaint Category/i)).toBeInTheDocument();
    expect(screen.queryByTestId("complaint-reference")).not.toBeInTheDocument();
  });
});
