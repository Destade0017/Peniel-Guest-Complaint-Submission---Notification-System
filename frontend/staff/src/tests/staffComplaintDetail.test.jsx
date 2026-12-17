import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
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
    reference: "PNL-20261216-XYZ001",
    guestName: "Ngozi Obi",
    roomNumber: "E-201",
    block: "ELIM",
    phone: "+2348012345678",
    email: "ngozi@example.com",
    category: "MAINTENANCE_FACILITIES",
    categoryLabel: "Maintenance & Facilities",
    suggestedDepartmentKey: "FACILITY",
    departmentKey: null,
    subject: "Bathroom shower heater not warming",
    description: "Hot water has not worked since yesterday evening.",
    status: "SUBMITTED",
    resolutionSummary: null,
    rejectionReason: null,
    awaitingGuestCommunication: false,
    escalationRequestedAt: null,
    escalationAcknowledgedAt: null,
    anonymisedAt: null,
    version: 1,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
    updates: [],
    resolutions: [],
    statusHistory: [
      {
        id: "sh-1",
        fromStatus: null,
        toStatus: "SUBMITTED",
        changedByRole: "GUEST",
        changedByLabel: "Guest",
        note: "Complaint submitted.",
        createdAt: "2026-12-16T08:00:00.000Z",
      },
    ],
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

