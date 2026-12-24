import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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
    reference: "PNL-20261216-ESC001",
    guestName: "Sola Adeyemi",
    roomNumber: "E-401",
    block: "ELIM",
    phone: "+2348011223344",
    email: "sola@example.com",
    category: "MAINTENANCE_FACILITIES",
    categoryLabel: "Maintenance & Facilities",
    departmentKey: "FACILITY",
    subject: "Water heater leak in master bathroom",
    description: "Continuous drip under the bathroom sink.",
    status: "IN_PROGRESS",
    awaitingGuestCommunication: false,
    escalationRequestedAt: null,
    escalationReason: null,
    escalationAcknowledgedAt: null,
    anonymisedAt: null,
    version: 2,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T09:00:00.000Z",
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

describe("Phase 9C-4C-2 — Formal Escalation & Front Desk Management Attention", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("allows Management to formally escalate, blocks repeat escalation until acknowledged, and allows acknowledgement + re-escalation", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint();
    const escalated = buildComplaint({
      escalationRequestedAt: "2026-12-16T10:00:00.000Z",
      escalationReason: "Guest VIP stay impacted over 24 hours.",
      escalationAcknowledgedAt: null,
    });
    const acknowledged = buildComplaint({
      escalationRequestedAt: "2026-12-16T10:00:00.000Z",
      escalationReason: "Guest VIP stay impacted over 24 hours.",
      escalationAcknowledgedAt: "2026-12-16T10:30:00.000Z",
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: initial }))
      .mockResolvedValueOnce(mockJsonResponse({ data: escalated }))
      .mockResolvedValueOnce(mockJsonResponse({ data: acknowledged }));

    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const section = await screen.findByRole("region", { name: "Formal Escalation" });
    // Compact initial state: button visible, acknowledgement absent, reason input hidden
    expect(within(section).getByRole("button", { name: "Escalate Complaint" })).toBeInTheDocument();
    expect(
      within(section).queryByRole("button", { name: "Acknowledge Escalation" })
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Formal Escalation Reason/i)).not.toBeInTheDocument();
    // Must not expose guest contact details inside the escalation panel
    expect(within(section).queryByText("sola@example.com")).not.toBeInTheDocument();
    expect(within(section).queryByText("+2348011223344")).not.toBeInTheDocument();

    // 1. Open compact escalation dialog, verify empty reason blocked, then submit
    await user.click(within(section).getByRole("button", { name: "Escalate Complaint" }));
    const escDialog = await screen.findByRole("dialog");
    expect(
      within(escDialog).getByText(/records a formal Management escalation/i)
    ).toBeInTheDocument();

    // Empty submission blocked client-side (no POST sent)
    await user.click(within(escDialog).getByRole("button", { name: "Confirm Escalation" }));
    expect(
      within(escDialog).getByText("Escalation reason must be at least 3 characters.")
    ).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await user.type(
      within(escDialog).getByLabelText(/Formal Escalation Reason/i),
      "Guest VIP stay impacted over 24 hours."
    );
    await user.click(within(escDialog).getByRole("button", { name: "Confirm Escalation" }));

    expect(await screen.findByText("Complaint formally escalated.")).toBeInTheDocument();
    const [escUrl, escInit] = fetchSpy.mock.calls[1];
    expect(String(escUrl)).toContain("/api/v1/staff/complaints/cmp-1/escalate");
    expect(escInit.method).toBe("POST");
    expect(JSON.parse(escInit.body)).toEqual({
      reason: "Guest VIP stay impacted over 24 hours.",
    });

    // While pending acknowledgement, Escalate button is hidden and compact summary + Acknowledge appear
    expect(
      within(section).queryByRole("button", { name: "Escalate Complaint" })
    ).not.toBeInTheDocument();
    expect(
      within(section).getByText("Guest VIP stay impacted over 24 hours.")
    ).toBeInTheDocument();
    expect(
      within(section).getByRole("button", { name: "Acknowledge Escalation" })
    ).toBeInTheDocument();

    // 2. Acknowledge escalation with confirmation
    await user.click(within(section).getByRole("button", { name: "Acknowledge Escalation" }));
    const ackDialog = await screen.findByRole("dialog");
    await user.click(within(ackDialog).getByRole("button", { name: "Confirm Acknowledgement" }));

    expect(await screen.findByText("Formal escalation acknowledged.")).toBeInTheDocument();
    const [ackUrl, ackInit] = fetchSpy.mock.calls[2];
    expect(String(ackUrl)).toContain("/api/v1/staff/complaints/cmp-1/escalation/acknowledge");
    expect(ackInit.method).toBe("POST");
    expect(ackInit.body).toBeUndefined();

    // After acknowledgement, Escalate Complaint returns and acknowledged history remains visible
    expect(
      within(section).getByRole("button", { name: "Escalate Complaint" })
    ).toBeInTheDocument();
    expect(within(section).getByText("Escalation Acknowledged")).toBeInTheDocument();
    expect(
      within(section).getByText("Guest VIP stay impacted over 24 hours.")
    ).toBeInTheDocument();
  });

  it("allows Front Desk to request Management attention (distinct from formal escalation), reuses clientRequestId on identical retry, rotates on edit/new request, and forbids formal escalation/acknowledgement", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint({
      escalationRequestedAt: "2026-12-16T09:00:00.000Z",
      escalationReason: "Existing Management escalation.",
      escalationAcknowledgedAt: null,
    });
    const afterAttention = buildComplaint({
      ...initial,
      updates: [
        {
          id: "u-attn-1",
          authorRole: "FRONT_DESK",
          authorLabel: "Front Desk",
          visibility: "INTERNAL",
          kind: "NOTE",
          message: "[Management Attention Request] Guest called front desk requesting manager call.",
          createdAt: "2026-12-16T11:00:00.000Z",
        },
      ],
    });

    const seenPayloads = [];
    let attempt = 0;
    let resolvePending;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/request-management-attention") && init?.method === "POST") {
        attempt += 1;
        seenPayloads.push(JSON.parse(init.body));

        if (attempt === 1) {
          return Promise.reject(new TypeError("Transient network failure"));
        }
        if (attempt === 2) {
          return new Promise((resolve) => {
            resolvePending = resolve;
          });
        }
        if (attempt === 3) {
          return Promise.resolve(mockJsonResponse({ message: "Gateway error" }, 503));
        }
        return Promise.resolve(
          mockJsonResponse({ data: afterAttention, notificationId: "n-2", duplicate: true }, 200)
        );
      }
      return Promise.resolve(mockJsonResponse({ data: initial }));
    });

    render(
      <StaffComplaintDetailPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const section = await screen.findByRole("region", { name: "Management Attention" });
    // Compact by default: reason textarea hidden until user opens dialog
    expect(screen.queryByLabelText(/Reason for Management Attention/i)).not.toBeInTheDocument();
    // Front Desk cannot formally escalate or acknowledge
    expect(
      screen.queryByRole("button", { name: /Escalate Complaint|Formally Escalate/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Acknowledge Escalation/i })
    ).not.toBeInTheDocument();
    expect(within(section).queryByText("sola@example.com")).not.toBeInTheDocument();

    const triggerBtn = within(section).getByRole("button", {
      name: "Request Management Attention",
    });

    // Open dialog & verify explicit distinction from formal escalation + short validation
    await user.click(triggerBtn);
    const dlg0 = await screen.findByRole("dialog");
    expect(dlg0).toHaveTextContent(
      /Requesting Management attention does not formally escalate the complaint/i
    );
    await user.click(within(dlg0).getByRole("button", { name: "Send Request" }));
    expect(
      within(dlg0).getByText("Attention request reason must be at least 3 characters.")
    ).toBeInTheDocument();
    expect(attempt).toBe(0);

    // 1. Ambiguous network failure -> closes modal, preserves draft
    await user.type(
      within(dlg0).getByLabelText(/Reason for Management Attention/i),
      "Guest called front desk requesting manager call."
    );
    await user.click(within(dlg0).getByRole("button", { name: "Send Request" }));
    expect(await screen.findByText(/We could not reach the server/i)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // 2. Reopen preserves draft; identical retry reuses EXACT same clientRequestId and prevents duplicate clicks
    await user.click(triggerBtn);
    const dlg1 = await screen.findByRole("dialog");
    expect(within(dlg1).getByLabelText(/Reason for Management Attention/i)).toHaveValue(
      "Guest called front desk requesting manager call."
    );
    const sendBtn1 = within(dlg1).getByRole("button", { name: "Send Request" });
    await user.click(sendBtn1);
    await user.click(sendBtn1);
    expect(attempt).toBe(2);
    expect(seenPayloads[1].clientRequestId).toBe(seenPayloads[0].clientRequestId);
    expect(seenPayloads[1].reason).toBe("Guest called front desk requesting manager call.");

    resolvePending(
      mockJsonResponse({ data: afterAttention, notificationId: "n-1", duplicate: false }, 201)
    );
    expect(await screen.findByText("Management attention requested.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(section).getByText("Previous Attention Requests (1)")).toBeInTheDocument();

    // 3. New intentional request has cleared draft & gets a new clientRequestId -> fails 503
    await user.click(triggerBtn);
    const dlg2 = await screen.findByRole("dialog");
    const reasonInput2 = within(dlg2).getByLabelText(/Reason for Management Attention/i);
    expect(reasonInput2).toHaveValue("");
    await user.type(reasonInput2, "Second distinct follow-up for duty manager.");
    await user.click(within(dlg2).getByRole("button", { name: "Send Request" }));
    expect(await screen.findByText("Gateway error")).toBeInTheDocument();
    expect(seenPayloads[2].clientRequestId).not.toBe(seenPayloads[0].clientRequestId);

    // 4. Editing reason after 503 generates another distinct clientRequestId -> succeeds with duplicate: true
    await user.click(triggerBtn);
    const dlg3 = await screen.findByRole("dialog");
    const reasonInput3 = within(dlg3).getByLabelText(/Reason for Management Attention/i);
    await user.clear(reasonInput3);
    await user.type(reasonInput3, "Edited follow-up reason for duty manager.");
    await user.click(within(dlg3).getByRole("button", { name: "Send Request" }));
    expect(
      await screen.findByText("Management attention request was already recorded.")
    ).toBeInTheDocument();
    expect(seenPayloads[3].clientRequestId).not.toBe(seenPayloads[2].clientRequestId);
  });

  it("never renders formal escalation or Management attention controls for DEPARTMENT users even with unexpected escalation payload fields", async () => {
    const contaminated = buildComplaint({
      escalationRequestedAt: "2026-12-16T09:00:00.000Z",
      escalationReason: "Sensitive internal escalation reason",
      escalationAcknowledgedAt: null,
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: contaminated }));

    render(
      <StaffComplaintDetailPage
        token="dept-jwt"
        user={DEPT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("PNL-20261216-ESC001");
    expect(screen.queryByRole("region", { name: "Formal Escalation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Management Attention" })).not.toBeInTheDocument();
    expect(screen.queryByText("Sensitive internal escalation reason")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Escalate/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Request Management Attention/i })).not.toBeInTheDocument();
  });

  it("handles 409 conflict with refresh, 403 without logout, 404 safe error, and 401 logout on escalation actions", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint();
    const onLogout = vi.fn();

    let call = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/escalate") && init?.method === "POST") {
        call += 1;
        if (call === 1) {
          return Promise.resolve(
            mockJsonResponse(
              { message: "An active unacknowledged formal escalation already exists." },
              409
            )
          );
        }
        if (call === 2) {
          return Promise.resolve(mockJsonResponse({ message: "Forbidden." }, 403));
        }
        if (call === 3) {
          return Promise.resolve(mockJsonResponse({ message: "Complaint not found." }, 404));
        }
        return Promise.resolve(mockJsonResponse({ message: "Session expired." }, 401));
      }
      return Promise.resolve(mockJsonResponse({ data: initial }));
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

    await screen.findByRole("button", { name: "Escalate Complaint" });

    // 409 conflict closes dialog, preserves draft, and offers Refresh Complaint
    await user.click(screen.getByRole("button", { name: "Escalate Complaint" }));
    const dlg1 = await screen.findByRole("dialog");
    await user.type(within(dlg1).getByLabelText(/Formal Escalation Reason/i), "Urgent safety concern.");
    await user.click(within(dlg1).getByRole("button", { name: "Confirm Escalation" }));
    expect(
      await screen.findByText("An active unacknowledged formal escalation already exists.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh Complaint" })).toBeInTheDocument();

    // Reopening dialog confirms draft was preserved
    await user.click(screen.getByRole("button", { name: "Escalate Complaint" }));
    const dlg2 = await screen.findByRole("dialog");
    expect(within(dlg2).getByLabelText(/Formal Escalation Reason/i)).toHaveValue("Urgent safety concern.");

    // 403 inline without logout
    await user.click(within(dlg2).getByRole("button", { name: "Confirm Escalation" }));
    expect(await screen.findByText("Forbidden.")).toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();

    // 404 inline without logout
    await user.click(screen.getByRole("button", { name: "Escalate Complaint" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Escalation" }));
    expect(await screen.findByText("Complaint not found.")).toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();

    // 401 invokes centralized logout
    await user.click(screen.getByRole("button", { name: "Escalate Complaint" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Escalation" }));
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
  });

  it("prevents stale escalation mutation on complaint A from overwriting complaint B after switching complaints", async () => {
    const user = userEvent.setup();
    const complaintA = buildComplaint({ id: "cmp-A", subject: "Complaint A" });
    const complaintAEscalated = buildComplaint({
      id: "cmp-A",
      subject: "Complaint A",
      escalationRequestedAt: "2026-12-16T12:00:00.000Z",
      escalationReason: "Escalated A",
    });
    const complaintB = buildComplaint({ id: "cmp-B", subject: "Complaint B" });

    let resolveEscalateA;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/cmp-A/escalate") && init?.method === "POST") {
        return new Promise((resolve) => {
          resolveEscalateA = resolve;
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
    await user.click(screen.getByRole("button", { name: "Escalate Complaint" }));
    const dlgA = await screen.findByRole("dialog");
    await user.type(within(dlgA).getByLabelText(/Formal Escalation Reason/i), "Escalating A");
    await user.click(within(dlgA).getByRole("button", { name: "Confirm Escalation" }));

    await waitFor(() => expect(typeof resolveEscalateA).toBe("function"));

    // Switch to complaint B while A's escalation is still pending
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
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Escalate Complaint" }));
    expect(
      within(await screen.findByRole("dialog")).getByLabelText(/Formal Escalation Reason/i)
    ).toHaveValue("");

    // Resolve A's stale escalation
    resolveEscalateA(mockJsonResponse({ data: complaintAEscalated }));
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("Complaint B")).toBeInTheDocument();
    expect(screen.queryByText("Complaint formally escalated.")).not.toBeInTheDocument();
    expect(screen.queryByText("Escalated A")).not.toBeInTheDocument();
  });

  it("displays Front Desk attention requests exclusively in the escalation panel (never duplicated in Activity History) for both Management and Front Desk", async () => {
    const withAttention = buildComplaint({
      updates: [
        {
          id: "u-attn-shared",
          authorRole: "FRONT_DESK",
          authorLabel: "Front Desk",
          visibility: "INTERNAL",
          kind: "NOTE",
          message: "[Management Attention Request] Guest requested urgent callback from manager.",
          createdAt: "2026-12-16T11:30:00.000Z",
        },
      ],
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ data: withAttention })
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

    const mgmtSection = await screen.findByRole("region", { name: "Formal Escalation" });
    expect(within(mgmtSection).getByText("Front Desk Attention Requests (1)")).toBeInTheDocument();
    expect(
      within(mgmtSection).getByText("Guest requested urgent callback from manager.")
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Guest requested urgent callback from manager/i)).toHaveLength(1);
    expect(screen.queryByText(/\[Management Attention Request\]/i)).not.toBeInTheDocument();

    unmount();

    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ data: withAttention })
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

    const fdSection = await screen.findByRole("region", { name: "Management Attention" });
    expect(within(fdSection).getByText("Previous Attention Requests (1)")).toBeInTheDocument();
    expect(
      within(fdSection).getByText("Guest requested urgent callback from manager.")
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Guest requested urgent callback from manager/i)).toHaveLength(1);
    expect(screen.queryByText(/\[Management Attention Request\]/i)).not.toBeInTheDocument();
  });
});
