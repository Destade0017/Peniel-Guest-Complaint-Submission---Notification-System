import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render as rtlRender, renderHook, screen, waitFor, within } from "@testing-library/react";
import { ToastProvider } from "../components/toast/index.js";

const render = (ui, options) => rtlRender(ui, { wrapper: ToastProvider, ...options });
import userEvent from "@testing-library/user-event";
import {
  fetchStaffComplaintMessages,
  sendStaffComplaintMessage,
} from "../api/staffComplaintMessages.js";
import {
  MESSAGE_POLL_INTERVAL_MS,
  useComplaintMessages,
} from "../hooks/useComplaintMessages.js";
import { StaffComplaintDetailPage } from "../pages/StaffComplaintDetailPage.jsx";
import { ComplaintMessagesWorkspace } from "../components/complaints/ComplaintMessagesWorkspace.jsx";
import { ComplaintGuestCommunicationPanel } from "../components/complaints/ComplaintGuestCommunicationPanel.jsx";

const MGMT_USER = {
  id: "u-mgmt",
  email: "management@peniel.example",
  role: "MANAGEMENT",
  departmentKey: null,
  displayName: "Management Desk",
};

const DEPT_USER = {
  id: "u-dept",
  email: "facility@peniel.example",
  role: "DEPARTMENT",
  departmentKey: "FACILITY",
  displayName: "Facility Team",
};

function buildComplaint(overrides = {}) {
  return {
    id: "cmp-1",
    reference: "PEN-20261221-MSG001",
    guestName: "Ada Guest",
    roomNumber: "E-201",
    block: "ELIM",
    phone: "+2348011122233",
    email: "ada@example.com",
    category: "MAINTENANCE_FACILITIES",
    categoryLabel: "Maintenance & Facilities",
    departmentKey: "FACILITY",
    subject: "Bathroom tap dripping",
    description: "Tap in bathroom drips continuously.",
    status: "IN_PROGRESS",
    awaitingGuestCommunication: false,
    anonymisedAt: null,
    version: 2,
    createdAt: "2026-12-21T08:00:00.000Z",
    updatedAt: "2026-12-21T09:00:00.000Z",
    updates: [],
    resolutions: [],
    statusHistory: [],
    assignments: [],
    communications: [],
    ...overrides,
  };
}

function buildMessage(overrides = {}) {
  return {
    id: "m-1",
    complaintId: "cmp-1",
    assignmentId: "asg-1",
    authorRole: "MANAGEMENT",
    authorDepartmentKey: null,
    authorLabel: "Management Desk",
    body: "Hello team",
    createdAt: "2026-12-21T10:00:00.000Z",
    isOwnAccount: false,
    ...overrides,
  };
}