describe("Phase 9C-4B — Core Staff Complaint Detail Experience", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders full detail for Management including contacts, timelines, and indicators", async () => {
    const complaint = buildComplaint({
      status: "REJECTED",
      rejectionReason: "Duplicate submission of existing ticket.",
      awaitingGuestCommunication: true,
      escalationRequestedAt: "2026-12-16T09:00:00.000Z",
      assignments: [
        {
          id: "a-1",
          fromDepartmentKey: null,
          toDepartmentKey: "FACILITY",
          assignedByLabel: "Management Desk",
          reason: "Initial routing",
          assignedAt: "2026-12-16T08:15:00.000Z",
          endedAt: "2026-12-16T08:45:00.000Z",
        },
      ],
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: complaint }));

    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("PNL-20261216-XYZ001")).toBeInTheDocument();
    expect(screen.getByText("ngozi@example.com")).toBeInTheDocument();
    expect(screen.getByText("+2348012345678")).toBeInTheDocument();
    expect(screen.getByText("Duplicate submission of existing ticket.")).toBeInTheDocument();
    expect(screen.getByText("Escalated")).toBeInTheDocument();
    expect(screen.getByText("Awaiting Guest Update")).toBeInTheDocument();
    expect(screen.getByText("Status History")).toBeInTheDocument();
    expect(screen.getByText("Assignment History")).toBeInTheDocument();
  });

  it("renders Front Desk view with guest contacts and guest-visible update option, without Management or Department workflow actions", async () => {
    const user = userEvent.setup();
    const complaint = buildComplaint({ status: "SUBMITTED" });
    const updatedComplaint = buildComplaint({
      status: "SUBMITTED",
      updates: [
        {
          id: "upd-1",
          authorRole: "FRONT_DESK",
          authorLabel: "Front Desk",
          visibility: "GUEST_VISIBLE",
          kind: "PROGRESS",
          message: "Front Desk spoke with guest and confirmed inspection time.",
          createdAt: "2026-12-16T09:10:00.000Z",
        },
      ],
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: complaint }))
      .mockResolvedValueOnce(mockJsonResponse({ data: updatedComplaint.updates[0] }, 201))
      .mockResolvedValueOnce(mockJsonResponse({ data: updatedComplaint }));

    render(
      <StaffComplaintDetailPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("PNL-20261216-XYZ001");
    expect(screen.getByText("ngozi@example.com")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Assign Complaint" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject Complaint" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start Work" })).not.toBeInTheDocument();

    // Post GUEST_VISIBLE update
    await user.selectOptions(screen.getByLabelText("Update Type"), "PROGRESS");
    await user.selectOptions(screen.getByLabelText("Visibility"), "GUEST_VISIBLE");
    await user.type(
      screen.getByLabelText(/Update Message/i),
      "Front Desk spoke with guest and confirmed inspection time."
    );
    await user.click(screen.getByRole("button", { name: "Post Guest-Visible Update" }));

    expect(
      await screen.findByText("Front Desk spoke with guest and confirmed inspection time.")
    ).toBeInTheDocument();
    expect(JSON.parse(fetchSpy.mock.calls[1][1].body)).toEqual({
      message: "Front Desk spoke with guest and confirmed inspection time.",
      kind: "PROGRESS",
      visibility: "GUEST_VISIBLE",
    });
  });

  it("enforces strict Department privacy restrictions, locks updates to INTERNAL, and blocks notes on terminal complaints", async () => {
    const user = userEvent.setup();
    const activeComplaint = buildComplaint({
      status: "ASSIGNED",
      departmentKey: "FACILITY",
      rejectionReason: "Should never appear",
      escalationRequestedAt: "2026-12-16T09:00:00.000Z",
      awaitingGuestCommunication: true,
    });
    const afterNote = buildComplaint({
      ...activeComplaint,
      updates: [
        {
          id: "u-1",
          authorRole: "DEPARTMENT",
          authorLabel: "Facility Department",
          visibility: "INTERNAL",
          kind: "NOTE",
          message: "Technician scheduled for 2pm inspection.",
          createdAt: "2026-12-16T10:00:00.000Z",
        },
      ],
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: activeComplaint }))
      .mockResolvedValueOnce(mockJsonResponse({ data: afterNote.updates[0] }, 201))
      .mockResolvedValueOnce(mockJsonResponse({ data: afterNote }));

    const { unmount } = render(
      <StaffComplaintDetailPage
        token="dept-jwt"
        user={DEPT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("PNL-20261216-XYZ001");
    expect(screen.queryByText("ngozi@example.com")).not.toBeInTheDocument();
    expect(screen.queryByText("+2348012345678")).not.toBeInTheDocument();
    expect(screen.queryByText("Should never appear")).not.toBeInTheDocument();
    expect(screen.queryByText("Escalated")).not.toBeInTheDocument();
    expect(screen.queryByText("Awaiting Guest Update")).not.toBeInTheDocument();
    expect(screen.queryByText("Status History")).not.toBeInTheDocument();
    expect(screen.queryByText("Assignment History")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Visibility")).not.toBeInTheDocument();

    // Add internal note -> always sends visibility: "INTERNAL"
    await user.type(
      screen.getByLabelText(/Internal Note/i),
      "Technician scheduled for 2pm inspection."
    );
    await user.click(screen.getByRole("button", { name: "Add Internal Note" }));
    expect(await screen.findByText("Technician scheduled for 2pm inspection.")).toBeInTheDocument();
    expect(JSON.parse(fetchSpy.mock.calls[1][1].body).visibility).toBe("INTERNAL");

    unmount();

    // Terminal state: Department cannot add notes
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ data: buildComplaint({ status: "CLOSED", departmentKey: "FACILITY" }) })
    );

    render(
      <StaffComplaintDetailPage
        token="dept-jwt"
        user={DEPT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("PNL-20261216-XYZ001");
    expect(screen.queryByRole("button", { name: "Add Internal Note" })).not.toBeInTheDocument();
    expect(
      screen.getByText(/Departments cannot add notes to closed or rejected complaints/i)
    ).toBeInTheDocument();
  });

  it("supports Management assign, reassign, and reject (with confirmation) workflows", async () => {
    const user = userEvent.setup();
    const submitted = buildComplaint({ status: "SUBMITTED" });
    const assigned = buildComplaint({ status: "ASSIGNED", departmentKey: "FACILITY" });
    const reassigned = buildComplaint({ status: "ASSIGNED", departmentKey: "OPERATIONS" });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: submitted }))
      .mockResolvedValueOnce(mockJsonResponse({ data: assigned }))
      .mockResolvedValueOnce(mockJsonResponse({ data: reassigned }));

    const { unmount } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByRole("button", { name: "Assign Complaint" });

    // Assign
    await user.selectOptions(screen.getByLabelText(/Target Department/i), "FACILITY");
    await user.type(screen.getByLabelText(/Assignment Note/i), "Please inspect today.");
    await user.click(screen.getByRole("button", { name: "Assign Complaint" }));

    expect(await screen.findByText("Complaint assigned to department.")).toBeInTheDocument();
    expect(String(fetchSpy.mock.calls[1][0])).toContain("/api/v1/staff/complaints/cmp-1/assign");
    expect(JSON.parse(fetchSpy.mock.calls[1][1].body)).toEqual({
      departmentKey: "FACILITY",
      note: "Please inspect today.",
    });

    // Reassign
    await user.selectOptions(screen.getByLabelText(/New Department/i), "OPERATIONS");
    await user.type(screen.getByLabelText(/Reassignment Reason/i), "Escalated to Operations.");
    await user.click(screen.getByRole("button", { name: "Reassign Complaint" }));

    expect(await screen.findByText("Complaint reassigned to new department.")).toBeInTheDocument();
    expect(String(fetchSpy.mock.calls[2][0])).toContain("/api/v1/staff/complaints/cmp-1/reassign");
    expect(JSON.parse(fetchSpy.mock.calls[2][1].body)).toEqual({
      departmentKey: "OPERATIONS",
      reason: "Escalated to Operations.",
    });

    unmount();

    // Reject with ConfirmDialog
    vi.restoreAllMocks();
    const rejected = buildComplaint({ status: "REJECTED", rejectionReason: "Duplicate report." });
    const rejectSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: submitted }))
      .mockResolvedValueOnce(mockJsonResponse({ data: rejected }));

    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByLabelText(/Internal Rejection Reason/i);
    await user.type(screen.getByLabelText(/Internal Rejection Reason/i), "Duplicate report.");
    await user.click(screen.getByRole("button", { name: "Reject Complaint" }));

    // ConfirmDialog opens
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm Rejection" }));

    expect(await screen.findByText("Complaint has been rejected.")).toBeInTheDocument();
    expect(String(rejectSpy.mock.calls[1][0])).toContain("/api/v1/staff/complaints/cmp-1/reject");
    expect(JSON.parse(rejectSpy.mock.calls[1][1].body)).toEqual({
      reason: "Duplicate report.",
    });
  });

  it("supports Department start-work & submit-resolution, and Management return & approve-resolution + legacy RESOLVED close", async () => {
    const user = userEvent.setup();

    // 1. Department: Start Work -> Submit Resolution
    const assigned = buildComplaint({ status: "ASSIGNED", departmentKey: "FACILITY" });
    const inProgress = buildComplaint({ status: "IN_PROGRESS", departmentKey: "FACILITY" });
    const resSubmitted = buildComplaint({
      status: "RESOLUTION_SUBMITTED",
      departmentKey: "FACILITY",
      resolutions: [
        {
          id: "res-1",
          summary: "Replaced faulty thermostat and verified hot water flow.",
          submittedByLabel: "Facility Department",
          submittedAt: "2026-12-16T11:00:00.000Z",
          status: "PENDING",
        },
      ],
    });

    const deptSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: assigned }))
      .mockResolvedValueOnce(mockJsonResponse({ data: inProgress }))
      .mockResolvedValueOnce(mockJsonResponse({ data: resSubmitted }, 201));

    const { unmount } = render(
      <StaffComplaintDetailPage
        token="dept-jwt"
        user={DEPT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await user.click(await screen.findByRole("button", { name: "Start Work" }));
    expect(await screen.findByText(/Work started/i)).toBeInTheDocument();
    expect(String(deptSpy.mock.calls[1][0])).toContain("/start-work");

    await user.type(
      screen.getByLabelText(/Resolution Summary/i),
      "Replaced faulty thermostat and verified hot water flow."
    );
    await user.click(screen.getByRole("button", { name: "Submit Resolution for Review" }));
    expect(
      await screen.findByText("Resolution submitted for Management review.")
    ).toBeInTheDocument();
    expect(String(deptSpy.mock.calls[2][0])).toContain("/resolutions");
    expect(JSON.parse(deptSpy.mock.calls[2][1].body)).toEqual({
      summary: "Replaced faulty thermostat and verified hot water flow.",
    });

    unmount();

    // 2. Management: Return Resolution, then Approve Resolution
    vi.restoreAllMocks();
    const mgmtReturnSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: resSubmitted }))
      .mockResolvedValueOnce(mockJsonResponse({ data: inProgress }));

    const { unmount: unmount2 } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("Review Proposed Resolution");
    await user.type(screen.getByLabelText(/Management Review Note/i), "Confirm water temperature.");
    await user.click(screen.getByRole("button", { name: "Return Resolution" }));
    expect(
      await screen.findByText("Resolution returned to the assigned department for revision.")
    ).toBeInTheDocument();
    expect(String(mgmtReturnSpy.mock.calls[1][0])).toContain("/resolutions/return");
    expect(JSON.parse(mgmtReturnSpy.mock.calls[1][1].body)).toEqual({
      reviewNote: "Confirm water temperature.",
    });

    unmount2();

    // Approve with confirmation
    vi.restoreAllMocks();
    const closed = buildComplaint({
      status: "CLOSED",
      resolutionSummary: "Replaced faulty thermostat and verified hot water flow.",
    });
    const approveSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: resSubmitted }))
      .mockResolvedValueOnce(mockJsonResponse({ data: closed }));

    const { unmount: unmount3 } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("Review Proposed Resolution");
    await user.type(screen.getByLabelText(/Management Review Note/i), "Verified and approved.");
    await user.click(screen.getByRole("button", { name: /Approve & Close Complaint/i }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Approve & Close" }));
    expect(await screen.findByText("Resolution approved and complaint closed.")).toBeInTheDocument();
    expect(String(approveSpy.mock.calls[1][0])).toContain("/resolutions/approve");
    expect(JSON.parse(approveSpy.mock.calls[1][1].body)).toEqual({
      reviewNote: "Verified and approved.",
    });

    unmount3();

    // 3. Management: Legacy RESOLVED -> CLOSED exception
    vi.restoreAllMocks();
    const legacyResolved = buildComplaint({
      status: "RESOLVED",
      assignments: [],
      resolutions: [],
    });
    const legacySpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: legacyResolved }))
      .mockResolvedValueOnce(mockJsonResponse({ data: closed }));

    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByRole("button", { name: "Close Legacy Complaint" });
    await user.type(screen.getByLabelText(/Closure Note/i), "Verified historical closure.");
    await user.click(screen.getByRole("button", { name: "Close Legacy Complaint" }));
    await user.click(await screen.findByRole("button", { name: "Confirm Closure" }));
    expect(await screen.findByText("Historical legacy complaint closed.")).toBeInTheDocument();
    expect(String(legacySpy.mock.calls[1][0])).toContain("/api/v1/staff/complaints/cmp-1/status");
    expect(legacySpy.mock.calls[1][1].method).toBe("PATCH");
    expect(JSON.parse(legacySpy.mock.calls[1][1].body)).toEqual({
      status: "CLOSED",
      note: "Verified historical closure.",
    });
  });

  it("handles 400 validation errors preserving input, duplicate-submit guard, 403 without logout, 409 conflict + refresh, and 401 logout", async () => {
    const user = userEvent.setup();
    const submitted = buildComplaint({ status: "SUBMITTED" });
    const assigned = buildComplaint({ status: "ASSIGNED", departmentKey: "FACILITY" });
    const onLogout = vi.fn();

    let resolvePending;
    let callCount = 0;

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      callCount += 1;
      if (callCount === 1) return Promise.resolve(mockJsonResponse({ data: submitted }));
      // 400 field error
      if (callCount === 2) {
        return Promise.resolve(
          mockJsonResponse(
            {
              message: "Please correct the highlighted fields.",
              errors: { note: "Note contains disallowed text." },
            },
            400
          )
        );
      }
      // 403 permission error (must NOT log out)
      if (callCount === 3) {
        return Promise.resolve(
          mockJsonResponse({ message: "Forbidden action." }, 403)
        );
      }
      // 409 conflict
      if (callCount === 4) {
        return Promise.resolve(
          mockJsonResponse({ message: "Complaint was modified concurrently." }, 409)
        );
      }
      // Refresh after 409
      if (callCount === 5) {
        return Promise.resolve(mockJsonResponse({ data: assigned }));
      }
      // Pending mutation for duplicate-submit check
      if (callCount === 6) {
        return new Promise((resolve) => {
          resolvePending = resolve;
        });
      }
      // 401 session expired
      return Promise.resolve(mockJsonResponse({ message: "Session expired." }, 401));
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

    await screen.findByRole("button", { name: "Assign Complaint" });
    await user.selectOptions(screen.getByLabelText(/Target Department/i), "FACILITY");
    await user.type(screen.getByLabelText(/Assignment Note/i), "Draft note kept on error");

    // 400 validation error maps field error and preserves entered note
    await user.click(screen.getByRole("button", { name: "Assign Complaint" }));
    expect(await screen.findByText("Note contains disallowed text.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Assignment Note/i)).toHaveValue("Draft note kept on error");

    // 403 does not log out
    await user.click(screen.getByRole("button", { name: "Assign Complaint" }));
    expect(await screen.findByText("Forbidden action.")).toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();

    // 409 shows conflict alert + Refresh Complaint button
    await user.click(screen.getByRole("button", { name: "Assign Complaint" }));
    expect(await screen.findByText("Complaint was modified concurrently.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Refresh Complaint" }));
    expect(await screen.findByRole("button", { name: "Reassign Complaint" })).toBeInTheDocument();

    // Duplicate submission prevented while mutation is pending
    await user.selectOptions(screen.getByLabelText(/New Department/i), "OPERATIONS");
    await user.type(screen.getByLabelText(/Reassignment Reason/i), "Handing off");
    const reassignBtn = screen.getByRole("button", { name: "Reassign Complaint" });
    await user.click(reassignBtn);
    await user.click(reassignBtn);
    expect(fetchSpy).toHaveBeenCalledTimes(6);

    // Resolve pending with 401 -> invokes centralized onLogout
    resolvePending(mockJsonResponse({ message: "Session expired." }, 401));
    await waitFor(() => {
      expect(onLogout).toHaveBeenCalledTimes(1);
    });
  });

  it("displays safe 404 not-found state with back navigation when detail request returns 404", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ message: "Complaint not found." }, 404)
    );

    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="missing-id"
        onBack={onBack}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("Complaint Not Found")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Complaint not found.");
    await user.click(screen.getByRole("button", { name: /Back to Complaints/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("allows MANAGEMENT and FRONT_DESK to add INTERNAL notes on CLOSED and REJECTED complaints", async () => {
    const user = userEvent.setup();
    const closedComplaint = buildComplaint({ status: "CLOSED" });
    const rejectedComplaint = buildComplaint({ status: "REJECTED", rejectionReason: "Duplicate" });

    // MANAGEMENT on CLOSED
    const mgmtSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: closedComplaint }))
      .mockResolvedValueOnce(mockJsonResponse({ data: { id: "u-m1" } }, 201))
      .mockResolvedValueOnce(mockJsonResponse({ data: closedComplaint }));

    const { unmount } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByRole("button", { name: "Add Internal Note" });
    await user.type(screen.getByLabelText(/Update Message/i), "Post-closure audit follow-up note.");
    await user.click(screen.getByRole("button", { name: "Add Internal Note" }));
    expect(await screen.findByText("Internal note added.")).toBeInTheDocument();
    expect(JSON.parse(mgmtSpy.mock.calls[1][1].body)).toEqual({
      message: "Post-closure audit follow-up note.",
      kind: "NOTE",
      visibility: "INTERNAL",
    });

    unmount();

    // FRONT_DESK on REJECTED
    vi.restoreAllMocks();
    const fdSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: rejectedComplaint }))
      .mockResolvedValueOnce(mockJsonResponse({ data: { id: "u-fd1" } }, 201))
      .mockResolvedValueOnce(mockJsonResponse({ data: rejectedComplaint }));

    render(
      <StaffComplaintDetailPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByRole("button", { name: "Add Internal Note" });
    await user.type(screen.getByLabelText(/Update Message/i), "Guest notified of duplicate filing.");
    await user.click(screen.getByRole("button", { name: "Add Internal Note" }));
    expect(await screen.findByText("Internal note added.")).toBeInTheDocument();
    expect(JSON.parse(fdSpy.mock.calls[1][1].body)).toEqual({
      message: "Guest notified of duplicate filing.",
      kind: "NOTE",
      visibility: "INTERNAL",
    });
  });

  it("hides legacy RESOLVED closure when assignments or resolutions exist, and hides Reassign when existing resolutions are present", async () => {
    const ineligibleLegacy = buildComplaint({
      status: "RESOLVED",
      assignments: [{ id: "a-1", toDepartmentKey: "FACILITY", assignedAt: "2026-12-16T08:00:00.000Z" }],
      resolutions: [],
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: ineligibleLegacy }));

    const { unmount } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("Legacy Resolved Record")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close Legacy Complaint" })).not.toBeInTheDocument();

    unmount();

    // Reassignment guard when resolution record exists on IN_PROGRESS
    vi.restoreAllMocks();
    const withResolution = buildComplaint({
      status: "IN_PROGRESS",
      departmentKey: "FACILITY",
      resolutions: [
        {
          id: "res-old",
          summary: "Prior returned resolution",
          submittedByLabel: "Facility Department",
          submittedAt: "2026-12-16T09:00:00.000Z",
          status: "RETURNED",
        },
      ],
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: withResolution }));

    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("Reassignment unavailable")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reassign Complaint" })).not.toBeInTheDocument();
  });

  it("MED-1: prevents a stale in-flight mutation on complaint A from overwriting complaint B after switching complaints", async () => {
    const user = userEvent.setup();
    const complaintA = buildComplaint({
      id: "cmp-A",
      reference: "PNL-20261216-AAA001",
      subject: "Complaint A Subject",
      status: "SUBMITTED",
    });
    const complaintAAssigned = {
      ...complaintA,
      status: "ASSIGNED",
      departmentKey: "FACILITY",
    };
    const complaintB = buildComplaint({
      id: "cmp-B",
      reference: "PNL-20261216-BBB002",
      subject: "Complaint B Subject",
      status: "SUBMITTED",
    });

    let resolveMutationA;

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/staff/complaints/cmp-A")) {
        return Promise.resolve(mockJsonResponse({ data: complaintA }));
      }
      if (url.endsWith("/api/v1/staff/complaints/cmp-A/assign")) {
        return new Promise((resolve) => {
          resolveMutationA = resolve;
        });
      }
      if (url.endsWith("/api/v1/staff/complaints/cmp-B")) {
        return Promise.resolve(mockJsonResponse({ data: complaintB }));
      }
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

    await screen.findByText("Complaint A Subject");
    await user.selectOptions(screen.getByLabelText(/Target Department/i), "FACILITY");
    await user.click(screen.getByRole("button", { name: "Assign Complaint" }));

    await waitFor(() => {
      expect(typeof resolveMutationA).toBe("function");
    });

    // Switch to complaint B while A's mutation is still pending
    rerender(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-B"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("Complaint B Subject")).toBeInTheDocument();

    // Now resolve A's stale mutation
    resolveMutationA(mockJsonResponse({ data: complaintAAssigned }));
    await Promise.resolve();
    await Promise.resolve();

    // Complaint B must remain displayed with no stale data or success banner from A
    expect(screen.getByText("Complaint B Subject")).toBeInTheDocument();
    expect(screen.queryByText("Complaint A Subject")).not.toBeInTheDocument();
    expect(screen.queryByText("Complaint assigned to department.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assign Complaint" })).not.toBeDisabled();
  });

  it("LOW-1: clears draft, shows non-destructive refresh warning, and retries only GET when POST /updates succeeds but detail refetch fails", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint({ status: "IN_PROGRESS", departmentKey: "FACILITY" });
    const refreshed = buildComplaint({
      status: "IN_PROGRESS",
      departmentKey: "FACILITY",
      updates: [
        {
          id: "u-saved",
          authorRole: "MANAGEMENT",
          authorLabel: "Management Desk",
          visibility: "INTERNAL",
          kind: "NOTE",
          message: "Saved note before transient refetch failure.",
          createdAt: "2026-12-16T12:00:00.000Z",
        },
      ],
    });

    let getCount = 0;
    let postCount = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      const method = init?.method || "GET";
      if (url.endsWith("/api/v1/staff/complaints/cmp-1/updates") && method === "POST") {
        postCount += 1;
        return Promise.resolve(mockJsonResponse({ data: refreshed.updates[0] }, 201));
      }
      if (url.endsWith("/api/v1/staff/complaints/cmp-1") && method === "GET") {
        getCount += 1;
        if (getCount === 1) return Promise.resolve(mockJsonResponse({ data: initial }));
        if (getCount === 2) {
          return Promise.resolve(mockJsonResponse({ message: "Temporary timeout." }, 503));
        }
        return Promise.resolve(mockJsonResponse({ data: refreshed }));
      }
      return Promise.resolve(mockJsonResponse({ data: {} }));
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

    const textarea = await screen.findByLabelText(/Update Message/i);
    await user.type(textarea, "Saved note before transient refetch failure.");
    await user.click(screen.getByRole("button", { name: "Add Internal Note" }));

    expect(
      await screen.findByText("Saved, but could not refresh timeline.")
    ).toBeInTheDocument();
    expect(screen.queryByText("Action Could Not Be Completed")).not.toBeInTheDocument();
    expect(textarea).toHaveValue("");
    expect(postCount).toBe(1);
    expect(getCount).toBe(2);

    // Clicking Refresh Complaint retries ONLY GET, never re-POSTing the update
    await user.click(screen.getByRole("button", { name: "Refresh Complaint" }));
    expect(
      await screen.findByText("Saved note before transient refetch failure.")
    ).toBeInTheDocument();
    expect(postCount).toBe(1);
    expect(getCount).toBe(3);
  });

  it("Phase 3E: clearly distinguishes staff-only internal notes from guest-visible updates in timeline and composer", async () => {
    const user = userEvent.setup();
    const complaintWithMixedUpdates = buildComplaint({
      status: "IN_PROGRESS",
      departmentKey: "FACILITY",
      updates: [
        {
          id: "u-int",
          authorRole: "DEPARTMENT",
          authorLabel: "Facility Department",
          visibility: "INTERNAL",
          kind: "NOTE",
          message: "Internal technician diagnostic note.",
          createdAt: "2026-12-16T09:00:00.000Z",
        },
        {
          id: "u-pub",
          authorRole: "FRONT_DESK",
          authorLabel: "Front Desk",
          visibility: "GUEST_VISIBLE",
          kind: "PROGRESS",
          message: "Our technician is currently inspecting your room.",
          createdAt: "2026-12-16T09:30:00.000Z",
        },
      ],
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ data: complaintWithMixedUpdates })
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

    expect(await screen.findByText("Internal technician diagnostic note.")).toBeInTheDocument();
    expect(screen.getByText("Staff only · Never shown to guest")).toBeInTheDocument();
    expect(screen.getByText("Visible on guest tracking page")).toBeInTheDocument();

    // Composer defaults to Staff-only internal note banner
    expect(
      screen.getByText("Staff-only internal note — never shown or emailed to the guest.")
    ).toBeInTheDocument();

    // Switching visibility to GUEST_VISIBLE updates the composer notice
    await user.selectOptions(screen.getByLabelText("Visibility"), "GUEST_VISIBLE");
    expect(
      screen.getByText(
        "Guest-visible entry — appears on the guest tracking page (does not send an automatic email)."
      )
    ).toBeInTheDocument();
  });
});
