import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StaffComplaintDetailPage } from "../pages/StaffComplaintDetailPage.jsx";
import { buildTimelineEvents } from "../components/complaints/ComplaintTimelinePanel.jsx";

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
    // Inspect chronological Activity History tabs for Management
    const user = userEvent.setup();
    const timelineTabs = screen.getByRole("tablist", { name: "Activity history views" });
    expect(within(timelineTabs).getByRole("tab", { name: /^All\b/i })).toBeInTheDocument();
    expect(within(timelineTabs).getByRole("tab", { name: /^Workflow\b/i })).toBeInTheDocument();
    expect(within(timelineTabs).getByRole("tab", { name: /^Escalations\b/i })).toBeInTheDocument();
    expect(within(timelineTabs).getByRole("tab", { name: /^Comms\b/i })).toBeInTheDocument();
    await user.click(within(timelineTabs).getByRole("tab", { name: /^Workflow\b/i }));
    expect(screen.getByText(/assigned to Facility/i)).toBeInTheDocument();
    expect(screen.getByText("Initial routing")).toBeInTheDocument();
    await user.click(within(timelineTabs).getByRole("tab", { name: /^Escalations\b/i }));
    expect(screen.getByText("Formal escalation requested")).toBeInTheDocument();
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
    expect(
      screen.getByText(/guest-visible tracking updates below, request Management attention, or use Communications for internal staff conversation and guest email/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/record internal notes/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve Complaint" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject Complaint" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start Work" })).not.toBeInTheDocument();

    // Post GUEST_VISIBLE update (composer collapsed by default; no Visibility select; always GUEST_VISIBLE)
    expect(screen.queryByLabelText(/Guest-Visible Tracking Update/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Post Guest Update" }));
    expect(screen.queryByLabelText("Visibility")).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Update Type"), "PROGRESS");
    await user.type(
      screen.getByLabelText(/Guest-Visible Tracking Update/i),
      "Front Desk spoke with guest and confirmed inspection time."
    );
    await user.click(screen.getByRole("button", { name: "Post Guest-Visible Update" }));

    expect(
      await screen.findByText("Front Desk spoke with guest and confirmed inspection time.")
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/Guest-Visible Tracking Update/i)).not.toBeInTheDocument();
    expect(JSON.parse(fetchSpy.mock.calls[1][1].body)).toEqual({
      message: "Front Desk spoke with guest and confirmed inspection time.",
      kind: "PROGRESS",
      visibility: "GUEST_VISIBLE",
    });
  });

  it("enforces strict Department privacy restrictions, renders historical own-dept notes read-only, and hides update composer on active and terminal complaints", async () => {
    const activeComplaint = buildComplaint({
      status: "ASSIGNED",
      departmentKey: "FACILITY",
      rejectionReason: "Should never appear",
      escalationRequestedAt: "2026-12-16T09:00:00.000Z",
      awaitingGuestCommunication: true,
      updates: [
        {
          id: "u-hist-1",
          authorRole: "DEPARTMENT",
          authorLabel: "Facility Department",
          visibility: "INTERNAL",
          kind: "NOTE",
          message: "Historical technician inspection note.",
          createdAt: "2026-12-16T10:00:00.000Z",
        },
      ],
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ data: activeComplaint })
    );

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
    expect(screen.queryByRole("tab", { name: /Audit Trail/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /^Workflow\b/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /^Escalations\b/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /^Comms\b/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Status History")).not.toBeInTheDocument();
    expect(screen.queryByText("Assignment History")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Post Guest Update" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Visibility")).not.toBeInTheDocument();

    // Historical own-department note remains visible read-only
    expect(screen.getByText("Historical technician inspection note.")).toBeInTheDocument();
    expect(screen.getByText("Historical Internal Note")).toBeInTheDocument();
    expect(
      screen.getByText("Historical staff note · Read only · Never shown to guest")
    ).toBeInTheDocument();

    // No composer controls on active complaint for DEPARTMENT
    expect(screen.queryByLabelText("Update Type")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Guest-Visible Tracking Update/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Internal Note/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add Internal Note" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Post Guest-Visible Update" })
    ).not.toBeInTheDocument();

    unmount();

    // Terminal state: no composer and no retired closed-complaint note banner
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
      screen.queryByRole("button", { name: "Post Guest-Visible Update" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Departments cannot add notes to closed or rejected complaints/i)
    ).not.toBeInTheDocument();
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

    const reviewSection = await screen.findByRole("region", { name: "Complaint Review Actions" });
    expect(within(reviewSection).getByRole("button", { name: "Approve Complaint" })).toBeInTheDocument();
    expect(within(reviewSection).getByRole("button", { name: "Reject Complaint" })).toBeInTheDocument();
    // Explanatory text and inputs stay hidden until an action is selected
    expect(screen.queryByLabelText(/Target Department/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Assignment Note/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Internal Rejection Reason/i)).not.toBeInTheDocument();

    // Approve (Assign) via Modal
    await user.click(within(reviewSection).getByRole("button", { name: "Approve Complaint" }));
    const approveDialog = await screen.findByRole("dialog");
    await user.selectOptions(within(approveDialog).getByLabelText(/Target Department/i), "FACILITY");
    await user.type(within(approveDialog).getByLabelText(/Assignment Note/i), "Please inspect today.");
    await user.click(within(approveDialog).getByRole("button", { name: "Approve & Assign" }));

    expect(await screen.findByText("Complaint assigned to department.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(String(fetchSpy.mock.calls[1][0])).toContain("/api/v1/staff/complaints/cmp-1/assign");
    expect(JSON.parse(fetchSpy.mock.calls[1][1].body)).toEqual({
      departmentKey: "FACILITY",
      note: "Please inspect today.",
    });

    // Reassign (compact by default; form opens in modal)
    const reassignSection = await screen.findByRole("region", { name: "Reassign Department" });
    expect(screen.queryByLabelText(/New Department/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Reassignment Reason/i)).not.toBeInTheDocument();
    await user.click(within(reassignSection).getByRole("button", { name: "Reassign Complaint" }));
    const reassignDialog = await screen.findByRole("dialog");

    // Empty submit blocked client-side inside modal
    await user.click(within(reassignDialog).getByRole("button", { name: "Confirm Reassignment" }));
    expect(within(reassignDialog).getByText("Select a different department.")).toBeInTheDocument();
    expect(within(reassignDialog).getByText("Reassignment reason is required.")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    await user.selectOptions(within(reassignDialog).getByLabelText(/New Department/i), "OPERATIONS");
    await user.type(
      within(reassignDialog).getByLabelText(/Reassignment Reason/i),
      "Escalated to Operations."
    );
    await user.click(within(reassignDialog).getByRole("button", { name: "Confirm Reassignment" }));

    expect(await screen.findByText("Complaint reassigned to new department.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(String(fetchSpy.mock.calls[2][0])).toContain("/api/v1/staff/complaints/cmp-1/reassign");
    expect(JSON.parse(fetchSpy.mock.calls[2][1].body)).toEqual({
      departmentKey: "OPERATIONS",
      reason: "Escalated to Operations.",
    });

    unmount();

    // Reject with ConfirmDialog + mandatory rejection reason validation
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

    await screen.findByRole("button", { name: "Reject Complaint" });
    expect(screen.queryByLabelText(/Internal Rejection Reason/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reject Complaint" }));

    // ConfirmDialog opens with mandatory reason input
    const rejectDialog = await screen.findByRole("dialog");
    expect(within(rejectDialog).getByLabelText(/Internal Rejection Reason/i)).toBeInTheDocument();

    // Empty submit blocked client-side without calling fetch
    await user.click(within(rejectDialog).getByRole("button", { name: "Confirm Rejection" }));
    expect(within(rejectDialog).getByText("Rejection reason is required.")).toBeInTheDocument();
    expect(rejectSpy).toHaveBeenCalledTimes(1);

    await user.type(within(rejectDialog).getByLabelText(/Internal Rejection Reason/i), "Duplicate report.");
    await user.click(within(rejectDialog).getByRole("button", { name: "Confirm Rejection" }));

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

    await screen.findByRole("button", { name: "Approve Complaint" });
    await user.click(screen.getByRole("button", { name: "Approve Complaint" }));
    const approveDlg = await screen.findByRole("dialog");
    await user.selectOptions(within(approveDlg).getByLabelText(/Target Department/i), "FACILITY");
    await user.type(within(approveDlg).getByLabelText(/Assignment Note/i), "Draft note kept on error");

    // 400 validation error keeps modal open, maps field error, and preserves entered note
    await user.click(within(approveDlg).getByRole("button", { name: "Approve & Assign" }));
    expect(await within(approveDlg).findByText("Note contains disallowed text.")).toBeInTheDocument();
    expect(within(approveDlg).getByLabelText(/Assignment Note/i)).toHaveValue("Draft note kept on error");

    // 403 closes modal so page-level error shows without logging out
    await user.click(within(approveDlg).getByRole("button", { name: "Approve & Assign" }));
    expect(await screen.findByText("Forbidden action.")).toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();

    // 409 closes modal so conflict alert + Refresh Complaint button are accessible
    await user.click(screen.getByRole("button", { name: "Approve Complaint" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Approve & Assign" }));
    expect(await screen.findByText("Complaint was modified concurrently.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Refresh Complaint" }));
    expect(await screen.findByRole("button", { name: "Reassign Complaint" })).toBeInTheDocument();

    // Duplicate submission prevented while mutation is pending
    await user.click(screen.getByRole("button", { name: "Reassign Complaint" }));
    const reassignDlg = await screen.findByRole("dialog");
    await user.selectOptions(within(reassignDlg).getByLabelText(/New Department/i), "OPERATIONS");
    await user.type(within(reassignDlg).getByLabelText(/Reassignment Reason/i), "Handing off");
    const confirmReassignBtn = within(reassignDlg).getByRole("button", {
      name: "Confirm Reassignment",
    });
    await user.click(confirmReassignBtn);
    await user.click(confirmReassignBtn);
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

  it("allows MANAGEMENT and FRONT_DESK to post GUEST_VISIBLE updates on CLOSED and REJECTED complaints without an Add Internal Note composer", async () => {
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

    await user.click(await screen.findByRole("button", { name: "Post Guest Update" }));
    expect(screen.queryByRole("button", { name: "Add Internal Note" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Visibility")).not.toBeInTheDocument();
    await user.type(
      screen.getByLabelText(/Guest-Visible Tracking Update/i),
      "Post-closure follow-up shared on tracking page."
    );
    await user.click(screen.getByRole("button", { name: "Post Guest-Visible Update" }));
    expect(await screen.findByText("Guest-visible update posted.")).toBeInTheDocument();
    expect(JSON.parse(mgmtSpy.mock.calls[1][1].body)).toEqual({
      message: "Post-closure follow-up shared on tracking page.",
      kind: "NOTE",
      visibility: "GUEST_VISIBLE",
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

    await user.click(await screen.findByRole("button", { name: "Post Guest Update" }));
    expect(screen.queryByRole("button", { name: "Add Internal Note" })).not.toBeInTheDocument();
    await user.type(
      screen.getByLabelText(/Guest-Visible Tracking Update/i),
      "We are handling this under your existing active reference."
    );
    await user.click(screen.getByRole("button", { name: "Post Guest-Visible Update" }));
    expect(await screen.findByText("Guest-visible update posted.")).toBeInTheDocument();
    expect(JSON.parse(fdSpy.mock.calls[1][1].body)).toEqual({
      message: "We are handling this under your existing active reference.",
      kind: "NOTE",
      visibility: "GUEST_VISIBLE",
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
    await user.click(screen.getByRole("button", { name: "Approve Complaint" }));
    const approveDlgA = await screen.findByRole("dialog");
    await user.selectOptions(within(approveDlgA).getByLabelText(/Target Department/i), "FACILITY");
    await user.click(within(approveDlgA).getByRole("button", { name: "Approve & Assign" }));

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
    expect(screen.getByRole("button", { name: "Approve Complaint" })).not.toBeDisabled();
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
          visibility: "GUEST_VISIBLE",
          kind: "NOTE",
          message: "Saved update before transient refetch failure.",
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

    await user.click(await screen.findByRole("button", { name: "Post Guest Update" }));
    const textarea = await screen.findByLabelText(/Guest-Visible Tracking Update/i);
    await user.type(textarea, "Saved update before transient refetch failure.");
    await user.click(screen.getByRole("button", { name: "Post Guest-Visible Update" }));

    expect(
      await screen.findByText("Saved, but could not refresh timeline.")
    ).toBeInTheDocument();
    expect(screen.queryByText("Action Could Not Be Completed")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Guest-Visible Tracking Update/i)).not.toBeInTheDocument();
    // Reopen composer to confirm draft was cleared
    await user.click(screen.getByRole("button", { name: "Post Guest Update" }));
    expect(screen.getByLabelText(/Guest-Visible Tracking Update/i)).toHaveValue("");
    expect(postCount).toBe(1);
    expect(getCount).toBe(2);

    // Clicking Refresh Complaint retries ONLY GET, never re-POSTing the update
    await user.click(screen.getByRole("button", { name: "Refresh Complaint" }));
    expect(
      await screen.findByText("Saved update before transient refetch failure.")
    ).toBeInTheDocument();
    expect(postCount).toBe(1);
    expect(getCount).toBe(3);
  });

  it("Phase S5B–S5D: consolidates Activity History, distinguishes historical INTERNAL notes from GUEST_VISIBLE updates, and keeps attention requests only in Formal Escalation", async () => {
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
        {
          id: "u-attn",
          authorRole: "FRONT_DESK",
          authorLabel: "Front Desk",
          visibility: "INTERNAL",
          kind: "NOTE",
          message: "[Management Attention Request] Guest asked for duty manager callback.",
          createdAt: "2026-12-16T09:45:00.000Z",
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

    expect(await screen.findByText("Activity History")).toBeInTheDocument();
    expect(screen.getByText("Internal technician diagnostic note.")).toBeInTheDocument();
    expect(screen.getByText("Historical Internal Note")).toBeInTheDocument();
    expect(
      screen.getByText("Historical staff note · Read only · Never shown to guest")
    ).toBeInTheDocument();
    expect(screen.getByText("Guest Visible")).toBeInTheDocument();
    expect(screen.getByText("Visible on guest tracking page")).toBeInTheDocument();

    // Management Attention Request appears ONLY inside Formal Escalation, not duplicated in Activity History
    expect(screen.getAllByText(/Guest asked for duty manager callback/i)).toHaveLength(1);
    const escalationRegion = screen.getByRole("region", { name: "Formal Escalation" });
    expect(escalationRegion).toHaveTextContent("Front Desk Attention Requests (1)");
    expect(escalationRegion).toHaveTextContent("Guest asked for duty manager callback.");

    // Composer is collapsed by default; expand to verify it is strictly guest-visible with no Visibility select
    const user = userEvent.setup();
    expect(screen.queryByLabelText(/Guest-Visible Tracking Update/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Post Guest Update" }));
    expect(screen.queryByLabelText("Visibility")).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "Guest-visible tracking update — appears on the guest tracking page (does not send an automatic email). Use Messages for internal staff conversation."
      )
    ).toBeInTheDocument();
  });
});

describe("Phase S4H-6A — Complaint Detail Layout Hierarchy & Responsive Action Ordering", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function expectPrecedes(first, second) {
    expect(
      Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)
    ).toBe(true);
  }

  it("renders D4 Case Details & Assignment and Guest & Privacy in the right inspector with role-gated Suggested department", async () => {
    const assigned = buildComplaint({
      status: "ASSIGNED",
      departmentKey: "FACILITY",
      assignments: [
        {
          id: "a-1",
          fromDepartmentKey: null,
          toDepartmentKey: "FACILITY",
          assignedByLabel: "Management Desk",
          assignedAt: "2026-12-16T08:15:00.000Z",
          endedAt: null,
        },
      ],
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: assigned }));

    const { unmount } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("PNL-20261216-XYZ001")).toBeInTheDocument();
    const caseDetails = screen.getByRole("region", { name: "Case Details" });
    expect(within(caseDetails).getByText("Maintenance & Facilities")).toBeInTheDocument();
    expect(within(caseDetails).getByText("Facility")).toBeInTheDocument();
    expect(within(caseDetails).getByText("Assigned", { selector: "dt" })).toBeInTheDocument();
    const departmentMeta = screen.getByText(/Department:/i);
    expect(departmentMeta).toHaveTextContent("Department: Facility");
    expect(departmentMeta.parentElement).toHaveTextContent(/Submitted\s+Dec 16, 2026/i);

    unmount();

    const unassigned = buildComplaint({ status: "SUBMITTED", departmentKey: null });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: unassigned }));

    const { unmount: unmountMgmt } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("PNL-20261216-XYZ001");
    const unassignedDetails = screen.getByRole("region", { name: "Case Details" });
    expect(within(unassignedDetails).getByText("Unassigned")).toBeInTheDocument();
    expect(within(unassignedDetails).getByText("Suggested")).toBeInTheDocument();
    expect(within(unassignedDetails).getByText("Facility")).toBeInTheDocument();
    unmountMgmt();

    // Department does not receive Suggested department
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: unassigned }));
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
    expect(screen.queryByText("Suggested")).not.toBeInTheDocument();
  });

  it("places Complaint Description before Guest & Privacy and preserves role-specific field visibility, resolution summary, and rejection reason", async () => {
    const complaint = buildComplaint({
      status: "CLOSED",
      departmentKey: "FACILITY",
      resolutionSummary: "Thermostat replaced and tested.",
      rejectionReason: "Internal-only rejection text.",
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: complaint }));

    const { unmount } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const descriptionSection = await screen.findByRole("region", {
      name: "Complaint Description",
    });
    const guestStaySection = screen.getByRole("region", { name: "Guest & Stay" });
    expectPrecedes(descriptionSection, guestStaySection);
    expect(within(descriptionSection).getByText(complaint.description)).toBeInTheDocument();
    expect(within(guestStaySection).getByText("Guest")).toBeInTheDocument();
    expect(within(guestStaySection).getByText("Room / Apartment")).toBeInTheDocument();
    expect(within(guestStaySection).getByText("Block")).toBeInTheDocument();
    expect(within(guestStaySection).getByText("Privacy")).toBeInTheDocument();
    expect(within(guestStaySection).getByText("ngozi@example.com")).toBeInTheDocument();
    expect(within(guestStaySection).getByText("+2348012345678")).toBeInTheDocument();
    expect(screen.getByText("Thermostat replaced and tested.")).toBeInTheDocument();
    expect(screen.getByText("Internal-only rejection text.")).toBeInTheDocument();
    unmount();

    // Front Desk sees email & phone
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: complaint }));
    const { unmount: unmountFd } = render(
      <StaffComplaintDetailPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    await screen.findByRole("region", { name: "Guest & Stay" });
    expect(screen.getByText("ngozi@example.com")).toBeInTheDocument();
    expect(screen.getByText("+2348012345678")).toBeInTheDocument();
    unmountFd();

    // Department sees description + guest/room/block + resolution summary, never email/phone/rejection reason
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: complaint }));
    render(
      <StaffComplaintDetailPage
        token="dept-jwt"
        user={DEPT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    const deptDescription = await screen.findByRole("region", { name: "Complaint Description" });
    const deptGuestStay = screen.getByRole("region", { name: "Guest & Stay" });
    expectPrecedes(deptDescription, deptGuestStay);
    expect(screen.getByText("Thermostat replaced and tested.")).toBeInTheDocument();
    expect(screen.queryByText("ngozi@example.com")).not.toBeInTheDocument();
    expect(screen.queryByText("+2348012345678")).not.toBeInTheDocument();
    expect(screen.queryByText("Internal-only rejection text.")).not.toBeInTheDocument();
  });

  it("renders D4 two-column desktop workspace (Narrative + Activity History left; Case Inspector right) without CSS order classes", async () => {
    // MANAGEMENT (SUBMITTED)
    const submitted = buildComplaint({ status: "SUBMITTED" });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: submitted }));

    const { unmount: unmountMgmt } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const subject = await screen.findByRole("heading", { level: 1, name: submitted.subject });
    const description = screen.getByRole("region", { name: "Complaint Description" });
    const activityHeading = screen.getByText("Activity History");
    const inspector = screen.getByRole("complementary", { name: "Case Inspector" });
    const approveBtn = within(inspector).getByRole("button", { name: "Approve Complaint" });
    const escalationRegion = within(inspector).getByRole("region", { name: "Formal Escalation" });
    const trackingRegion = within(inspector).getByRole("region", {
      name: "Guest Tracking Token Controls",
    });

    expectPrecedes(subject, description);
    expectPrecedes(description, activityHeading);
    expectPrecedes(activityHeading, inspector);
    expectPrecedes(approveBtn, escalationRegion);
    expectPrecedes(escalationRegion, trackingRegion);

    const layoutContainer = screen.getByTestId("complaint-detail-layout");
    expect(layoutContainer.children).toHaveLength(2);
    for (const slot of layoutContainer.children) {
      expect(slot.className).not.toMatch(/\border-/);
    }
    unmountMgmt();

    // DEPARTMENT (ASSIGNED)
    const assigned = buildComplaint({ status: "ASSIGNED", departmentKey: "FACILITY" });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: assigned }));

    const { unmount: unmountDept } = render(
      <StaffComplaintDetailPage
        token="dept-jwt"
        user={DEPT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const deptInspector = await screen.findByRole("complementary", { name: "Case Inspector" });
    expect(within(deptInspector).getByRole("button", { name: "Start Work" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Formal Escalation" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Guest Tracking Token Controls" })
    ).not.toBeInTheDocument();
    unmountDept();

    // FRONT_DESK (SUBMITTED)
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: submitted }));

    render(
      <StaffComplaintDetailPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const fdInspector = await screen.findByRole("complementary", { name: "Case Inspector" });
    expect(within(fdInspector).getByText("Front Desk View")).toBeInTheDocument();
    expect(within(fdInspector).getByRole("region", { name: "Management Attention" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Formal Escalation" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Guest Tracking Token Controls" })
    ).not.toBeInTheDocument();
  });

  it("updates CLOSED and REJECTED Management terminal copy to reference Messages instead of retired internal notes", async () => {
    for (const status of ["CLOSED", "REJECTED"]) {
      const complaint = buildComplaint({ status });
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: complaint }));

      const { unmount } = render(
        <StaffComplaintDetailPage
          token="mgmt-jwt"
          user={MGMT_USER}
          complaintId="cmp-1"
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      const expectedTitle = status === "CLOSED" ? "Complaint Closed" : "Complaint Rejected";
      expect(await screen.findByText(expectedTitle)).toBeInTheDocument();
      expect(
        screen.getByText(
          /Use Messages for internal staff conversation or guest email follow-up, or post a guest-visible tracking update in Activity History if needed\./i
        )
      ).toBeInTheDocument();
      expect(screen.queryByText(/add internal notes/i)).not.toBeInTheDocument();
      unmount();
    }
  });
});

