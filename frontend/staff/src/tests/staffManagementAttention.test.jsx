import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render as rtlRender, screen, waitFor, within } from "@testing-library/react";
import { ToastProvider } from "../components/toast/index.js";

const render = (ui, options) => rtlRender(ui, { wrapper: ToastProvider, ...options });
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
    reference: "PNL-20261216-ATT001",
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

describe("Front Desk Management Attention & Formal Escalation Removal", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("never renders Formal Escalation controls, badges, or empty Management Attention sections for Management even if legacy fields exist", async () => {
    const legacyComplaint = buildComplaint({
      escalationRequestedAt: "2026-12-16T10:00:00.000Z",
      escalationReason: "LEGACY_ESCALATION_REASON_SHOULD_NOT_RENDER",
      escalationAcknowledgedAt: null,
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ data: legacyComplaint })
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

    await screen.findByText("PNL-20261216-ATT001");
    expect(screen.queryByRole("region", { name: "Formal Escalation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Management Attention" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Escalate Complaint/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Acknowledge Escalation/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Escalated")).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /^Escalations\b/i })).not.toBeInTheDocument();
    expect(
      screen.queryByText("LEGACY_ESCALATION_REASON_SHOULD_NOT_RENDER")
    ).not.toBeInTheDocument();
  });

  it("allows Front Desk to request Management attention, reuses clientRequestId on identical retry, rotates on edit/new request, and forbids formal escalation", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint({
      escalationRequestedAt: "2026-12-16T09:00:00.000Z",
      escalationReason: "LEGACY_ESCALATION_HIDDEN_ON_FD",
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
    expect(screen.queryByLabelText(/Reason for Management Attention/i)).not.toBeInTheDocument();
    expect(screen.queryByText("LEGACY_ESCALATION_HIDDEN_ON_FD")).not.toBeInTheDocument();
    expect(screen.queryByText("Escalated")).not.toBeInTheDocument();
    expect(screen.queryByText(/Formally Escalated/i)).not.toBeInTheDocument();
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

    // Open dialog & verify intervention copy + short validation
    await user.click(triggerBtn);
    const dlg0 = await screen.findByRole("dialog");
    expect(dlg0).toHaveTextContent(
      /does not change the complaint status or priority/i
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

  it("never renders Management Attention or formal escalation controls for DEPARTMENT users even with unexpected legacy fields", async () => {
    const contaminated = buildComplaint({
      escalationRequestedAt: "2026-12-16T09:00:00.000Z",
      escalationReason: "Sensitive legacy escalation reason",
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

    await screen.findByText("PNL-20261216-ATT001");
    expect(screen.queryByRole("region", { name: "Formal Escalation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Management Attention" })).not.toBeInTheDocument();
    expect(screen.queryByText("Sensitive legacy escalation reason")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Escalate/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Request Management Attention/i })).not.toBeInTheDocument();
  });

  it("handles 409 conflict with refresh, 403 without logout, 404 safe error, and 401 logout on Management Attention requests", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint();
    const onLogout = vi.fn();

    let call = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/request-management-attention") && init?.method === "POST") {
        call += 1;
        if (call === 1) {
          return Promise.resolve(mockJsonResponse({ message: "Conflict occurred." }, 409));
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
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={onLogout}
      />
    );

    const triggerBtn = await screen.findByRole("button", { name: "Request Management Attention" });

    // 409 conflict closes dialog, preserves draft, and offers Refresh Complaint
    await user.click(triggerBtn);
    const dlg1 = await screen.findByRole("dialog");
    await user.type(
      within(dlg1).getByLabelText(/Reason for Management Attention/i),
      "Duty manager review requested."
    );
    await user.click(within(dlg1).getByRole("button", { name: "Send Request" }));
    expect(await screen.findByText("Conflict occurred.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh Complaint" })).toBeInTheDocument();

    // Reopening dialog confirms draft was preserved
    await user.click(triggerBtn);
    const dlg2 = await screen.findByRole("dialog");
    expect(within(dlg2).getByLabelText(/Reason for Management Attention/i)).toHaveValue(
      "Duty manager review requested."
    );

    // 403 inline without logout
    await user.click(within(dlg2).getByRole("button", { name: "Send Request" }));
    expect(await screen.findByText("Forbidden.")).toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();

    // 404 inline without logout
    await user.click(triggerBtn);
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Send Request" }));
    expect(await screen.findByText("Complaint not found.")).toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();

    // 401 invokes centralized logout
    await user.click(triggerBtn);
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Send Request" }));
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
  });

  it("prevents stale Management Attention mutation on complaint A from overwriting complaint B after switching complaints", async () => {
    const user = userEvent.setup();
    const complaintA = buildComplaint({ id: "cmp-A", subject: "Complaint A" });
    const complaintAUpdated = buildComplaint({
      id: "cmp-A",
      subject: "Complaint A",
      updates: [
        {
          id: "u-attn-a",
          authorRole: "FRONT_DESK",
          authorLabel: "Front Desk",
          visibility: "INTERNAL",
          kind: "NOTE",
          message: "[Management Attention Request] Attention note for A",
          createdAt: "2026-12-16T12:00:00.000Z",
        },
      ],
    });
    const complaintB = buildComplaint({ id: "cmp-B", subject: "Complaint B" });

    let resolveAttnA;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/cmp-A/request-management-attention") && init?.method === "POST") {
        return new Promise((resolve) => {
          resolveAttnA = resolve;
        });
      }
      if (url.endsWith("/cmp-A")) return Promise.resolve(mockJsonResponse({ data: complaintA }));
      if (url.endsWith("/cmp-B")) return Promise.resolve(mockJsonResponse({ data: complaintB }));
      return Promise.resolve(mockJsonResponse({ data: {} }));
    });

    const { rerender } = render(
      <StaffComplaintDetailPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-A"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("Complaint A");
    await user.click(screen.getByRole("button", { name: "Request Management Attention" }));
    const dlgA = await screen.findByRole("dialog");
    await user.type(within(dlgA).getByLabelText(/Reason for Management Attention/i), "Attention A");
    await user.click(within(dlgA).getByRole("button", { name: "Send Request" }));

    await waitFor(() => expect(typeof resolveAttnA).toBe("function"));

    // Switch to complaint B while A's request is still pending
    rerender(
      <StaffComplaintDetailPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-B"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("Complaint B")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Request Management Attention" }));
    expect(
      within(await screen.findByRole("dialog")).getByLabelText(/Reason for Management Attention/i)
    ).toHaveValue("");

    // Resolve A's stale response
    resolveAttnA(mockJsonResponse({ data: complaintAUpdated, notificationId: "n-a", duplicate: false }, 201));
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("Complaint B")).toBeInTheDocument();
    expect(screen.queryByText("Management attention requested.")).not.toBeInTheDocument();
    expect(screen.queryByText("Attention note for A")).not.toBeInTheDocument();
  });

  it("displays Front Desk attention requests exclusively in ManagementAttentionPanel (never duplicated in Activity History) for both Management and Front Desk", async () => {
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

    const mgmtSection = await screen.findByRole("region", { name: "Management Attention" });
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
