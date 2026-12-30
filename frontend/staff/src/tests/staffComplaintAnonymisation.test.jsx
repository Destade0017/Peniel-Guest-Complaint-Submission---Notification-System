import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StaffComplaintDetailPage } from "../pages/StaffComplaintDetailPage.jsx";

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

function expectNoAnonymisationControls() {
  expect(
    screen.queryByRole("region", { name: "Guest PII Anonymisation" })
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Anonymise Guest PII/i })).not.toBeInTheDocument();
  expect(screen.queryByText(/Eligible for Anonymisation/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/Retention Period Active/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/Permanently anonymise guest PII\?/i)).not.toBeInTheDocument();
}

describe("Phase S4G — Guest PII Anonymisation Removed from Staff Portal", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("never renders Guest PII Anonymisation controls for MANAGEMENT, FRONT_DESK, or DEPARTMENT across aged CLOSED, aged REJECTED, and active complaints", async () => {
    const scenarios = [
      { role: MGMT_USER, complaint: buildComplaint({ status: "CLOSED", closedAt: "2024-01-10T10:00:00.000Z" }) },
      { role: MGMT_USER, complaint: buildComplaint({ status: "REJECTED", closedAt: null, rejectedAt: "2024-01-10T10:00:00.000Z", rejectionReason: "Duplicate" }) },
      { role: MGMT_USER, complaint: buildComplaint({ status: "IN_PROGRESS", closedAt: null }) },
      { role: FRONT_DESK_USER, complaint: buildComplaint({ status: "CLOSED", closedAt: "2024-01-10T10:00:00.000Z" }) },
      { role: DEPT_USER, complaint: buildComplaint({ status: "CLOSED", closedAt: "2024-01-10T10:00:00.000Z" }) },
    ];

    for (const { role, complaint } of scenarios) {
      vi.restoreAllMocks();
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        mockJsonResponse({ data: complaint })
      );

      const { unmount } = render(
        <StaffComplaintDetailPage
          token="jwt-test"
          user={role}
          complaintId="cmp-1"
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      expect(await screen.findByText("PNL-20250101-ANO001")).toBeInTheDocument();
      expectNoAnonymisationControls();
      unmount();
    }
  });

  it("preserves Management authorised operational controls on active and submitted complaints", async () => {
    // Active complaint: Activity History, Reassign, Tracking Controls, floating Messages (no Formal Escalation)
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      if (String(input).includes("/messages")) {
        return Promise.resolve(
          mockJsonResponse({
            data: [],
            pageInfo: { hasMore: false, nextCursor: null, prevCursor: null, limit: 50 },
            permissions: { canPost: true, readOnlyReason: null },
          })
        );
      }
      return Promise.resolve(
        mockJsonResponse({
          data: buildComplaint({ status: "IN_PROGRESS", closedAt: null }),
        })
      );
    });

    const { unmount } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const user = userEvent.setup();
    expect(await screen.findByText("PNL-20250101-ANO001")).toBeInTheDocument();
    expectNoAnonymisationControls();
    expect(screen.getByText("Activity History")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reassign Complaint" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Formal Escalation" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Guest Tracking Token Controls" })).toBeInTheDocument();
    const messagesBtn = screen.getByRole("button", { name: /^Messages/i });
    expect(screen.queryByRole("dialog", { name: "Messages" })).not.toBeInTheDocument();
    await user.click(messagesBtn);
    const messagesDrawer = await screen.findByRole("dialog", { name: "Messages" });
    expect(within(messagesDrawer).getByRole("tab", { name: /Internal Conversation/i })).toBeInTheDocument();
    expect(within(messagesDrawer).getByRole("tab", { name: /Guest Email/i })).toBeInTheDocument();
    unmount();

    // Submitted complaint: Assign and Reject remain available
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: buildComplaint({ id: "cmp-2", status: "SUBMITTED", departmentKey: null, closedAt: null }),
      })
    );

    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-2"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByRole("button", { name: "Approve Complaint" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject Complaint" })).toBeInTheDocument();
    expectNoAnonymisationControls();
  });

  it("renders pre-existing anonymised historical records safely read-only with no anonymisation initiation controls", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: buildComplaint({
          id: "cmp-anon",
          status: "CLOSED",
          guestName: null,
          email: null,
          phone: null,
          roomNumber: null,
          block: null,
          anonymisedAt: "2026-02-01T10:00:00.000Z",
        }),
      })
    );

    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-anon"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("PNL-20250101-ANO001")).toBeInTheDocument();
    expect(screen.getByText("Anonymised Guest")).toBeInTheDocument();
    expect(screen.getByText("Guest identity anonymised")).toBeInTheDocument();
    expectNoAnonymisationControls();
  });
});