describe("Phase S4H-6C — Activity History Tabs & Guest Update Disclosure", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders All, Workflow, Escalations, and Comms tabs with counts and switches views cleanly for Management", async () => {
    const user = userEvent.setup();
    const complaint = buildComplaint({
      status: "IN_PROGRESS",
      departmentKey: "FACILITY",
      escalationRequestedAt: "2026-12-16T10:30:00.000Z",
      escalationReason: "VIP suite comfort issue.",
      updates: [
        {
          id: "u-1",
          authorRole: "FRONT_DESK",
          authorLabel: "Front Desk",
          visibility: "GUEST_VISIBLE",
          kind: "PROGRESS",
          message: "Technician dispatched to room.",
          createdAt: "2026-12-16T09:00:00.000Z",
        },
        {
          id: "u-2",
          authorRole: "DEPARTMENT",
          authorLabel: "Facility Department",
          visibility: "INTERNAL",
          kind: "NOTE",
          message: "Legacy internal note remains read-only.",
          createdAt: "2026-12-16T09:10:00.000Z",
        },
      ],
      resolutions: [
        {
          id: "res-1",
          summary: "Replaced valve and tested pressure.",
          submittedByLabel: "Facility Department",
          submittedAt: "2026-12-16T10:00:00.000Z",
          status: "RETURNED",
          reviewedByLabel: "Management Desk",
          reviewNote: "Please confirm hot water temperature.",
        },
      ],
      assignments: [
        {
          id: "a-1",
          fromDepartmentKey: null,
          toDepartmentKey: "FACILITY",
          assignedByLabel: "Management Desk",
          reason: "Initial routing",
          assignedAt: "2026-12-16T08:15:00.000Z",
          endedAt: null,
        },
      ],
      communications: [
        {
          id: "c-1",
          sentByRole: "FRONT_DESK",
          sentByLabel: "Front Desk",
          toEmail: "ngozi@example.com",
          subject: "Technician appointment confirmation",
          bodyText: "Confirming visit.",
          createdAt: "2026-12-16T09:45:00.000Z",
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

    const tablist = await screen.findByRole("tablist", { name: "Activity history views" });
    const allTab = within(tablist).getByRole("tab", { name: /^All.*\(7\)/i });
    const workflowTab = within(tablist).getByRole("tab", { name: /^Workflow.*\(5\)/i });
    const escalationsTab = within(tablist).getByRole("tab", { name: /^Escalations.*\(1\)/i });
    const commsTab = within(tablist).getByRole("tab", { name: /^Comms.*\(1\)/i });

    // All tab is selected by default
    expect(allTab).toHaveAttribute("aria-selected", "true");
    expect(workflowTab).toHaveAttribute("aria-selected", "false");
    expect(escalationsTab).toHaveAttribute("aria-selected", "false");
    expect(commsTab).toHaveAttribute("aria-selected", "false");
    const timelineRegion = screen.getByRole("region", { name: "Activity History" });
    expect(within(timelineRegion).getByText("Technician dispatched to room.")).toBeInTheDocument();
    expect(within(timelineRegion).getByText("Legacy internal note remains read-only.")).toBeInTheDocument();
    expect(within(timelineRegion).getByText("Replaced valve and tested pressure.")).toBeInTheDocument();
    expect(within(timelineRegion).getByText("Formal escalation requested")).toBeInTheDocument();
    expect(within(timelineRegion).getByText(/Technician appointment confirmation/i)).toBeInTheDocument();

    // Switch to Workflow
    await user.click(workflowTab);
    expect(workflowTab).toHaveAttribute("aria-selected", "true");
    expect(within(timelineRegion).getByText("Initial routing")).toBeInTheDocument();
    expect(within(timelineRegion).getByText("Replaced valve and tested pressure.")).toBeInTheDocument();
    expect(within(timelineRegion).queryByText("Formal escalation requested")).not.toBeInTheDocument();
    expect(within(timelineRegion).queryByText(/Technician appointment confirmation/i)).not.toBeInTheDocument();

    // Switch to Escalations
    await user.click(escalationsTab);
    expect(escalationsTab).toHaveAttribute("aria-selected", "true");
    expect(within(timelineRegion).getByText("Formal escalation requested")).toBeInTheDocument();
    expect(within(timelineRegion).queryByText("Initial routing")).not.toBeInTheDocument();
    expect(within(timelineRegion).queryByText("Technician dispatched to room.")).not.toBeInTheDocument();

    // Switch to Comms
    await user.click(commsTab);
    expect(commsTab).toHaveAttribute("aria-selected", "true");
    expect(within(timelineRegion).getByText("Subject: Technician appointment confirmation")).toBeInTheDocument();
    expect(within(timelineRegion).queryByText("Initial routing")).not.toBeInTheDocument();

    // Switch back to All — no data lost
    await user.click(allTab);
    expect(within(timelineRegion).getByText("Technician dispatched to room.")).toBeInTheDocument();
    expect(within(timelineRegion).getByText("Legacy internal note remains read-only.")).toBeInTheDocument();
    expect(within(timelineRegion).getByText("Initial routing")).toBeInTheDocument();
  });

  it("supports keyboard navigation across Activity History tabs and accessible tabpanel linking", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ data: buildComplaint({ status: "IN_PROGRESS", departmentKey: "FACILITY" }) })
    );

    render(
      <StaffComplaintDetailPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const tablist = await screen.findByRole("tablist", { name: "Activity history views" });
    const allTab = within(tablist).getByRole("tab", { name: /^All\b/i });
    const workflowTab = within(tablist).getByRole("tab", { name: /^Workflow\b/i });
    const commsTab = within(tablist).getByRole("tab", { name: /^Comms\b/i });

    expect(allTab).toHaveAttribute("tabindex", "0");
    expect(workflowTab).toHaveAttribute("tabindex", "-1");
    expect(commsTab).toHaveAttribute("tabindex", "-1");

    allTab.focus();
    await user.keyboard("{ArrowRight}");
    expect(workflowTab).toHaveFocus();
    expect(workflowTab).toHaveAttribute("aria-selected", "true");
    const activePanelId = workflowTab.getAttribute("aria-controls");
    expect(document.getElementById(activePanelId)).toHaveAttribute(
      "aria-labelledby",
      workflowTab.id
    );

    await user.keyboard("{End}");
    expect(commsTab).toHaveFocus();
    expect(commsTab).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowRight}");
    expect(allTab).toHaveFocus();
    expect(allTab).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowLeft}");
    expect(commsTab).toHaveFocus();
    expect(commsTab).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{Home}");
    expect(allTab).toHaveFocus();
    expect(allTab).toHaveAttribute("aria-selected", "true");
  });

  it("shows only All, Updates, and Resolutions tabs to DEPARTMENT even if unexpected audit data is present", async () => {
    const user = userEvent.setup();
    const contaminated = buildComplaint({
      status: "IN_PROGRESS",
      departmentKey: "FACILITY",
      escalationRequestedAt: "2026-12-16T09:15:00.000Z",
      escalationReason: "Secret escalation text",
      communications: [
        {
          id: "c-secret",
          sentByRole: "FRONT_DESK",
          sentByLabel: "Front Desk",
          toEmail: "secret.guest@example.com",
          subject: "Secret guest email subject",
          createdAt: "2026-12-16T09:20:00.000Z",
        },
      ],
      updates: [
        {
          id: "u-dept-hist",
          authorRole: "DEPARTMENT",
          authorLabel: "Facility Department",
          visibility: "INTERNAL",
          kind: "NOTE",
          message: "Historical pipe inspection note.",
          createdAt: "2026-12-16T09:00:00.000Z",
        },
      ],
      resolutions: [
        {
          id: "res-1",
          summary: "Checked valve assembly.",
          submittedByLabel: "Facility Department",
          submittedAt: "2026-12-16T09:30:00.000Z",
          status: "PENDING",
        },
      ],
      assignments: [
        {
          id: "a-secret",
          fromDepartmentKey: "OPERATIONS",
          toDepartmentKey: "FACILITY",
          assignedByLabel: "Management Desk",
          reason: "Should never be exposed to department",
          assignedAt: "2026-12-16T08:15:00.000Z",
          endedAt: null,
        },
      ],
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ data: contaminated })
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

    const tablist = await screen.findByRole("tablist", { name: "Activity history views" });
    expect(within(tablist).getAllByRole("tab")).toHaveLength(3);
    expect(within(tablist).getByRole("tab", { name: /^All.*\(2\)/i })).toBeInTheDocument();
    expect(within(tablist).getByRole("tab", { name: /^Updates.*\(1\)/i })).toBeInTheDocument();
    expect(within(tablist).getByRole("tab", { name: /^Resolutions.*\(1\)/i })).toBeInTheDocument();
    expect(within(tablist).queryByRole("tab", { name: /^Workflow\b/i })).not.toBeInTheDocument();
    expect(within(tablist).queryByRole("tab", { name: /^Escalations\b/i })).not.toBeInTheDocument();
    expect(within(tablist).queryByRole("tab", { name: /^Comms\b/i })).not.toBeInTheDocument();
    expect(within(tablist).queryByRole("tab", { name: /Audit Trail/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Post Guest Update" })).not.toBeInTheDocument();
    expect(screen.getByText("Historical pipe inspection note.")).toBeInTheDocument();
    expect(screen.getByText("Historical Internal Note")).toBeInTheDocument();
    expect(screen.getByText("Checked valve assembly.")).toBeInTheDocument();
    expect(screen.queryByText("Should never be exposed to department")).not.toBeInTheDocument();
    expect(screen.queryByText("Secret escalation text")).not.toBeInTheDocument();
    expect(screen.queryByText(/Secret guest email subject/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/secret\.guest@example\.com/i)).not.toBeInTheDocument();

    await user.click(within(tablist).getByRole("tab", { name: /^Updates\b/i }));
    expect(screen.getByText("Historical pipe inspection note.")).toBeInTheDocument();
    expect(screen.queryByText("Checked valve assembly.")).not.toBeInTheDocument();

    await user.click(within(tablist).getByRole("tab", { name: /^Resolutions\b/i }));
    expect(screen.getByText("Checked valve assembly.")).toBeInTheDocument();
    expect(screen.queryByText("Historical pipe inspection note.")).not.toBeInTheDocument();
  });

  it("displays clear empty states across All, Workflow, Escalations, and Comms", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: buildComplaint({
          status: "SUBMITTED",
          createdAt: null,
          updates: [],
          resolutions: [],
          statusHistory: [],
          assignments: [],
          communications: [],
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

    expect(await screen.findByText("No activity recorded yet.")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /^Workflow.*\(0\)/i }));
    expect(screen.getByText("No workflow events recorded yet.")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /^Escalations.*\(0\)/i }));
    expect(screen.getByText("No formal escalation events recorded yet.")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /^Comms.*\(0\)/i }));
    expect(screen.getByText("No guest emails sent yet.")).toBeInTheDocument();
  });

  it("keeps Guest Update composer collapsed by default, validates length, preserves draft on 400, and switches to All after success", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint({ status: "IN_PROGRESS", departmentKey: "FACILITY" });
    const updated = buildComplaint({
      status: "IN_PROGRESS",
      departmentKey: "FACILITY",
      updates: [
        {
          id: "u-new",
          authorRole: "MANAGEMENT",
          authorLabel: "Management Desk",
          visibility: "GUEST_VISIBLE",
          kind: "ACTION_TAKEN",
          message: "Spare part installed and hot water restored.",
          createdAt: "2026-12-16T11:00:00.000Z",
        },
      ],
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: initial }))
      .mockResolvedValueOnce(
        mockJsonResponse(
          {
            message: "Validation failed.",
            errors: { message: "Update text rejected by server." },
          },
          400
        )
      )
      .mockResolvedValueOnce(mockJsonResponse({ data: updated.updates[0] }, 201))
      .mockResolvedValueOnce(mockJsonResponse({ data: updated }));

    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const toggleBtn = await screen.findByRole("button", { name: "Post Guest Update" });
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/Guest-Visible Tracking Update/i)).not.toBeInTheDocument();

    // Switch to Escalations before opening composer
    await user.click(screen.getByRole("tab", { name: /^Escalations\b/i }));
    await user.click(toggleBtn);
    expect(toggleBtn).toHaveTextContent("Cancel");
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");

    // Client-side < 5 char validation blocks POST
    const textarea = screen.getByLabelText(/Guest-Visible Tracking Update/i);
    await user.type(textarea, "Hey");
    await user.click(screen.getByRole("button", { name: "Post Guest-Visible Update" }));
    expect(
      screen.getByText("Update message must be at least 5 characters.")
    ).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Server 400 keeps composer open and preserves draft
    await user.clear(textarea);
    await user.selectOptions(screen.getByLabelText("Update Type"), "ACTION_TAKEN");
    await user.type(textarea, "Spare part installed and hot water restored.");
    await user.click(screen.getByRole("button", { name: "Post Guest-Visible Update" }));
    expect(await screen.findByText("Update text rejected by server.")).toBeInTheDocument();
    expect(textarea).toHaveValue("Spare part installed and hot water restored.");

    // Successful submit closes composer and switches back to All tab
    await user.click(screen.getByRole("button", { name: "Post Guest-Visible Update" }));
    expect(
      await screen.findByText("Spare part installed and hot water restored.")
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^All.*\(2\)/i })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(screen.queryByLabelText(/Guest-Visible Tracking Update/i)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Post Guest Update" })
    ).toHaveAttribute("aria-expanded", "false");
  });
});