function mockJson(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function messagesPage(data = [], pageInfo = {}, permissions = {}) {
  return mockJson({
    data,
    pageInfo: {
      hasMore: false,
      nextCursor: null,
      prevCursor: null,
      limit: 50,
      ...pageInfo,
    },
    permissions: {
      canPost: true,
      readOnlyReason: null,
      ...permissions,
    },
  });
}

describe("Phase S4C — Internal Conversation API & Workspace Integration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("API helpers send exact URLs, query parameters, body, no-store cache, and abort signal", async () => {
    const controller = new AbortController();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(messagesPage([buildMessage()], { nextCursor: "cur-1" }))
      .mockResolvedValueOnce(mockJson({ data: buildMessage({ id: "m-2" }), duplicate: true }, 200));

    const getRes = await fetchStaffComplaintMessages("jwt-1", "cmp/special", {
      after: "cur+a",
      limit: 25,
      signal: controller.signal,
    });
    expect(getRes.data).toHaveLength(1);
    expect(getRes.pageInfo.nextCursor).toBe("cur-1");

    const [getUrl, getInit] = fetchSpy.mock.calls[0];
    expect(String(getUrl)).toContain(
      "/api/v1/staff/complaints/cmp%2Fspecial/messages?after=cur%2Ba&limit=25"
    );
    expect(getInit.method).toBe("GET");
    expect(getInit.cache).toBe("no-store");
    expect(getInit.signal).toBe(controller.signal);

    const postRes = await sendStaffComplaintMessage("jwt-1", "cmp-1", {
      body: "Checking now",
      clientRequestId: "msg-abc-123",
      signal: controller.signal,
    });
    expect(postRes.duplicate).toBe(true);
    expect(postRes.message.id).toBe("m-2");

    const [postUrl, postInit] = fetchSpy.mock.calls[1];
    expect(String(postUrl)).toContain("/api/v1/staff/complaints/cmp-1/messages");
    expect(postInit.method).toBe("POST");
    expect(postInit.cache).toBe("no-store");
    expect(JSON.parse(postInit.body)).toEqual({
      body: "Checking now",
      clientRequestId: "msg-abc-123",
    });
  });

  it("loads initial history chronologically, supports older pagination with deduplication, and sends server-confirmed messages with idempotent retries", async () => {
    const user = userEvent.setup();
    const m1 = buildMessage({
      id: "m-1",
      body: "Earlier message",
      createdAt: "2026-12-20T09:00:00.000Z",
    });
    const m2 = buildMessage({
      id: "m-2",
      authorRole: "DEPARTMENT",
      authorDepartmentKey: "FACILITY",
      authorLabel: "Facility Team",
      body: "Recent incoming message",
      createdAt: "2026-12-21T10:00:00.000Z",
      isOwnAccount: false,
    });
    const m3 = buildMessage({
      id: "m-3",
      body: "Confirmed outgoing message",
      createdAt: "2026-12-21T10:05:00.000Z",
      isOwnAccount: true,
    });

    const sentPayloads = [];
    let postAttempt = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/messages") && init?.method === "POST") {
        postAttempt += 1;
        sentPayloads.push(JSON.parse(init.body));
        if (postAttempt === 1) {
          return Promise.reject(new TypeError("Network offline"));
        }
        if (postAttempt === 2) {
          return Promise.resolve(mockJson({ data: m3, duplicate: false }, 201));
        }
        return Promise.resolve(
          mockJson(
            { data: buildMessage({ id: "m-4", body: "Second message", isOwnAccount: true }), duplicate: true },
            200
          )
        );
      }
      if (url.includes("/messages?before=prev-1")) {
        // Include m2 intentionally to verify deduplication on prepend
        return Promise.resolve(messagesPage([m1, m2], { hasMore: false, prevCursor: null }));
      }
      if (url.includes("/messages")) {
        return Promise.resolve(
          messagesPage([m2], { hasMore: true, prevCursor: "prev-1", nextCursor: "next-2" })
        );
      }
      return Promise.resolve(mockJson({ data: buildComplaint() }));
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
    await user.click(launcher);
    const drawer = await screen.findByRole("dialog", { name: "Messages" });
    expect(within(drawer).getByText("PEN-20261221-MSG001")).toBeInTheDocument();
    expect(within(drawer).getByRole("button", { name: "Close messages" })).toBeInTheDocument();
    expect(await screen.findByText("Recent incoming message")).toBeInTheDocument();
    expect(screen.getByText("Facility Team")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Status notifications" }).querySelectorAll("[data-toast-variant]")
    ).toHaveLength(0);

    // Load earlier history via before cursor (deduplicated)
    await user.click(screen.getByRole("button", { name: "Load earlier messages" }));
    expect(await screen.findByText("Earlier message")).toBeInTheDocument();
    expect(screen.getAllByText("Recent incoming message")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Load earlier messages" })).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Status notifications" }).querySelectorAll("[data-toast-variant]")
    ).toHaveLength(0);

    // First send fails with network error -> draft kept, no optimistic phantom message
    const composer = screen.getByLabelText("Internal message");
    await user.type(composer, "  Confirmed outgoing message  ");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText(/Your draft is saved/i)).toBeInTheDocument();
    expect(composer).toHaveValue("  Confirmed outgoing message  ");
    const messageList = screen.getByLabelText("Internal conversation messages");
    expect(within(messageList).queryByText("Confirmed outgoing message")).not.toBeInTheDocument();
    expect(screen.queryByText("Internal message sent.")).not.toBeInTheDocument();

    // Retry same normalized body -> reuses exact clientRequestId
    await user.click(screen.getByRole("button", { name: "Send message" }));
    expect(await within(messageList).findByText("Confirmed outgoing message")).toBeInTheDocument();
    expect(await screen.findByText("Internal message sent.")).toBeInTheDocument();
    expect(composer).toHaveValue("");
    expect(sentPayloads[1].clientRequestId).toBe(sentPayloads[0].clientRequestId);
    expect(sentPayloads[0].body).toBe("Confirmed outgoing message");

    // New message -> generates fresh clientRequestId and handles duplicate: true cleanly
    await user.type(composer, "Second message");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByText("Second message")).toBeInTheDocument();
    expect(await screen.findByText("Internal message was already recorded.")).toBeInTheDocument();
    expect(sentPayloads[2].clientRequestId).not.toBe(sentPayloads[0].clientRequestId);

    // Escape closes drawer and restores focus to floating launcher
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Messages" })).not.toBeInTheDocument()
    );
    const restoredLauncher = screen.getByRole("button", { name: /^Messages/i });
    expect(restoredLauncher).toHaveFocus();

    // Close button also closes drawer
    await user.click(restoredLauncher);
    expect(await screen.findByRole("dialog", { name: "Messages" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close messages" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Messages" })).not.toBeInTheDocument()
    );
  });

  it("shows read-only state for CLOSED Department and clears messages immediately on 404 access loss", async () => {
    const user = userEvent.setup();
    let getCount = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/messages")) {
        getCount += 1;
        if (getCount === 1) {
          return Promise.resolve(
            messagesPage(
              [buildMessage({ id: "m-closed", body: "Final period history" })],
              { nextCursor: "next-closed" },
              { canPost: false, readOnlyReason: "COMPLAINT_CLOSED" }
            )
          );
        }
        return Promise.resolve(mockJson({ message: "Complaint not found." }, 404));
      }
      return Promise.resolve(mockJson({ data: buildComplaint({ status: "CLOSED" }) }));
    });

    const { unmount } = render(
      <StaffComplaintDetailPage
        token="dept-jwt"
        user={DEPT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await user.click(await screen.findByRole("button", { name: /^Messages/i }));
    expect(await screen.findByText("Final period history")).toBeInTheDocument();
    expect(
      screen.getByText(/This complaint is closed\. Conversation history is read-only\./i)
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Internal message")).not.toBeInTheDocument();
    unmount();

    // 404 clears previously displayed messages and disables composer
    const { result, rerender } = renderHook(
      ({ active }) =>
        useComplaintMessages({
          token: "dept-jwt",
          complaintId: "cmp-404",
          active,
          onLogout: vi.fn(),
        }),
      { initialProps: { active: true } }
    );

    await waitFor(() => expect(result.current.accessLost).toBe(true));
    expect(result.current.messages).toEqual([]);
    expect(result.current.permissions.canPost).toBe(false);
    rerender({ active: false });
  });

  it("handles polling lifecycle (chained 10s timeout, visibility pause/resume, 429 backoff, tab/close cleanup) and 401/403/409 errors", async () => {
    vi.useFakeTimers();

    const m1 = buildMessage({ id: "m-1", body: "Initial msg" });
    const m2 = buildMessage({
      id: "m-2",
      body: "Polled msg",
      createdAt: "2026-12-21T10:01:00.000Z",
    });

    let callNum = 0;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (init?.method === "POST") {
        return Promise.resolve(
          mockJson(
            { message: "This clientRequestId has already been used with a different message body." },
            409
          )
        );
      }
      callNum += 1;
      if (callNum === 1) {
        return Promise.resolve(messagesPage([m1], { nextCursor: "c-1" }));
      }
      if (callNum === 2) {
        return Promise.resolve(messagesPage([m2], { nextCursor: "c-2" }));
      }
      if (callNum === 3) {
        return Promise.resolve(mockJson({ message: "Rate limited" }, 429));
      }
      return Promise.resolve(messagesPage([], { nextCursor: "c-2" }));
    });

    const onLogout = vi.fn();
    const { result, rerender, unmount } = renderHook(
      ({ active, complaintId }) =>
        useComplaintMessages({
          token: "mgmt-jwt",
          complaintId,
          active,
          onLogout,
        }),
      { initialProps: { active: false, complaintId: "cmp-poll" } }
    );

    // Closed -> zero requests
    expect(fetchSpy).not.toHaveBeenCalled();

    // Open -> initial load
    await act(async () => {
      rerender({ active: true, complaintId: "cmp-poll" });
    });
    expect(result.current.messages.map((m) => m.id)).toEqual(["m-1"]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Advance 10s -> incremental poll with after=c-1
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MESSAGE_POLL_INTERVAL_MS);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchSpy.mock.calls[1][0])).toContain("after=c-1");
    expect(result.current.messages.map((m) => m.id)).toEqual(["m-1", "m-2"]);

    // Advance 10s -> 429 triggers 30s backoff
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MESSAGE_POLL_INTERVAL_MS);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(result.current.pollError).toMatch(/Rate limited/i);

    // At +10s (still within 30s backoff) -> NO poll fired
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MESSAGE_POLL_INTERVAL_MS);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    // At +20s more (30s total) -> poll resumes cleanly
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(4);

    // Tab hidden -> polling pauses
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(4);

    // Tab visible again -> polling resumes
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MESSAGE_POLL_INTERVAL_MS);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(5);

    // Deactivate (switch to Guest Email or close) -> polling stops immediately
    await act(async () => {
      rerender({ active: false, complaintId: "cmp-poll" });
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(5);

    // 409 idempotency conflict preserves draft and shows error
    await act(async () => {
      result.current.setDraft("Conflicting text");
    });
    await act(async () => {
      await result.current.sendMessage();
    });
    expect(result.current.draft).toBe("Conflicting text");
    expect(result.current.sendError).toMatch(/different message body/i);

    unmount();
  });

  it("triggers onLogout on 401 and preserves draft on 403", async () => {
    const onLogout = vi.fn();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(messagesPage([buildMessage()], { nextCursor: "c-1" }))
      .mockResolvedValueOnce(mockJson({ message: "Forbidden." }, 403));

    const { result, unmount } = renderHook(() =>
      useComplaintMessages({
        token: "jwt-1",
        complaintId: "cmp-err",
        active: true,
        onLogout,
      })
    );

    await waitFor(() => expect(result.current.hasLoadedInitial).toBe(true));
    act(() => {
      result.current.setDraft("Keep this draft");
    });
    await act(async () => {
      await result.current.sendMessage();
    });
    expect(result.current.draft).toBe("Keep this draft");
    expect(result.current.sendError).toBe("Forbidden.");
    expect(onLogout).not.toHaveBeenCalled();
    unmount();

    // 401 on initial load triggers logout
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJson({ message: "Invalid or expired session." }, 401)
    );
    const { unmount: u2 } = renderHook(() =>
      useComplaintMessages({
        token: "expired-jwt",
        complaintId: "cmp-401",
        active: true,
        onLogout,
      })
    );
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
    expect(onLogout).toHaveBeenCalledWith("Your session has expired. Please sign in again.");
    u2();
  });

  it("Phase S4F: renders legacy unavailable copy once and omits empty footer container on access loss", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/messages")) {
        return Promise.resolve(
          messagesPage([], { nextCursor: null }, {
            canPost: false,
            readOnlyReason: "LEGACY_NO_ASSIGNMENT_PERIOD",
          })
        );
      }
      return Promise.resolve(mockJson({ data: buildComplaint({ id: "cmp-legacy", status: "IN_PROGRESS" }) }));
    });

    const { unmount } = render(
      <StaffComplaintDetailPage
        token="dept-jwt"
        user={DEPT_USER}
        complaintId="cmp-legacy"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await user.click(await screen.findByRole("button", { name: /^Messages/i }));
    await waitFor(() =>
      expect(
        screen.getAllByText(
          "Messaging is unavailable until Management assigns or reassigns this complaint."
        )
      ).toHaveLength(1)
    );
    expect(screen.getByText("No messages have been recorded for this complaint.")).toBeInTheDocument();
    unmount();

    // Access-lost omits the bottom sticky footer container completely
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/messages")) {
        return Promise.resolve(mockJson({ message: "Complaint not found." }, 404));
      }
      return Promise.resolve(mockJson({ data: buildComplaint({ id: "cmp-lost", status: "IN_PROGRESS" }) }));
    });

    render(
      <StaffComplaintDetailPage
        token="dept-jwt"
        user={DEPT_USER}
        complaintId="cmp-lost"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await user.click(await screen.findByRole("button", { name: /^Messages/i }));
    expect(await screen.findByText("Conversation unavailable")).toBeInTheDocument();
    const internalPane = screen.getByLabelText("Internal conversation messages").parentElement;
    expect(internalPane.querySelector(".shrink-0.border-t")).toBeNull();
  });
});

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("Cross-complaint conversation isolation", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("A/B/C: clears stale complaint immediately on direct cmp-1 -> cmp-2 switch while Messages is open with drafts", async () => {
    const user = userEvent.setup();
    const cmp1 = buildComplaint({
      id: "cmp-1",
      reference: "PEN-20261221-CMP001",
      subject: "Complaint One Subject",
      communications: [
        {
          id: "comm-1",
          subject: "Cmp-1 Sent Email Subject",
          bodyText: "Cmp-1 sent email body",
          toEmail: "ada1@example.com",
          sentByLabel: "Management Desk",
          sentByRole: "MANAGEMENT",
          createdAt: "2026-12-21T09:00:00.000Z",
        },
      ],
    });
    const cmp2 = buildComplaint({
      id: "cmp-2",
      reference: "PEN-20261221-CMP002",
      subject: "Complaint Two Subject",
      email: "bob2@example.com",
      communications: [
        {
          id: "comm-2",
          subject: "Cmp-2 Sent Email Subject",
          bodyText: "Cmp-2 sent email body",
          toEmail: "bob2@example.com",
          sentByLabel: "Management Desk",
          sentByRole: "MANAGEMENT",
          createdAt: "2026-12-21T10:00:00.000Z",
        },
      ],
    });

    const cmp2DetailDeferred = createDeferred();

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/complaints/cmp-1/messages")) {
        return Promise.resolve(
          messagesPage([
            buildMessage({
              id: "m-cmp1",
              complaintId: "cmp-1",
              body: "Message belonging only to cmp-1",
            }),
          ])
        );
      }
      if (url.includes("/complaints/cmp-2/messages")) {
        return Promise.resolve(
          messagesPage([
            buildMessage({
              id: "m-cmp2",
              complaintId: "cmp-2",
              body: "Message belonging only to cmp-2",
            }),
          ])
        );
      }
      if (url.includes("/complaints/cmp-2")) {
        return cmp2DetailDeferred.promise;
      }
      return Promise.resolve(mockJson({ data: cmp1 }));
    });

    const { rerender } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    // Open floating Messages drawer on cmp-1 and type drafts in both tabs
    await user.click(await screen.findByRole("button", { name: /^Messages/i }));
    expect(await screen.findByText("Message belonging only to cmp-1")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Internal message"), "Unsaved cmp-1 internal draft");

    await user.click(screen.getByRole("tab", { name: /Guest Email/i }));
    expect(await screen.findByText("Cmp-1 Sent Email Subject")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Email Subject/i), "Unsaved cmp-1 subject");
    await user.type(screen.getByLabelText(/Message to Guest/i), "Unsaved cmp-1 body");

    // Switch complaintId directly on the same StaffComplaintDetailPage instance
    rerender(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-2"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    // Must immediately show loading skeleton with zero stale cmp-1 data
    expect(screen.getByLabelText("Loading complaint details")).toBeInTheDocument();
    expect(screen.queryByText("Complaint One Subject")).not.toBeInTheDocument();

    // Resolve cmp-2 detail
    await act(async () => {
      cmp2DetailDeferred.resolve(mockJson({ data: cmp2 }));
    });

    expect(await screen.findByText("Complaint Two Subject")).toBeInTheDocument();

    // Drawer resets closed on cmp-2; opening it shows ONLY cmp-2 messages & empty drafts
    expect(screen.queryByRole("dialog", { name: "Messages" })).not.toBeInTheDocument();
    expect(screen.queryByText("Message belonging only to cmp-1")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Messages/i }));
    expect(screen.getByRole("tab", { name: /Internal Conversation/i })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(await screen.findByText("Message belonging only to cmp-2")).toBeInTheDocument();
    expect(screen.queryByText("Message belonging only to cmp-1")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Internal message")).toHaveValue("");

    // Switch to Guest Email tab: ONLY cmp-2 communication & empty drafts
    await user.click(screen.getByRole("tab", { name: /Guest Email/i }));
    expect(await screen.findByText("Cmp-2 Sent Email Subject")).toBeInTheDocument();
    expect(screen.queryByText("Cmp-1 Sent Email Subject")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Email Subject/i)).toHaveValue("");
    expect(screen.getByLabelText(/Message to Guest/i)).toHaveValue("");
  });

  it("D: discards delayed in-flight GET /messages response from cmp-1 arriving after switching to cmp-2", async () => {
    const delayedCmp1 = createDeferred();
    const cmp2Deferred = createDeferred();
    let cmp1Signal = null;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/complaints/cmp-1/messages")) {
        cmp1Signal = init?.signal || null;
        return delayedCmp1.promise;
      }
      if (url.includes("/complaints/cmp-2/messages")) {
        return cmp2Deferred.promise;
      }
      return Promise.resolve(messagesPage([]));
    });

    const { result, rerender, unmount } = renderHook(
      ({ complaintId }) =>
        useComplaintMessages({
          token: "mgmt-jwt",
          complaintId,
          active: true,
          onLogout: vi.fn(),
        }),
      { initialProps: { complaintId: "cmp-1" } }
    );

    await waitFor(() => expect(cmp1Signal).not.toBeNull());

    // Switch to cmp-2 while cmp-1 GET is still pending
    rerender({ complaintId: "cmp-2" });
    expect(cmp1Signal.aborted).toBe(true);

    // Resolve cmp-2 first
    await act(async () => {
      cmp2Deferred.resolve(
        messagesPage([
          buildMessage({
            id: "m-2-auth",
            complaintId: "cmp-2",
            body: "Cmp-2 authoritative message",
          }),
        ])
      );
    });
    await waitFor(() =>
      expect(result.current.messages.map((m) => m.body)).toEqual(["Cmp-2 authoritative message"])
    );

    // Resolve delayed cmp-1 response afterwards (simulating a late response ignoring abort)
    await act(async () => {
      delayedCmp1.resolve(
        messagesPage([
          buildMessage({
            id: "m-1-stale",
            complaintId: "cmp-1",
            body: "Stale cmp-1 delayed message",
          }),
        ])
      );
    });

    expect(result.current.messages.map((m) => m.body)).toEqual(["Cmp-2 authoritative message"]);
    expect(result.current.messages.some((m) => m.id === "m-1-stale")).toBe(false);
    unmount();
  });

  it("E: targets the active complaint ID and never reuses clientRequestId across complaints for Internal Messages or Guest Email", async () => {
    const postCalls = [];

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (init?.method === "POST" && url.includes("/messages")) {
        postCalls.push({ url, body: JSON.parse(init.body) });
        if (postCalls.length === 1) {
          return Promise.reject(new TypeError("Network offline"));
        }
        return Promise.resolve(
          mockJson({
            data: buildMessage({
              id: "m-cmp2-ok",
              complaintId: "cmp-2",
              body: "Shared retry text",
              isOwnAccount: true,
            }),
            duplicate: false,
          }, 201)
        );
      }
      return Promise.resolve(messagesPage([]));
    });

    const { result, rerender, unmount } = renderHook(
      ({ complaintId }) =>
        useComplaintMessages({
          token: "mgmt-jwt",
          complaintId,
          active: true,
          onLogout: vi.fn(),
        }),
      { initialProps: { complaintId: "cmp-1" } }
    );

    await waitFor(() => expect(result.current.hasLoadedInitial).toBe(true));
    act(() => {
      result.current.setDraft("Shared retry text");
    });
    await act(async () => {
      await result.current.sendMessage();
    });
    expect(postCalls).toHaveLength(1);
    expect(postCalls[0].url).toContain("/api/v1/staff/complaints/cmp-1/messages");

    // Switch to cmp-2 and submit the exact same text
    rerender({ complaintId: "cmp-2" });
    await waitFor(() => expect(result.current.hasLoadedInitial).toBe(true));
    expect(result.current.draft).toBe("");

    act(() => {
      result.current.setDraft("Shared retry text");
    });
    await act(async () => {
      await result.current.sendMessage();
    });

    expect(postCalls).toHaveLength(2);
    expect(postCalls[1].url).toContain("/api/v1/staff/complaints/cmp-2/messages");
    expect(postCalls[1].body.clientRequestId).not.toBe(postCalls[0].body.clientRequestId);
    unmount();
  });

  it("F: resets ComplaintMessagesWorkspace and ComplaintGuestCommunicationPanel on direct complaint prop change without parent key", async () => {
    const user = userEvent.setup();
    const cmp1 = buildComplaint({
      id: "cmp-1",
      reference: "PEN-20261221-CMP001",
      email: "guest1@example.com",
    });
    const cmp2 = buildComplaint({
      id: "cmp-2",
      reference: "PEN-20261221-CMP002",
      email: "guest2@example.com",
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(messagesPage([])));

    // 1. ComplaintMessagesWorkspace without outer key
    const { rerender: rerenderWs, unmount: unmountWs } = render(
      <ComplaintMessagesWorkspace
        token="mgmt-jwt"
        complaint={cmp1}
        userRole="MANAGEMENT"
        busyAction=""
        onLogout={vi.fn()}
        onSendGuestCommunication={vi.fn().mockResolvedValue({ ok: false })}
        onDismissAwaitingCommunication={vi.fn().mockResolvedValue({ ok: true })}
      />
    );

    await user.click(screen.getByRole("button", { name: /^Messages/i }));
    await user.click(screen.getByRole("tab", { name: /Guest Email/i }));
    await user.type(screen.getByLabelText(/Email Subject/i), "Draft for cmp-1");
    await user.type(screen.getByLabelText(/Message to Guest/i), "Body for cmp-1");

    // Rerender same unkeyed wrapper with cmp-2
    rerenderWs(
      <ComplaintMessagesWorkspace
        token="mgmt-jwt"
        complaint={cmp2}
        userRole="MANAGEMENT"
        busyAction=""
        onLogout={vi.fn()}
        onSendGuestCommunication={vi.fn().mockResolvedValue({ ok: true })}
        onDismissAwaitingCommunication={vi.fn().mockResolvedValue({ ok: true })}
      />
    );

    // Drawer resets closed on cmp-2; reopening resets tab to Internal Conversation and clears Guest Email inputs
    expect(screen.queryByRole("dialog", { name: "Messages" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Messages/i }));
    expect(screen.getByRole("tab", { name: /Internal Conversation/i })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await user.click(screen.getByRole("tab", { name: /Guest Email/i }));
    expect(screen.getByLabelText(/Email Subject/i)).toHaveValue("");
    expect(screen.getByLabelText(/Message to Guest/i)).toHaveValue("");
    unmountWs();

    // 2. ComplaintGuestCommunicationPanel with reused draftStoreRef across complaints
    const sharedDraftStoreRef = { current: null };
    const sentGuestComms = [];
    const onSendGuestComm = (targetId) => async (payload) => {
      sentGuestComms.push({ targetId, ...payload });
      return { ok: sentGuestComms.length > 1 };
    };

    const { rerender: rerenderPanel } = render(
      <ComplaintGuestCommunicationPanel
        embedded
        draftStoreRef={sharedDraftStoreRef}
        complaint={cmp1}
        userRole="MANAGEMENT"
        busyAction=""
        onSendGuestCommunication={onSendGuestComm("cmp-1")}
        onDismissAwaitingCommunication={vi.fn().mockResolvedValue({ ok: true })}
      />
    );

    await user.type(screen.getByLabelText(/Email Subject/i), "Same guest subject");
    await user.type(screen.getByLabelText(/Message to Guest/i), "Same guest body text");
    await user.click(screen.getByRole("button", { name: /Send Guest Email/i }));
    await waitFor(() => expect(sentGuestComms).toHaveLength(1));

    // Switch complaint prop while passing the EXACT same draftStoreRef
    rerenderPanel(
      <ComplaintGuestCommunicationPanel
        embedded
        draftStoreRef={sharedDraftStoreRef}
        complaint={cmp2}
        userRole="MANAGEMENT"
        busyAction=""
        onSendGuestCommunication={onSendGuestComm("cmp-2")}
        onDismissAwaitingCommunication={vi.fn().mockResolvedValue({ ok: true })}
      />
    );

    expect(screen.getByLabelText(/Email Subject/i)).toHaveValue("");
    expect(screen.getByLabelText(/Message to Guest/i)).toHaveValue("");

    await user.type(screen.getByLabelText(/Email Subject/i), "Same guest subject");
    await user.type(screen.getByLabelText(/Message to Guest/i), "Same guest body text");
    await user.click(screen.getByRole("button", { name: /Send Guest Email/i }));
    await waitFor(() => expect(sentGuestComms).toHaveLength(2));

    expect(sentGuestComms[0].targetId).toBe("cmp-1");
    expect(sentGuestComms[1].targetId).toBe("cmp-2");
    expect(sentGuestComms[1].clientRequestId).not.toBe(sentGuestComms[0].clientRequestId);
  });
});
