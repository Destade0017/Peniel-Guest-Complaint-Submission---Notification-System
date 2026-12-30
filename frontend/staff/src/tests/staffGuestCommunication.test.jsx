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
    reference: "PNL-20261216-COM001",
    guestName: "Tunde Bakare",
    roomNumber: "B-205",
    block: "BETHANY",
    phone: "+2348099988877",
    email: "tunde@example.com",
    category: "MAINTENANCE_FACILITIES",
    categoryLabel: "Maintenance & Facilities",
    departmentKey: "FACILITY",
    subject: "Air conditioning noise at night",
    description: "The outdoor compressor unit rattles loudly after midnight.",
    status: "IN_PROGRESS",
    awaitingGuestCommunication: true,
    anonymisedAt: null,
    version: 2,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T09:00:00.000Z",
    updates: [
      {
        id: "upd-internal-1",
        authorRole: "DEPARTMENT",
        authorLabel: "Facility Department",
        visibility: "INTERNAL",
        kind: "NOTE",
        message: "Internal technician note — never shown as guest communication.",
        createdAt: "2026-12-16T08:30:00.000Z",
      },
    ],
    resolutions: [],
    statusHistory: [],
    assignments: [],
    communications: [
      {
        id: "comm-1",
        sentByRole: "FRONT_DESK",
        sentByLabel: "Front Desk",
        toEmail: "tunde@example.com",
        subject: "Inspection scheduled for 3 PM",
        bodyText: "Dear Mr. Bakare, our facility engineer will inspect your unit at 3 PM.",
        createdAt: "2026-12-16T09:15:00.000Z",
      },
    ],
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

function emptyMessagesResponse() {
  return mockJsonResponse({
    data: [],
    pageInfo: { hasMore: false, nextCursor: null, prevCursor: null, limit: 50 },
    permissions: { canPost: true, readOnlyReason: null },
  });
}

async function openGuestEmailTab(user) {
  if (!screen.queryByRole("dialog", { name: "Messages" })) {
    const launcher = await screen.findByRole("button", { name: /^Messages/i });
    await user.click(launcher);
  }
  const guestTab = await screen.findByRole("tab", { name: /Guest Email/i });
  await user.click(guestTab);
}