describe("Phase S4H-6D — Visual Polish & Button Hierarchy Consistency", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders a compact neutral Front Desk View section preserving permission context without an alert banner", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ data: buildComplaint({ status: "SUBMITTED" }) })
    );

    render(
      <StaffComplaintDetailPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const viewSection = await screen.findByRole("region", { name: "Front Desk View" });
    expect(viewSection).toHaveTextContent("Front Desk View");
    expect(viewSection).toHaveTextContent(
      /Management oversees assignment, rejection, and closure decisions\. You can post guest-visible tracking updates below, request Management attention, or use Communications for internal staff conversation and guest email\./i
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve Complaint" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start Work" })).not.toBeInTheDocument();
  });

  it("uses Peniel Pine primary button hierarchy across Management and Department workflow CTAs", async () => {
    const scenarios = [
      {
        user: MGMT_USER,
        token: "mgmt-jwt",
        complaint: buildComplaint({
          status: "RESOLUTION_SUBMITTED",
          departmentKey: "FACILITY",
          resolutions: [
            {
              id: "res-1",
              summary: "Repaired heater element.",
              submittedByLabel: "Facility Department",
              submittedAt: "2026-12-16T10:00:00.000Z",
              status: "PENDING",
            },
          ],
        }),
        buttonName: "Approve & Close Complaint",
      },
      {
        user: MGMT_USER,
        token: "mgmt-jwt",
        complaint: buildComplaint({ status: "RESOLVED", assignments: [], resolutions: [] }),
        buttonName: "Close Legacy Complaint",
      },
      {
        user: DEPT_USER,
        token: "dept-jwt",
        complaint: buildComplaint({ status: "ASSIGNED", departmentKey: "FACILITY" }),
        buttonName: "Start Work",
      },
      {
        user: DEPT_USER,
        token: "dept-jwt",
        complaint: buildComplaint({ status: "IN_PROGRESS", departmentKey: "FACILITY" }),
        buttonName: "Submit Resolution for Review",
      },
    ];

    for (const { user, token, complaint, buttonName } of scenarios) {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: complaint }));

      const { unmount } = render(
        <StaffComplaintDetailPage
          token={token}
          user={user}
          complaintId="cmp-1"
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      const cta = await screen.findByRole("button", { name: buttonName });
      expect(cta).toHaveClass("bg-[var(--brand-pine)]");
      expect(cta).not.toHaveClass("bg-[var(--brand-brass-ink)]");
      unmount();
    }
  });
});

