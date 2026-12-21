import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StaffComplaintDetailPage } from "../pages/StaffComplaintDetailPage.jsx";
import {
  addCalendarMonthsUtc,
  evaluateAnonymisationEligibility,
} from "../components/complaints/ComplaintAnonymisationPanel.jsx";

const MGMT_USER = {
  id: "u-mgmt",
  email: "management@peniel.example",
  role: "MANAGEMENT",
  departmentKey: null,
  displayName: "Management Desk",
};

const FRONT_DESK_USER = {
  id: "u-fd",
  email: "frontdesk@peniel.example",
  role: "FRONT_DESK",
  departmentKey: null,
  displayName: "Front Desk",
};

const DEPT_USER = {
  id: "u-dept",
  email: "facility@peniel.example",
  role: "DEPARTMENT",
  departmentKey: "FACILITY",
  displayName: "Facility Department",
};

function buildComplaint(overrides = {}) {
  return {
    id: "cmp-1",
    reference: "PNL-20250101-ANO001",
    guestName: "Folake Adebayo",
    roomNumber: "B-302",
    block: "BETHANY",
    phone: "+2348055566677",
    email: "folake@example.com",
    category: "MAINTENANCE_FACILITIES",
    categoryLabel: "Maintenance & Facilities",
    departmentKey: "FACILITY",
    subject: "Balcony door lock jammed",
    description: "Sliding door latch stuck during stay.",
    status: "CLOSED",
    closedAt: "2025-01-10T10:00:00.000Z",
    rejectedAt: null,
    anonymisedAt: null,
    awaitingGuestCommunication: false,
    escalationRequestedAt: null,
    escalationReason: null,
    escalationAcknowledgedAt: null,
    version: 4,
    createdAt: "2025-01-01T08:00:00.000Z",
    updatedAt: "2025-01-10T10:00:00.000Z",
    updates: [],
    resolutions: [],
    statusHistory: [],
    assignments: [],
    communications: [],
    ...overrides,
  };
}

function mockJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe("Phase 9C-4C-3B — Management Guest PII Anonymisation", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("evaluates 12-month UTC calendar eligibility accurately including leap-day clamping and missing timestamps", () => {
    // Leap-day clamping: 2024-02-29 + 12 months = 2025-02-28 (matching PostgreSQL INTERVAL '12 months')
    const leapPlus12 = addCalendarMonthsUtc(new Date("2024-02-29T12:00:00.000Z"), 12);
    expect(leapPlus12.toISOString()).toBe("2025-02-28T12:00:00.000Z");

    // 1 second before 12 months -> WAITING_PERIOD
    const almostEligible = evaluateAnonymisationEligibility(
      buildComplaint({ status: "CLOSED", closedAt: "2025-06-15T10:00:00.000Z" }),
      new Date("2026-06-15T09:59:59.000Z")
    );
    expect(almostEligible.state).toBe("WAITING_PERIOD");

    // Exactly 12 months -> ELIGIBLE
    const exactEligible = evaluateAnonymisationEligibility(
      buildComplaint({ status: "REJECTED", closedAt: null, rejectedAt: "2025-06-15T10:00:00.000Z" }),
      new Date("2026-06-15T10:00:00.000Z")
    );
    expect(exactEligible.state).toBe("ELIGIBLE");

    // Non-terminal -> NOT_TERMINAL
    expect(
      evaluateAnonymisationEligibility(
        buildComplaint({ status: "IN_PROGRESS" }),
        new Date("2027-01-01T00:00:00.000Z")
      ).state
    ).toBe("NOT_TERMINAL");

    // Missing terminal timestamp -> UNKNOWN_TIMESTAMP
    expect(
      evaluateAnonymisationEligibility(
        buildComplaint({ status: "CLOSED", closedAt: null }),
        new Date("2027-01-01T00:00:00.000Z")
      ).state
    ).toBe("UNKNOWN_TIMESTAMP");

    // Already anonymised -> ALREADY_ANONYMISED
    expect(
      evaluateAnonymisationEligibility(
        buildComplaint({ anonymisedAt: "2026-02-01T00:00:00.000Z" }),
        new Date("2027-01-01T00:00:00.000Z")
      ).state
    ).toBe("ALREADY_ANONYMISED");
  });

  it("renders anonymisation panel exclusively for MANAGEMENT and never for FRONT_DESK or DEPARTMENT (even with injected fields)", async () => {
    const eligible = buildComplaint({
      status: "CLOSED",
      closedAt: "2024-01-01T00:00:00.000Z",
    });

    // FRONT_DESK cannot see panel
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: eligible }));
    const { unmount } = render(
      <StaffComplaintDetailPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    await screen.findByText("PNL-20250101-ANO001");
    expect(
      screen.queryByRole("region", { name: "Guest PII Anonymisation" })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Anonymise Guest PII/i })).not.toBeInTheDocument();
    unmount();

    // DEPARTMENT cannot see panel even with injected closedAt/anonymisedAt
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: eligible }));
    render(
      <StaffComplaintDetailPage
        token="dept-jwt"
        user={DEPT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    await screen.findByText("PNL-20250101-ANO001");
    expect(
      screen.queryByRole("region", { name: "Guest PII Anonymisation" })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Anonymise Guest PII/i })).not.toBeInTheDocument();
  });

  it("blocks submission for non-terminal, within-12-month, and already-anonymised complaints", async () => {
    // 1. Non-terminal (IN_PROGRESS)
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ data: buildComplaint({ status: "IN_PROGRESS", closedAt: null }) })
    );
    const { unmount } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    expect(await screen.findByText("Not eligible for anonymisation")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anonymise Guest PII" })).not.toBeInTheDocument();
    unmount();

    // 2. CLOSED within 12 months (closed 1 month ago relative to system clock)
    vi.restoreAllMocks();
    const recentClose = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ data: buildComplaint({ status: "CLOSED", closedAt: recentClose }) })
    );
    const { unmount: unmount2 } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    expect(await screen.findByText("Within 12-month retention period")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anonymise Guest PII" })).not.toBeInTheDocument();
    unmount2();

    // 3. Already anonymised
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: buildComplaint({
          anonymisedAt: "2026-02-01T00:00:00.000Z",
          guestName: null,
          email: null,
          phone: null,
          roomNumber: null,
          block: null,
        }),
      })
    );
    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    expect(await screen.findByText("Guest PII permanently anonymised")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anonymise Guest PII" })).not.toBeInTheDocument();
  });

  it("requires explicit irreversible confirmation + checkbox, posts to /anonymise with no body, refreshes state, removes guest PII, and updates tracking & communication panels", async () => {
    const user = userEvent.setup();
    const eligible = buildComplaint({
      status: "CLOSED",
      closedAt: "2024-01-01T10:00:00.000Z",
    });
    const anonymisedResponse = buildComplaint({
      status: "CLOSED",
      closedAt: "2024-01-01T10:00:00.000Z",
      anonymisedAt: "2026-12-16T22:00:00.000Z",
      guestName: null,
      email: null,
      phone: null,
      roomNumber: null,
      block: null,
      awaitingGuestCommunication: false,
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/messages")) {
        return Promise.resolve(
          mockJsonResponse({
            data: [],
            pageInfo: { hasMore: false, nextCursor: null, prevCursor: null, limit: 50 },
            permissions: { canPost: true, readOnlyReason: null },
          })
        );
      }
      if (url.endsWith("/anonymise") && init?.method === "POST") {
        return Promise.resolve(mockJsonResponse({ data: anonymisedResponse }));
      }
      return Promise.resolve(mockJsonResponse({ data: eligible }));
    });

    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("Folake Adebayo")).toBeInTheDocument();
    expect(screen.getByText("folake@example.com")).toBeInTheDocument();

    // Open irreversible confirmation modal
    await user.click(screen.getByRole("button", { name: "Anonymise Guest PII" }));
    const dialog = await screen.findByRole("dialog");

    // Verify all required consequence disclosures
    expect(dialog).toHaveTextContent(/permanent and cannot be undone/i);
    expect(dialog).toHaveTextContent(/Guest name, email, phone number, room number, and block/i);
    expect(dialog).toHaveTextContent(/tracking access will be permanently revoked/i);
    expect(dialog).toHaveTextContent(/pending guest notifications will be scrubbed/i);
    expect(dialog).toHaveTextContent(/Complaint narratives, internal notes, operational history, and audit records/i);
    expect(dialog).toHaveTextContent(/Free-text narratives or notes may still contain personal information/i);
    expect(dialog).toHaveTextContent(/emails already sent to the guest cannot be recalled/i);

    // Confirm button MUST be disabled until checkbox is checked
    const confirmBtn = within(dialog).getByRole("button", {
      name: "Permanently Anonymise Guest PII",
    });
    expect(confirmBtn).toBeDisabled();

    await user.click(within(dialog).getByRole("checkbox"));
    expect(confirmBtn).not.toBeDisabled();

    await user.click(confirmBtn);

    expect(
      await screen.findByText("Guest PII has been permanently anonymised.")
    ).toBeInTheDocument();

    // Verify exact endpoint, POST method, and no body
    const [postUrl, postInit] = fetchSpy.mock.calls[1];
    expect(String(postUrl)).toContain("/api/v1/staff/complaints/cmp-1/anonymise");
    expect(postInit.method).toBe("POST");
    expect(postInit.body).toBeUndefined();

    // Refreshed state: guest PII removed, anonymisation disabled, tracking & guest comm reflect anonymised state
    expect(screen.queryByText("Folake Adebayo")).not.toBeInTheDocument();
    expect(screen.queryByText("folake@example.com")).not.toBeInTheDocument();
    expect(screen.queryByText("+2348055566677")).not.toBeInTheDocument();
    expect(screen.getByText("Anonymised Guest")).toBeInTheDocument();
    expect(screen.getByText("Guest PII permanently anonymised")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anonymise Guest PII" })).not.toBeInTheDocument();
    expect(screen.getByText("Tracking controls unavailable")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Messages/i }));
    await user.click(screen.getByRole("tab", { name: /Guest Email/i }));
    expect(screen.getByText("Guest communication unavailable")).toBeInTheDocument();
  });

  it("prevents duplicate submissions, handles 409/403/404 without falsely indicating success, and invokes logout on 401", async () => {
    const user = userEvent.setup();
    const eligible = buildComplaint({
      status: "CLOSED",
      closedAt: "2024-01-01T10:00:00.000Z",
    });
    const onLogout = vi.fn();

    let resolvePending;
    let calls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/anonymise") && init?.method === "POST") {
        calls += 1;
        if (calls === 1) {
          return new Promise((resolve) => {
            resolvePending = resolve;
          });
        }
        if (calls === 2) {
          return Promise.resolve(mockJsonResponse({ message: "Forbidden." }, 403));
        }
        if (calls === 3) {
          return Promise.resolve(mockJsonResponse({ message: "Complaint not found." }, 404));
        }
        return Promise.resolve(mockJsonResponse({ message: "Session expired." }, 401));
      }
      return Promise.resolve(mockJsonResponse({ data: eligible }));
    });

    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={onLogout}
      />
    );

    // 1. Duplicate clicks prevented while pending -> resolves 409 (not treated as success)
    await user.click(await screen.findByRole("button", { name: "Anonymise Guest PII" }));
    const d1 = await screen.findByRole("dialog");
    await user.click(within(d1).getByRole("checkbox"));
    const c1 = within(d1).getByRole("button", { name: "Permanently Anonymise Guest PII" });
    await user.click(c1);
    await user.click(c1);
    expect(calls).toBe(1);

    resolvePending(mockJsonResponse({ message: "Not yet eligible for anonymisation." }, 409));
    expect(await screen.findByText("Not yet eligible for anonymisation.")).toBeInTheDocument();
    expect(
      screen.queryByText("Guest PII has been permanently anonymised.")
    ).not.toBeInTheDocument();
    expect(screen.getByText("Folake Adebayo")).toBeInTheDocument();

    // 2. 403 inline without logout
    await user.click(screen.getByRole("button", { name: "Anonymise Guest PII" }));
    const d2 = await screen.findByRole("dialog");
    await user.click(within(d2).getByRole("checkbox"));
    await user.click(within(d2).getByRole("button", { name: "Permanently Anonymise Guest PII" }));
    expect(await screen.findByText("Forbidden.")).toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();

    // 3. 404 inline without logout
    await user.click(screen.getByRole("button", { name: "Anonymise Guest PII" }));
    const d3 = await screen.findByRole("dialog");
    await user.click(within(d3).getByRole("checkbox"));
    await user.click(within(d3).getByRole("button", { name: "Permanently Anonymise Guest PII" }));
    expect(await screen.findByText("Complaint not found.")).toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();

    // 4. 401 invokes centralized logout
    await user.click(screen.getByRole("button", { name: "Anonymise Guest PII" }));
    const d4 = await screen.findByRole("dialog");
    await user.click(within(d4).getByRole("checkbox"));
    await user.click(within(d4).getByRole("button", { name: "Permanently Anonymise Guest PII" }));
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
  });

  it("prevents stale anonymisation response from complaint A from overwriting complaint B after switching complaints", async () => {
    const user = userEvent.setup();
    const complaintA = buildComplaint({
      id: "cmp-A",
      subject: "Complaint A",
      closedAt: "2024-01-01T00:00:00.000Z",
    });
    const complaintAAnonymised = buildComplaint({
      id: "cmp-A",
      subject: "Complaint A",
      closedAt: "2024-01-01T00:00:00.000Z",
      anonymisedAt: "2026-12-16T22:00:00.000Z",
      guestName: null,
      email: null,
    });
    const complaintB = buildComplaint({
      id: "cmp-B",
      subject: "Complaint B",
      guestName: "Musa Ibrahim",
      closedAt: "2024-01-01T00:00:00.000Z",
    });

    let resolveAnonymiseA;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/cmp-A/anonymise") && init?.method === "POST") {
        return new Promise((resolve) => {
          resolveAnonymiseA = resolve;
        });
      }
      if (url.endsWith("/cmp-A")) return Promise.resolve(mockJsonResponse({ data: complaintA }));
      if (url.endsWith("/cmp-B")) return Promise.resolve(mockJsonResponse({ data: complaintB }));
      return Promise.resolve(mockJsonResponse({ data: {} }));
    });

    const { rerender } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-A"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("Complaint A");
    await user.click(screen.getByRole("button", { name: "Anonymise Guest PII" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("checkbox"));
    await user.click(within(dialog).getByRole("button", { name: "Permanently Anonymise Guest PII" }));

    await waitFor(() => expect(typeof resolveAnonymiseA).toBe("function"));

    // Switch to complaint B while A's anonymisation is in flight
    rerender(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-B"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("Complaint B")).toBeInTheDocument();
    expect(screen.getByText("Musa Ibrahim")).toBeInTheDocument();

    // Resolve stale A response -> must NOT overwrite B
    resolveAnonymiseA(mockJsonResponse({ data: complaintAAnonymised }));
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("Complaint B")).toBeInTheDocument();
    expect(screen.getByText("Musa Ibrahim")).toBeInTheDocument();
    expect(
      screen.queryByText("Guest PII has been permanently anonymised.")
    ).not.toBeInTheDocument();
  });
});