describe("Phase 9C-4C-1 — Guest Communication & Awaiting Communication", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("allows Management and Front Desk to view communication history (excluding internal notes) and send a guest message with verified contract", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint();
    const newComm = {
      id: "comm-2",
      sentByRole: "MANAGEMENT",
      sentByLabel: "Management Desk",
      toEmail: "tunde@example.com",
      subject: "Follow-up on AC repair",
      bodyText: "The compressor bracket has been secured and tested.",
      createdAt: "2026-12-16T11:00:00.000Z",
    };
    const refreshed = buildComplaint({
      awaitingGuestCommunication: false,
      communications: [...initial.communications, newComm],
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/messages")) return Promise.resolve(emptyMessagesResponse());
      if (url.endsWith("/guest-communications") && init?.method === "POST") {
        return Promise.resolve(mockJsonResponse({ data: newComm, duplicate: false }, 201));
      }
      if (fetchSpy.mock.calls.filter(([u]) => !String(u).includes("/messages")).length === 1) {
        return Promise.resolve(mockJsonResponse({ data: initial }));
      }
      return Promise.resolve(mockJsonResponse({ data: refreshed }));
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

    expect(await screen.findByText("PNL-20261216-COM001")).toBeInTheDocument();
    // Only one Guest Email interface exists inside the floating Messages workspace
    await openGuestEmailTab(user);
    expect(await screen.findByText("Inspection scheduled for 3 PM")).toBeInTheDocument();
    expect(screen.getAllByRole("region", { name: "Guest Communication" })).toHaveLength(1);
    expect(screen.getByText("Sent Guest Communications (1)")).toBeInTheDocument();

    // Verify internal note from complaint.updates NEVER appears inside the Guest Communication section
    const commSection = screen.getByRole("region", { name: "Guest Communication" });
    expect(
      within(commSection).queryByText(/Internal technician note/i)
    ).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/Email Subject/i), "Follow-up on AC repair");
    await user.type(
      screen.getByLabelText(/Message to Guest/i),
      "The compressor bracket has been secured and tested."
    );
    await user.click(screen.getByRole("button", { name: "Send Guest Email" }));

    expect(
      await screen.findByText("Guest communication queued for email delivery.")
    ).toBeInTheDocument();
    expect(screen.getByText("Follow-up on AC repair")).toBeInTheDocument();
    expect(screen.getByLabelText(/Email Subject/i)).toHaveValue("");
    expect(screen.getByLabelText(/Message to Guest/i)).toHaveValue("");

    // Verify exact POST URL, method, and JSON body
    const postCall = fetchSpy.mock.calls.find(
      ([u, init]) => String(u).includes("/guest-communications") && init?.method === "POST"
    );
    expect(postCall).toBeTruthy();
    const [postUrl, postInit] = postCall;
    expect(String(postUrl)).toContain("/api/v1/staff/complaints/cmp-1/guest-communications");
    expect(postInit.method).toBe("POST");
    const sentBody = JSON.parse(postInit.body);
    expect(sentBody.subject).toBe("Follow-up on AC repair");
    expect(sentBody.bodyText).toBe("The compressor bracket has been secured and tested.");
    expect(typeof sentBody.clientRequestId).toBe("string");
    expect(sentBody.clientRequestId.length).toBeGreaterThanOrEqual(4);

    unmount();

    // Front Desk can also view and send
    vi.restoreAllMocks();
    const fdSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/messages")) return Promise.resolve(emptyMessagesResponse());
      if (url.endsWith("/guest-communications") && init?.method === "POST") {
        return Promise.resolve(mockJsonResponse({ data: newComm, duplicate: true }, 200));
      }
      if (fdSpy.mock.calls.filter(([u]) => !String(u).includes("/messages")).length === 1) {
        return Promise.resolve(mockJsonResponse({ data: initial }));
      }
      return Promise.resolve(mockJsonResponse({ data: refreshed }));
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

    await openGuestEmailTab(user);
    expect(await screen.findByText("Inspection scheduled for 3 PM")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Email Subject/i), "Front Desk check-in");
    await user.type(
      screen.getByLabelText(/Message to Guest/i),
      "Checking in to confirm your room is quiet tonight."
    );
    await user.click(screen.getByRole("button", { name: "Send Guest Email" }));

    expect(
      await screen.findByText("Guest communication was already queued for this request.")
    ).toBeInTheDocument();
    expect(
      fdSpy.mock.calls.filter(([u]) => !String(u).includes("/messages"))
    ).toHaveLength(3);
  });

  it("never renders guest communication history, composer, or dismissal controls for DEPARTMENT users even with unexpected payload fields", async () => {
    const user = userEvent.setup();
    const unexpectedPayload = buildComplaint({
      awaitingGuestCommunication: true,
      email: "tunde@example.com",
    });

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      if (String(input).includes("/messages")) return Promise.resolve(emptyMessagesResponse());
      return Promise.resolve(mockJsonResponse({ data: unexpectedPayload }));
    });

    render(
      <StaffComplaintDetailPage
        token="dept-jwt"
        user={DEPT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("PNL-20261216-COM001");
    await user.click(screen.getByRole("button", { name: /^Messages/i }));
    expect(await screen.findByRole("dialog", { name: "Messages" })).toBeInTheDocument();
    expect(screen.queryByRole("tablist", { name: "Message sections" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Guest Email/i })).not.toBeInTheDocument();
    expect(await screen.findByText("No messages yet")).toBeInTheDocument();
    expect(screen.queryByText("Guest Communication")).not.toBeInTheDocument();
    expect(screen.queryByText("Inspection scheduled for 3 PM")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send Guest Email" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dismiss Reminder" })).not.toBeInTheDocument();
    expect(screen.queryByText("tunde@example.com")).not.toBeInTheDocument();
  });

  it("reuses the exact same clientRequestId across ambiguous retries, preserves drafts on failure, prevents duplicate clicks, and rotates ID after success", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint({ communications: [] });
    let resolvePending;
    let postCallNum = 0;
    const seenIds = [];

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      const method = init?.method || "GET";

      if (url.includes("/messages")) {
        return Promise.resolve(emptyMessagesResponse());
      }
      if (url.endsWith("/guest-communications") && method === "POST") {
        postCallNum += 1;
        seenIds.push(JSON.parse(init.body).clientRequestId);

        if (postCallNum === 1) {
          return Promise.reject(new TypeError("Network timeout"));
        }
        if (postCallNum === 2) {
          return new Promise((resolve) => {
            resolvePending = resolve;
          });
        }
        return Promise.resolve(mockJsonResponse({ data: { id: "c-2" }, duplicate: false }, 201));
      }

      return Promise.resolve(mockJsonResponse({ data: initial }));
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

    await openGuestEmailTab(user);
    const subjectInput = await screen.findByLabelText(/Email Subject/i);
    const bodyInput = screen.getByLabelText(/Message to Guest/i);

    await user.type(subjectInput, "Ambiguous retry subject");
    await user.type(bodyInput, "This message experienced a transient network error.");

    // 1. First attempt fails with network error -> draft preserved
    await user.click(screen.getByRole("button", { name: "Send Guest Email" }));
    expect(
      await screen.findByText(/We could not reach the server/i)
    ).toBeInTheDocument();
    expect(subjectInput).toHaveValue("Ambiguous retry subject");
    expect(bodyInput).toHaveValue("This message experienced a transient network error.");

    // 2. Retry same message -> rapid double-click prevented while pending
    const sendBtn = screen.getByRole("button", { name: "Send Guest Email" });
    await user.click(sendBtn);
    await user.click(sendBtn);
    expect(postCallNum).toBe(2);

    // Exact same clientRequestId reused on retry!
    expect(seenIds[1]).toBe(seenIds[0]);

    resolvePending(mockJsonResponse({ data: { id: "c-1" }, duplicate: false }, 201));
    expect(
      await screen.findByText("Guest communication queued for email delivery.")
    ).toBeInTheDocument();

    // 3. New intentional message gets a brand-new clientRequestId
    await user.type(subjectInput, "Second distinct message");
    await user.type(bodyInput, "Sending a completely new follow-up update.");
    await user.click(screen.getByRole("button", { name: "Send Guest Email" }));

    await waitFor(() => expect(postCallNum).toBe(3));
    expect(seenIds[2]).not.toBe(seenIds[0]);
  });

  it("clears composer and retries only GET (not POST) when send succeeds but detail refetch fails", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint({ communications: [] });
    const refreshed = buildComplaint({
      communications: [
        {
          id: "comm-saved",
          sentByRole: "MANAGEMENT",
          sentByLabel: "Management Desk",
          toEmail: "tunde@example.com",
          subject: "Saved guest email",
          bodyText: "Queued safely before refresh error.",
          createdAt: "2026-12-16T12:00:00.000Z",
        },
      ],
    });

    let getCount = 0;
    let postCount = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      const method = init?.method || "GET";
      if (url.includes("/messages")) {
        return Promise.resolve(emptyMessagesResponse());
      }
      if (url.endsWith("/guest-communications") && method === "POST") {
        postCount += 1;
        return Promise.resolve(
          mockJsonResponse({ data: refreshed.communications[0], duplicate: false }, 201)
        );
      }
      getCount += 1;
      if (getCount === 1) return Promise.resolve(mockJsonResponse({ data: initial }));
      if (getCount === 2) {
        return Promise.resolve(mockJsonResponse({ message: "Gateway timeout" }, 504));
      }
      return Promise.resolve(mockJsonResponse({ data: refreshed }));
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

    await openGuestEmailTab(user);
    const subjectInput = await screen.findByLabelText(/Email Subject/i);
    const bodyInput = screen.getByLabelText(/Message to Guest/i);

    await user.type(subjectInput, "Saved guest email");
    await user.type(bodyInput, "Queued safely before refresh error.");
    await user.click(screen.getByRole("button", { name: "Send Guest Email" }));

    expect(
      await screen.findByText("Saved, but could not refresh timeline.")
    ).toBeInTheDocument();
    expect(subjectInput).toHaveValue("");
    expect(bodyInput).toHaveValue("");
    expect(postCount).toBe(1);
    expect(getCount).toBe(2);

    await user.click(screen.getByRole("button", { name: "Refresh Complaint" }));
    await openGuestEmailTab(user);
    expect(await screen.findByText("Saved guest email")).toBeInTheDocument();
    expect(postCount).toBe(1);
    expect(getCount).toBe(3);
  });

  it("handles awaiting-communication dismissal with confirmation, conflict (409), 403 without logout, and success refresh", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint({ awaitingGuestCommunication: true });
    const cleared = buildComplaint({ awaitingGuestCommunication: false });
    const onLogout = vi.fn();

    let dismissCalls = 0;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/dismiss-awaiting-communication") && init?.method === "POST") {
        dismissCalls += 1;
        if (dismissCalls === 1) {
          return Promise.resolve(
            mockJsonResponse({ message: "Awaiting guest communication flag is already cleared." }, 409)
          );
        }
        if (dismissCalls === 2) {
          return Promise.resolve(mockJsonResponse({ message: "Forbidden." }, 403));
        }
        return Promise.resolve(mockJsonResponse({ data: cleared }));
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

    // 1. 409 conflict on dismissal
    await openGuestEmailTab(user);
    await user.click(await screen.findByRole("button", { name: "Dismiss Reminder" }));
    const dialog = await screen.findByRole("dialog", {
      name: /Dismiss awaiting communication reminder/i,
    });
    expect(dialog).toHaveTextContent(/does not send an email or message to the guest/i);
    await user.click(within(dialog).getByRole("button", { name: "Dismiss Reminder" }));

    expect(
      await screen.findByText("Awaiting guest communication flag is already cleared.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh Complaint" })).toBeInTheDocument();

    // Verify POST /dismiss-awaiting-communication sends no request body
    const dismissInit = fetchSpy.mock.calls.find(([u]) =>
      String(u).endsWith("/dismiss-awaiting-communication")
    )[1];
    expect(dismissInit.method).toBe("POST");
    expect(dismissInit.body).toBeUndefined();

    // 2. 403 does not log out
    await user.click(screen.getByRole("button", { name: "Dismiss Reminder" }));
    const dialog2 = await screen.findByRole("dialog", {
      name: /Dismiss awaiting communication reminder/i,
    });
    await user.click(within(dialog2).getByRole("button", { name: "Dismiss Reminder" }));
    expect(await screen.findByText("Forbidden.")).toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();

    // 3. Successful dismissal updates complaint detail and removes banner
    await user.click(screen.getByRole("button", { name: "Dismiss Reminder" }));
    const dialog3 = await screen.findByRole("dialog", {
      name: /Dismiss awaiting communication reminder/i,
    });
    await user.click(within(dialog3).getByRole("button", { name: "Dismiss Reminder" }));
    expect(
      await screen.findByText("Awaiting guest communication reminder dismissed.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dismiss Reminder" })).not.toBeInTheDocument();
  });

  it("invokes centralized logout on 401 from awaiting-communication dismissal", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint({ awaitingGuestCommunication: true });
    const onLogout = vi.fn();

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/dismiss-awaiting-communication") && init?.method === "POST") {
        return Promise.resolve(mockJsonResponse({ message: "Invalid or expired session." }, 401));
      }
      return Promise.resolve(mockJsonResponse({ data: initial }));
    });

    render(
      <StaffComplaintDetailPage
        token="expired-jwt"
        user={FRONT_DESK_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={onLogout}
      />
    );

    await openGuestEmailTab(user);
    await user.click(await screen.findByRole("button", { name: "Dismiss Reminder" }));
    const dialog = await screen.findByRole("dialog", {
      name: /Dismiss awaiting communication reminder/i,
    });
    await user.click(within(dialog).getByRole("button", { name: "Dismiss Reminder" }));

    await waitFor(() => {
      expect(onLogout).toHaveBeenCalledTimes(1);
    });
    expect(onLogout).toHaveBeenCalledWith("Your session has expired. Please sign in again.");
  });

  it("MED-1: generates a fresh clientRequestId when subject or body is edited after an ambiguous failure, and maps 400 field errors while preserving draft", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint({ communications: [] });
    const seenPayloads = [];
    let postAttempt = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/guest-communications") && init?.method === "POST") {
        postAttempt += 1;
        seenPayloads.push(JSON.parse(init.body));

        if (postAttempt === 1) {
          return Promise.resolve(mockJsonResponse({ message: "Temporary gateway error" }, 503));
        }
        if (postAttempt === 2) {
          return Promise.resolve(
            mockJsonResponse(
              {
                message: "Please correct the highlighted fields.",
                errors: { subject: "Subject contains unsupported characters." },
              },
              400
            )
          );
        }
        return Promise.resolve(
          mockJsonResponse({ data: { id: "comm-edited" }, duplicate: false }, 201)
        );
      }
      return Promise.resolve(mockJsonResponse({ data: initial }));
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

    await openGuestEmailTab(user);
    const subjectInput = await screen.findByLabelText(/Email Subject/i);
    const bodyInput = screen.getByLabelText(/Message to Guest/i);

    // Attempt 1: ambiguous 503 failure
    await user.type(subjectInput, "Original subject");
    await user.type(bodyInput, "Original guest message body.");
    await user.click(screen.getByRole("button", { name: "Send Guest Email" }));
    expect(await screen.findByText("Temporary gateway error")).toBeInTheDocument();

    // Edit subject -> MUST generate a brand-new clientRequestId on Attempt 2
    await user.clear(subjectInput);
    await user.type(subjectInput, "Edited subject line");
    await user.click(screen.getByRole("button", { name: "Send Guest Email" }));

    // Backend 400 maps field error and preserves edited draft
    expect(
      await screen.findByText("Subject contains unsupported characters.")
    ).toBeInTheDocument();
    expect(subjectInput).toHaveValue("Edited subject line");
    expect(bodyInput).toHaveValue("Original guest message body.");
    expect(seenPayloads[1].clientRequestId).not.toBe(seenPayloads[0].clientRequestId);

    // Edit body -> MUST generate another fresh clientRequestId on Attempt 3
    await user.clear(bodyInput);
    await user.type(bodyInput, "Edited guest message body text.");
    await user.click(screen.getByRole("button", { name: "Send Guest Email" }));

    expect(
      await screen.findByText("Guest communication queued for email delivery.")
    ).toBeInTheDocument();
    expect(seenPayloads[2].clientRequestId).not.toBe(seenPayloads[1].clientRequestId);
    expect(seenPayloads[2].clientRequestId).not.toBe(seenPayloads[0].clientRequestId);
  });

  it("blocks sending guest communications and hides recipient emails in history on anonymised complaints", async () => {
    const user = userEvent.setup();
    const anonymised = buildComplaint({
      status: "CLOSED",
      guestName: null,
      email: null,
      phone: null,
      roomNumber: null,
      block: null,
      anonymisedAt: "2026-12-01T00:00:00.000Z",
      awaitingGuestCommunication: false,
    });

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      if (String(input).includes("/messages")) return Promise.resolve(emptyMessagesResponse());
      return Promise.resolve(mockJsonResponse({ data: anonymised }));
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

    await openGuestEmailTab(user);
    expect(await screen.findByText("Guest communication unavailable")).toBeInTheDocument();
    expect(
      screen.getByText(/Guest email is unavailable because this complaint has been anonymised/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send Guest Email" })).not.toBeInTheDocument();
    expect(screen.queryByText(/tunde@example\.com/i)).not.toBeInTheDocument();
  });

  it("does not leak communication drafts or stale send results when switching complaint IDs", async () => {
    const user = userEvent.setup();
    const complaintA = buildComplaint({
      id: "cmp-A",
      reference: "PNL-20261216-AAA001",
      subject: "Complaint A",
      communications: [],
    });
    const complaintB = buildComplaint({
      id: "cmp-B",
      reference: "PNL-20261216-BBB002",
      subject: "Complaint B",
      communications: [],
    });

    let resolveSendA;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/cmp-A/guest-communications") && init?.method === "POST") {
        return new Promise((resolve) => {
          resolveSendA = resolve;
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
    await openGuestEmailTab(user);
    await user.type(screen.getByLabelText(/Email Subject/i), "Draft for A");
    await user.type(screen.getByLabelText(/Message to Guest/i), "Message belonging only to A.");
    await user.click(screen.getByRole("button", { name: "Send Guest Email" }));

    await waitFor(() => expect(typeof resolveSendA).toBe("function"));

    // Switch to complaint B while A's send is still pending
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
    await openGuestEmailTab(user);
    // Draft from A must NOT leak into B
    expect(screen.getByLabelText(/Email Subject/i)).toHaveValue("");
    expect(screen.getByLabelText(/Message to Guest/i)).toHaveValue("");

    // Resolve A's stale send -> must NOT overwrite B or display A's success banner
    resolveSendA(mockJsonResponse({ data: { id: "c-a" }, duplicate: false }, 201));
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("Complaint B")).toBeInTheDocument();
    expect(
      screen.queryByText("Guest communication queued for email delivery.")
    ).not.toBeInTheDocument();
  });

  it("Floating chat: preserves Guest Email drafts across tab switches, uses blue follow-up indicator, keeps lazy activation, and closes nested ConfirmDialog before drawer on Escape", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint({ awaitingGuestCommunication: true });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      if (String(input).includes("/messages")) return Promise.resolve(emptyMessagesResponse());
      return Promise.resolve(mockJsonResponse({ data: initial }));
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

    const launcher = await screen.findByRole("button", { name: /^Messages/i });
    expect(screen.queryByRole("dialog", { name: "Messages" })).not.toBeInTheDocument();
    // Follow-up indicator dot on launcher uses external blue token
    const launcherDot = launcher.querySelector('span[aria-hidden="true"]');
    expect(launcherDot).toHaveClass("bg-[var(--staff-external-border-accent)]");
    // Lazy activation: zero GET /messages while drawer is closed
    expect(fetchSpy.mock.calls.filter(([u]) => String(u).includes("/messages"))).toHaveLength(0);

    // Open drawer -> loads Internal Conversation immediately
    await user.click(launcher);
    expect(await screen.findByRole("dialog", { name: "Messages" })).toBeInTheDocument();
    expect(await screen.findByText("No messages yet")).toBeInTheDocument();
    expect(fetchSpy.mock.calls.filter(([u]) => String(u).includes("/messages"))).toHaveLength(1);

    const guestTab = screen.getByRole("tab", { name: /Guest Email/i });
    // Follow-up indicator dot uses external blue token (never --brand-brass)
    const followUpDot = guestTab.querySelector('span[aria-hidden="true"]');
    expect(followUpDot).toHaveClass("bg-[var(--staff-external-border-accent)]");
    expect(followUpDot).not.toHaveClass("bg-[var(--brand-brass)]");

    // Switch to Guest Email, enter draft, switch to Internal, return -> draft preserved
    await user.click(guestTab);
    await user.type(screen.getByLabelText(/Email Subject/i), "Preserved subject");
    await user.type(screen.getByLabelText(/Message to Guest/i), "Preserved body text.");

    await user.click(screen.getByRole("tab", { name: /Internal Conversation/i }));
    await user.click(guestTab);
    expect(screen.getByLabelText(/Email Subject/i)).toHaveValue("Preserved subject");
    expect(screen.getByLabelText(/Message to Guest/i)).toHaveValue("Preserved body text.");

    // Open nested Dismiss Reminder ConfirmDialog -> first Escape closes ONLY ConfirmDialog
    await user.click(screen.getByRole("button", { name: "Dismiss Reminder" }));
    expect(
      await screen.findByRole("dialog", { name: /Dismiss awaiting communication reminder/i })
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: /Dismiss awaiting communication reminder/i })
      ).not.toBeInTheDocument()
    );
    expect(screen.getByRole("dialog", { name: "Messages" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Email Subject/i)).toHaveValue("Preserved subject");
    expect(screen.getByLabelText(/Message to Guest/i)).toHaveValue("Preserved body text.");

    // Second Escape closes the Messages drawer
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Messages" })).not.toBeInTheDocument()
    );
  });

  it("Floating chat mobile: uses Details | Activity tabs (no inline Messages tab), opens side chat via floating launcher, and avoids initial /messages fetch", async () => {
    const user = userEvent.setup();
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === "(max-width: 767px)" || query === "(max-width: 639px)",
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
        if (String(input).includes("/messages")) return Promise.resolve(emptyMessagesResponse());
        return Promise.resolve(mockJsonResponse({ data: buildComplaint() }));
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

      const mobileTabs = await screen.findByRole("tablist", { name: "Complaint detail sections" });
      expect(within(mobileTabs).queryByRole("tab", { name: "Messages" })).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "Messages" })).not.toBeInTheDocument();
      expect(fetchSpy.mock.calls.filter(([u]) => String(u).includes("/messages"))).toHaveLength(0);

      await user.click(screen.getByRole("button", { name: /^Messages/i }));
      expect(await screen.findByRole("dialog", { name: "Messages" })).toBeInTheDocument();
      expect(await screen.findByText("No messages yet")).toBeInTheDocument();
      expect(fetchSpy.mock.calls.filter(([u]) => String(u).includes("/messages"))).toHaveLength(1);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