describe("Phase S4H-6F — Chromium Review Fixes (M-1, L-1 to L-4)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("L-1: uses CSS-generated header separators instead of literal middot text nodes", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: buildComplaint({ status: "ASSIGNED", departmentKey: "FACILITY" }),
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

    const deptMeta = await screen.findByText(/Department:/i);
    const metaRow = deptMeta.parentElement;
    expect(metaRow.textContent).not.toContain("·");
    expect(deptMeta.className).toContain("sm:before:content-['·']");
  });

  it("L-2: keeps Post Guest Update non-shrinking inside a non-wrapping horizontal sm+ header", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: buildComplaint({ status: "IN_PROGRESS", departmentKey: "FACILITY" }),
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

    const toggleBtn = await screen.findByRole("button", { name: "Post Guest Update" });
    expect(toggleBtn).toHaveClass("shrink-0", "self-start");
    expect(toggleBtn.parentElement).toHaveClass("sm:flex-row", "sm:items-start", "sm:justify-between");
  });

  it("L-4: renders consistent Case Details and Guest & Privacy key-value rows in the right inspector without isolated grid rows", async () => {
    const assigned = buildComplaint({
      status: "ASSIGNED",
      departmentKey: "FACILITY",
      assignments: [
        {
          id: "a-1",
          toDepartmentKey: "FACILITY",
          assignedAt: "2026-12-16T08:15:00.000Z",
          endedAt: null,
        },
      ],
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: assigned }));

    const { unmount: unmount1 } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    const guestStay1 = await screen.findByRole("region", { name: "Guest & Stay" });
    expect(guestStay1.querySelector("dl")).toHaveClass("space-y-2.5");
    expect(within(guestStay1).getByText("ngozi@example.com")).toBeInTheDocument();
    expect(within(guestStay1).getByText("Privacy")).toBeInTheDocument();
    unmount1();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: assigned }));
    render(
      <StaffComplaintDetailPage
        token="dept-jwt"
        user={DEPT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    const guestStayDept = await screen.findByRole("region", { name: "Guest & Stay" });
    expect(within(guestStayDept).queryByText("Guest Email")).not.toBeInTheDocument();
    expect(within(guestStayDept).queryByText("Guest Phone")).not.toBeInTheDocument();
    expect(within(guestStayDept).getByText("Privacy")).toBeInTheDocument();
  });

  it("N-1: wraps normal and unusually long guest email addresses naturally with break-words and min-w-0 without exposing them to DEPARTMENT", async () => {
    const assigned = {
      assignments: [
        {
          id: "a-1",
          toDepartmentKey: "FACILITY",
          assignedAt: "2026-12-16T08:15:00.000Z",
          endedAt: null,
        },
      ],
    };

    const normalEmail = "qa.guest1@peniel.example";
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: buildComplaint({
          status: "ASSIGNED",
          departmentKey: "FACILITY",
          email: normalEmail,
          ...assigned,
        }),
      })
    );

    const { unmount: unmountNormal } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const normalDd = await screen.findByText(normalEmail);
    expect(normalDd).toHaveClass("break-words", "min-w-0");
    expect(normalDd).not.toHaveClass("break-all");
    expect(normalDd.querySelector("wbr")).toBeInTheDocument();
    unmountNormal();

    const longEmail =
      "christopher.longname.guest.account@extraordinary-hospitality-apartments.example.com";
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: buildComplaint({
          status: "ASSIGNED",
          departmentKey: "FACILITY",
          email: longEmail,
          ...assigned,
        }),
      })
    );

    const { unmount: unmountLong } = render(
      <StaffComplaintDetailPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const longDd = await screen.findByText(longEmail);
    expect(longDd).toHaveClass("break-words", "min-w-0");
    expect(longDd).not.toHaveClass("break-all");
    expect(longDd.querySelector("wbr")).toBeInTheDocument();
    unmountLong();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: buildComplaint({
          status: "ASSIGNED",
          departmentKey: "FACILITY",
          email: longEmail,
          ...assigned,
        }),
      })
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

    await screen.findByRole("region", { name: "Guest & Stay" });
    expect(screen.queryByText(longEmail)).not.toBeInTheDocument();
    expect(screen.queryByText("Guest Email")).not.toBeInTheDocument();
  });
});

describe("Phase 4 — Responsive D6 Tablet Drawer & D7 Mobile Workspace", () => {
  const originalMatchMedia = window.matchMedia;

  function mockViewport(mode) {
    window.matchMedia = vi.fn((query) => ({
      matches:
        (mode === "mobile" && query.includes("max-width: 767px")) ||
        (mode === "tablet" && query.includes("min-width: 768px") && query.includes("max-width: 1023px")),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  }

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it("D6 Tablet: opens Case Details slide-over Drawer with role-gated inspector sections", async () => {
    mockViewport("tablet");
    const user = userEvent.setup();
    const complaint = buildComplaint({ status: "SUBMITTED" });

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

    const caseDetailsBtn = await screen.findByRole("button", { name: "Case Details" });
    expect(caseDetailsBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/Priority/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Stay Dates/i)).not.toBeInTheDocument();

    await user.click(caseDetailsBtn);
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByRole("region", { name: "Case Details" })).toBeInTheDocument();
    expect(within(drawer).getByRole("region", { name: "Guest & Stay" })).toBeInTheDocument();
    expect(within(drawer).getByRole("region", { name: "Formal Escalation" })).toBeInTheDocument();
    expect(
      within(drawer).getByRole("region", { name: "Guest Tracking Token Controls" })
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("D7 Mobile: uses Details | Messages | Activity tabs, keeps workflow actions in Details, and renders sticky primary action only for role-permitted states", async () => {
    mockViewport("mobile");
    const user = userEvent.setup();
    const submitted = buildComplaint({ status: "SUBMITTED" });

    // MANAGEMENT on SUBMITTED -> sticky bar shown & workflow actions accessible inside Details
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: submitted }));
    const { unmount } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const tablist = await screen.findByRole("tablist", { name: "Complaint detail sections" });
    expect(within(tablist).getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
    expect(within(tablist).getByRole("tab", { name: "Messages" })).toBeInTheDocument();
    expect(within(tablist).getByRole("tab", { name: "Activity" })).toBeInTheDocument();
    expect(within(tablist).queryByRole("tab", { name: "Actions" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Complaint Description" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve Complaint" })).toBeInTheDocument();
    expect(fetchSpy.mock.calls.filter(([u]) => String(u).includes("/messages"))).toHaveLength(0);

    await user.click(within(tablist).getByRole("tab", { name: "Activity" }));
    expect(screen.getByText("Activity History")).toBeInTheDocument();

    const stickyBtn = screen.getByRole("button", { name: "Review Complaint" });
    await user.click(stickyBtn);
    expect(within(tablist).getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "Approve Complaint" })).toBeInTheDocument();
    unmount();

    // FRONT_DESK on SUBMITTED -> NO sticky bottom action bar
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: submitted }));
    const { unmount: unmountFd } = render(
      <StaffComplaintDetailPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    await screen.findByRole("tablist", { name: "Complaint detail sections" });
    expect(screen.queryByRole("button", { name: "Review Complaint" })).not.toBeInTheDocument();
    unmountFd();

    // CLOSED complaint -> NO sticky bottom action bar even for MANAGEMENT
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ data: buildComplaint({ status: "CLOSED" }) })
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
    await screen.findByRole("tablist", { name: "Complaint detail sections" });
    expect(screen.queryByLabelText("Primary complaint action")).not.toBeInTheDocument();
  });
});

describe("Phase 4A — Resolution Summary Label Accuracy", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["MANAGEMENT", MGMT_USER, "mgmt-jwt"],
    ["FRONT_DESK", FRONT_DESK_USER, "fd-jwt"],
    ["DEPARTMENT", DEPT_USER, "dept-jwt"],
  ])(
    "displays Proposed Resolution (never Approved Resolution Summary) for RESOLUTION_SUBMITTED across %s",
    async (_role, userObj, token) => {
      const complaint = buildComplaint({
        status: "RESOLUTION_SUBMITTED",
        departmentKey: "FACILITY",
        resolutionSummary: "Replaced worn isolator mounts and verified cooling.",
        resolutions: [
          {
            id: "res-1",
            summary: "Replaced worn isolator mounts and verified cooling.",
            submittedByLabel: "Facility Department",
            submittedAt: "2026-12-16T10:00:00.000Z",
            status: "PENDING",
          },
        ],
      });

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: complaint }));

      render(
        <StaffComplaintDetailPage
          token={token}
          user={userObj}
          complaintId="cmp-1"
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      expect(
        await screen.findByRole("heading", { level: 3, name: "Proposed Resolution" })
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "Approved Resolution Summary" })
      ).not.toBeInTheDocument();
      expect(
        screen.getAllByText("Replaced worn isolator mounts and verified cooling.").length
      ).toBeGreaterThanOrEqual(1);
    }
  );

  it.each([
    ["MANAGEMENT", MGMT_USER, "mgmt-jwt"],
    ["FRONT_DESK", FRONT_DESK_USER, "fd-jwt"],
    ["DEPARTMENT", DEPT_USER, "dept-jwt"],
  ])(
    "displays Approved Resolution Summary for actually approved CLOSED complaints across %s",
    async (_role, userObj, token) => {
      const complaint = buildComplaint({
        status: "CLOSED",
        departmentKey: "FACILITY",
        resolutionSummary: "Confirmed thermostat replacement and closed case.",
        resolutions: [
          {
            id: "res-approved",
            summary: "Confirmed thermostat replacement and closed case.",
            submittedByLabel: "Facility Department",
            submittedAt: "2026-12-16T10:00:00.000Z",
            status: "APPROVED",
          },
        ],
      });

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: complaint }));

      render(
        <StaffComplaintDetailPage
          token={token}
          user={userObj}
          complaintId="cmp-1"
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      expect(
        await screen.findByRole("heading", { level: 3, name: "Approved Resolution Summary" })
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "Proposed Resolution" })
      ).not.toBeInTheDocument();
      expect(
        screen.getAllByText("Confirmed thermostat replacement and closed case.").length
      ).toBeGreaterThanOrEqual(1);
    }
  );

  it("omits resolution summary section when resolutionSummary is missing or whitespace-only", async () => {
    for (const emptySummary of [null, "", "   "]) {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        mockJsonResponse({
          data: buildComplaint({
            status: "RESOLUTION_SUBMITTED",
            departmentKey: "FACILITY",
            resolutionSummary: emptySummary,
          }),
        })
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

      await screen.findByText("PNL-20261216-XYZ001");
      expect(screen.queryByRole("heading", { name: "Proposed Resolution" })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "Approved Resolution Summary" })
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Resolution Summary" })).not.toBeInTheDocument();
      unmount();
    }
  });

  it("displays neutral Resolution Summary for unapproved non-RESOLUTION_SUBMITTED statuses without an APPROVED resolution", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: buildComplaint({
          status: "IN_PROGRESS",
          departmentKey: "FACILITY",
          resolutionSummary: "Previous returned draft summary.",
          resolutions: [
            {
              id: "res-returned",
              summary: "Previous returned draft summary.",
              submittedByLabel: "Facility Department",
              submittedAt: "2026-12-16T09:00:00.000Z",
              status: "RETURNED",
            },
          ],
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

    expect(
      await screen.findByRole("heading", { level: 3, name: "Resolution Summary" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Approved Resolution Summary" })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Proposed Resolution" })).not.toBeInTheDocument();
  });
});

describe("Phase 5C — Chronological Activity Timeline & Role-Scoped Filters", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("maps genuine events newest-first, deduplicates transaction pairs, avoids fabricated dates, and breaks identical timestamps deterministically", () => {
    const complaint = buildComplaint({
      createdAt: "2026-12-16T08:00:00.000Z",
      escalationRequestedAt: "2026-12-16T10:30:00.000Z",
      escalationReason: "Guest requested urgent duty manager review.",
      escalationAcknowledgedAt: "2026-12-16T10:45:00.000Z",
      updates: [
        {
          id: "u-guest",
          authorRole: "FRONT_DESK",
          authorLabel: "Front Desk",
          visibility: "GUEST_VISIBLE",
          kind: "PROGRESS",
          message: "Inspection scheduled for 10am.",
          createdAt: "2026-12-16T09:00:00.000Z",
        },
        {
          id: "u-attn",
          authorRole: "FRONT_DESK",
          authorLabel: "Front Desk",
          visibility: "INTERNAL",
          kind: "NOTE",
          message: "[Management Attention Request] Should stay excluded.",
          createdAt: "2026-12-16T09:15:00.000Z",
        },
        {
          id: "u-nodate",
          authorRole: "DEPARTMENT",
          authorLabel: "Facility Department",
          visibility: "INTERNAL",
          kind: "NOTE",
          message: "Legacy note missing timestamp.",
          createdAt: null,
        },
      ],
      assignments: [
        {
          id: "a-1",
          fromDepartmentKey: null,
          toDepartmentKey: "FACILITY",
          assignedByLabel: "Management Desk",
          reason: "Initial routing",
          assignedAt: "2026-12-16T08:15:00.000Z",
          endedAt: "2026-12-16T12:00:00.000Z",
        },
      ],
      resolutions: [
        {
          id: "res-1",
          summary: "Replaced heater valve.",
          submittedByLabel: "Facility Department",
          submittedAt: "2026-12-16T10:00:00.000Z",
          status: "RETURNED",
          reviewedByLabel: "Management Desk",
          reviewNote: "Missing photo evidence.",
          reviewedAt: null, // No review timestamp -> MUST NOT fabricate a separate review event
        },
        {
          id: "res-2",
          summary: "Re-tested and verified hot water.",
          submittedByLabel: "Facility Department",
          submittedAt: "2026-12-16T11:00:00.000Z",
          status: "APPROVED",
          reviewedByLabel: "Management Desk",
          reviewNote: "Verified complete.",
          reviewedAt: "2026-12-16T12:00:00.000Z",
        },
      ],
      statusHistory: [
        {
          id: "sh-submit",
          fromStatus: null,
          toStatus: "SUBMITTED",
          changedByRole: "GUEST",
          changedByLabel: "Guest",
          createdAt: "2026-12-16T08:00:00.000Z",
        },
        {
          id: "sh-assign",
          fromStatus: "SUBMITTED",
          toStatus: "ASSIGNED",
          changedByRole: "MANAGEMENT",
          changedByLabel: "Management Desk",
          createdAt: "2026-12-16T08:15:01.000Z", // paired within 5s with a-1
        },
        {
          id: "sh-res-submit",
          fromStatus: "IN_PROGRESS",
          toStatus: "RESOLUTION_SUBMITTED",
          changedByRole: "DEPARTMENT",
          changedByLabel: "Facility Department",
          createdAt: "2026-12-16T11:00:01.000Z", // paired within 5s with res-2 submit
        },
        {
          id: "sh-res-approve",
          fromStatus: "RESOLUTION_SUBMITTED",
          toStatus: "CLOSED",
          changedByRole: "MANAGEMENT",
          changedByLabel: "Management Desk",
          createdAt: "2026-12-16T12:00:01.000Z", // paired within 5s with res-2 review
        },
        {
          id: "sh-same-ts",
          fromStatus: "ASSIGNED",
          toStatus: "IN_PROGRESS",
          changedByRole: "DEPARTMENT",
          changedByLabel: "Facility Department",
          createdAt: "2026-12-16T09:00:00.000Z", // identical timestamp to u-guest
        },
      ],
      communications: [
        {
          id: "c-1",
          sentByRole: "FRONT_DESK",
          sentByLabel: "Front Desk",
          toEmail: "hidden@example.com",
          subject: "Visit confirmation",
          createdAt: "2026-12-16T09:30:00.000Z",
        },
      ],
      messages: [
        {
          id: "msg-secret-1",
          body: "Internal conversation message must never enter timeline",
          createdAt: "2026-12-16T12:30:00.000Z",
        },
      ],
    });

    const mgmtEvents = buildTimelineEvents(complaint, "MANAGEMENT");
    const ids = mgmtEvents.map((e) => e.id);

    // Paired status transitions, attention requests, ended assignment events, and ComplaintMessage are excluded
    expect(ids).not.toContain("complaint-submitted-cmp-1");
    expect(ids).not.toContain("status-sh-assign");
    expect(ids).not.toContain("status-sh-res-submit");
    expect(ids).not.toContain("status-sh-res-approve");
    expect(ids).not.toContain("update-u-attn");
    expect(ids.some((id) => id.includes("msg-secret"))).toBe(false);
    expect(ids).not.toContain("resolution-review-res-1"); // missing reviewedAt
    expect(ids).toContain("resolution-review-res-2"); // valid reviewedAt

    // Exact expected newest-first ordering (with identical 09:00:00 timestamp broken deterministically)
    expect(ids).toEqual([
      "resolution-review-res-2",
      "resolution-submit-res-2",
      "escalation-acknowledged-cmp-1-2026-12-16T10:45:00.000Z",
      "escalation-requested-cmp-1-2026-12-16T10:30:00.000Z",
      "resolution-submit-res-1",
      "comm-c-1",
      "update-u-guest", // priority 45 > status priority 30 at 09:00:00
      "status-sh-same-ts",
      "assignment-a-1",
      "status-sh-submit",
      "update-u-nodate", // null timestamp placed last without fabricating a date
    ]);

    // Missing reviewedAt retains reviewNote inside resolution-submit-res-1
    const res1Event = mgmtEvents.find((e) => e.id === "resolution-submit-res-1");
    expect(res1Event.reviewNote).toBe("Missing photo evidence.");
    expect(res1Event.hasSeparateReview).toBe(false);

    // Paired statusTransition attached to assignment and approved resolution review
    const assignEvent = mgmtEvents.find((e) => e.id === "assignment-a-1");
    expect(assignEvent.statusTransition).toEqual({
      fromStatus: "SUBMITTED",
      toStatus: "ASSIGNED",
    });
    const review2Event = mgmtEvents.find((e) => e.id === "resolution-review-res-2");
    expect(review2Event.statusTransition).toEqual({
      fromStatus: "RESOLUTION_SUBMITTED",
      toStatus: "CLOSED",
    });

    // Guest email event never stores toEmail
    const commEvent = mgmtEvents.find((e) => e.id === "comm-c-1");
    expect(commEvent).not.toHaveProperty("toEmail");
    expect(commEvent.subject).toBe("Visit confirmation");

    // Repeated calls produce identical ordering
    expect(buildTimelineEvents(complaint, "MANAGEMENT").map((e) => e.id)).toEqual(ids);
  });

  it("uses complaint.createdAt as fallback submission event when statusHistory has no SUBMITTED row", () => {
    const events = buildTimelineEvents(
      buildComplaint({
        createdAt: "2026-12-16T07:30:00.000Z",
        statusHistory: [],
      }),
      "MANAGEMENT"
    );
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe("complaint-submitted");
    expect(events[0].timestamp).toBe("2026-12-16T07:30:00.000Z");

    // Invalid createdAt does not fabricate a date or submission event
    const invalidEvents = buildTimelineEvents(
      buildComplaint({
        createdAt: "not-a-valid-date",
        statusHistory: [],
      }),
      "MANAGEMENT"
    );
    expect(invalidEvents).toHaveLength(0);
  });

  it("renders Comms entries in Cool Blue without amber styling, without toEmail, and without Internal Conversation messages", async () => {
    const user = userEvent.setup();
    const complaint = buildComplaint({
      status: "IN_PROGRESS",
      departmentKey: "FACILITY",
      communications: [
        {
          id: "c-blue",
          sentByRole: "FRONT_DESK",
          sentByLabel: "Front Desk",
          toEmail: "private.recipient@example.com",
          subject: "Scheduled AC inspection",
          bodyText: "Technician arrives at 14:00.",
          createdAt: "2026-12-16T10:15:00.000Z",
        },
      ],
      updates: [
        {
          id: "u-nodate",
          authorRole: "MANAGEMENT",
          authorLabel: "Management Desk",
          visibility: "GUEST_VISIBLE",
          kind: "NOTE",
          message: "Historical record without timestamp.",
          createdAt: null,
        },
      ],
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: complaint }));

    render(
      <StaffComplaintDetailPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const timelineSection = await screen.findByRole("region", { name: "Activity History" });
    // Null timestamp renders em dash, never today's date
    expect(within(timelineSection).getByText("—")).toBeInTheDocument();

    // Switch to Comms tab
    await user.click(within(timelineSection).getByRole("tab", { name: /^Comms.*\(1\)/i }));
    const commBadge = within(timelineSection).getByText("Guest Email");
    expect(commBadge.className).toContain("--staff-external-");
    expect(commBadge.className).not.toContain("--staff-internal-");
    expect(commBadge.className).not.toContain("amber");
    expect(commBadge.className).not.toContain("brass");

    const commItem = commBadge.closest("li");
    expect(commItem.innerHTML).toContain("--staff-external-border-accent");
    expect(commItem.innerHTML).not.toContain("--staff-internal-");
    expect(commItem.innerHTML).not.toContain("amber");
    expect(within(commItem).getByText("Subject: Scheduled AC inspection")).toBeInTheDocument();
    // Never renders recipient email address inside timeline
    expect(within(timelineSection).queryByText(/private\.recipient@example\.com/i)).not.toBeInTheDocument();
    expect(within(timelineSection).queryByText(/Technician arrives at 14:00/i)).not.toBeInTheDocument();
  });

  it("renders Escalations separately from Front Desk Management Attention Requests", async () => {
    const user = userEvent.setup();
    const complaint = buildComplaint({
      status: "IN_PROGRESS",
      departmentKey: "FACILITY",
      escalationRequestedAt: "2026-12-16T11:00:00.000Z",
      escalationReason: "Formal duty manager escalation.",
      escalationAcknowledgedAt: "2026-12-16T11:20:00.000Z",
      updates: [
        {
          id: "u-attn-only",
          authorRole: "FRONT_DESK",
          authorLabel: "Front Desk",
          visibility: "INTERNAL",
          kind: "NOTE",
          message: "[Management Attention Request] Guest called front desk twice.",
          createdAt: "2026-12-16T10:50:00.000Z",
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

    const timelineSection = await screen.findByRole("region", { name: "Activity History" });
    await user.click(within(timelineSection).getByRole("tab", { name: /^Escalations.*\(2\)/i }));
    expect(within(timelineSection).getByText("Formal escalation acknowledged")).toBeInTheDocument();
    expect(within(timelineSection).getByText("Formal escalation requested")).toBeInTheDocument();
    expect(within(timelineSection).getByText("Formal duty manager escalation.")).toBeInTheDocument();
    expect(
      within(timelineSection).queryByText(/Guest called front desk twice/i)
    ).not.toBeInTheDocument();
  });
});
