import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render as rtlRender, screen, waitFor, within } from "@testing-library/react";
import { ToastProvider } from "../components/toast/index.js";

const render = (ui, options) => rtlRender(ui, { wrapper: ToastProvider, ...options });
import userEvent from "@testing-library/user-event";
import App from "../StaffApp.jsx";
import { StaffNotificationsPage } from "../pages/StaffNotificationsPage.jsx";

const MGMT_USER = {
  id: "u-mgmt",
  email: "management@peniel.example",
  role: "MANAGEMENT",
  departmentKey: null,
  displayName: "Management Desk",
  isActive: true,
  mustChangePassword: false,
};

const FRONT_DESK_USER = {
  id: "u-fd",
  email: "frontdesk@peniel.example",
  role: "FRONT_DESK",
  departmentKey: null,
  displayName: "Front Desk",
  isActive: true,
  mustChangePassword: false,
};

const DEPT_USER = {
  id: "u-dept",
  email: "facility@peniel.example",
  role: "DEPARTMENT",
  departmentKey: "FACILITY",
  displayName: "Facility Department",
  isActive: true,
  mustChangePassword: false,
};

const SAMPLE_STATS = {
  total: 25,
  pending: 3,
  pendingImmediate: 1,
  pendingScheduledRetry: 2,
  processing: 1,
  sent: 18,
  failed: 3,
  failedRetryable: 2,
  failedInvalidContext: 1,
  byStatus: { PENDING: 3, PROCESSING: 1, SENT: 18, FAILED: 3 },
};

const NOTIF_RETRYABLE_ID = "11111111-1111-4111-8111-111111111111";
const NOTIF_BLOCKED_ID = "22222222-2222-4222-8222-222222222222";
const NOTIF_ANON_BRACKET_ID = "33333333-3333-4333-8333-333333333333";

const SAMPLE_ITEMS = [
  {
    id: NOTIF_RETRYABLE_ID,
    type: "GUEST_CONFIRMATION",
    status: "FAILED",
    recipient: "guest@example.com",
    ccCount: 0,
    attempts: 3,
    manualRetryCount: 0,
    createdAt: "2026-12-16T08:00:00.000Z",
    lastAttemptAt: null,
    nextAttemptAt: null,
    sentAt: null,
    errorCode: "RESEND_429",
    isScheduledForRetry: false,
    canManualRetry: true,
    complaintId: "cmp-101",
    complaintReference: "PNL-20261216-AAA101",
    feedbackId: null,
    feedbackReference: null,
  },
  {
    id: NOTIF_BLOCKED_ID,
    type: "GUEST_CUSTOM_MESSAGE",
    status: "FAILED",
    recipient: "anonymised@redacted.invalid",
    ccCount: 0,
    attempts: 1,
    manualRetryCount: 0,
    createdAt: "2026-12-15T10:00:00.000Z",
    lastAttemptAt: null,
    nextAttemptAt: null,
    sentAt: null,
    errorCode: "COMPLAINT_ANONYMISED",
    isScheduledForRetry: false,
    canManualRetry: false,
    complaintId: "cmp-202",
    complaintReference: "PNL-20261215-BBB202",
    feedbackId: null,
    feedbackReference: null,
  },
];

const SAMPLE_DETAIL_RETRYABLE = {
  ...SAMPLE_ITEMS[0],
  ccRecipients: [],
  errorSummary: "Email provider rate limit exceeded; delivery can be retried.",
  providerMessageId: null,
  updatedAt: "2026-12-16T08:15:00.000Z",
  complaintStatus: "IN_PROGRESS",
  feedbackStatus: null,
  // Unexpected sensitive fields defensively injected — must NEVER render
  payload: { trackingUrl: "https://peniel.example/track?token=SECRET_TOKEN_123" },
  dedupeKey: "secret-dedupe-key",
  trackingToken: "SECRET_TOKEN_123",
};

const SAMPLE_DETAIL_AFTER_RETRY = {
  ...SAMPLE_DETAIL_RETRYABLE,
  status: "PENDING",
  manualRetryCount: 1,
  canManualRetry: false,
  isScheduledForRetry: false,
};

function mockJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function installMemoryLocalStorage() {
  const store = new Map();
  const memoryStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
  Object.defineProperty(window, "localStorage", {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
  return memoryStorage;
}

describe("Phase 9C-6 — Management Notification Operations UI", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    installMemoryLocalStorage();
    window.history.replaceState({}, "", "/notifications");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/");
  });

  it("denies FRONT_DESK and DEPARTMENT access and triggers zero notification API calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const { rerender } = render(
      <StaffNotificationsPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    expect(screen.getByText("Management access required")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    rerender(
      <StaffNotificationsPage
        token="dept-jwt"
        user={DEPT_USER}
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    expect(screen.getByText("Management access required")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("blocks direct /notifications/:id deep-link for FRONT_DESK and DEPARTMENT with zero notification API calls", async () => {
    for (const unauthUser of [FRONT_DESK_USER, DEPT_USER]) {
      window.localStorage.setItem("peniel_staff_token", `${unauthUser.role}-jwt`);
      window.history.replaceState({}, "", `/notifications/${NOTIF_RETRYABLE_ID}`);

      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
        const url = String(input);
        if (url.includes("/api/v1/complaints/categories")) {
          return Promise.resolve(mockJsonResponse({ data: [] }));
        }
        if (url.includes("/api/v1/auth/me")) {
          return Promise.resolve(mockJsonResponse({ data: unauthUser }));
        }
        return Promise.resolve(mockJsonResponse({ data: {} }));
      });

      const { unmount } = render(<App />);
      expect(await screen.findByText("Management access required")).toBeInTheDocument();
      expect(
        fetchSpy.mock.calls.some(([u]) => String(u).includes("/api/v1/staff/notifications"))
      ).toBe(false);

      unmount();
      fetchSpy.mockRestore();
    }
  });

  it("renders statistics, directory with filters/pagination, loading/empty/error states, and navigates to /notifications/:id without exposing sensitive fields", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "mgmt-jwt");
    window.history.replaceState({}, "", "/notifications");

    let listCall = 0;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/v1/complaints/categories")) {
        return Promise.resolve(mockJsonResponse({ data: [] }));
      }
      if (url.includes("/api/v1/auth/me")) {
        return Promise.resolve(mockJsonResponse({ data: MGMT_USER }));
      }
      if (url.includes("/api/v1/staff/notifications/stats")) {
        return Promise.resolve(mockJsonResponse({ data: SAMPLE_STATS }));
      }
      if (url.includes(`/api/v1/staff/notifications/${NOTIF_RETRYABLE_ID}`)) {
        return Promise.resolve(mockJsonResponse({ data: SAMPLE_DETAIL_RETRYABLE }));
      }
      if (url.includes("/api/v1/staff/notifications")) {
        listCall += 1;
        if (listCall === 1) {
          return Promise.resolve(mockJsonResponse({ message: "Database error." }, 503));
        }
        if (url.includes("status=SENT")) {
          return Promise.resolve(
            mockJsonResponse({
              data: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 } },
            })
          );
        }
        return Promise.resolve(
          mockJsonResponse({
            data: {
              items: SAMPLE_ITEMS,
              pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
            },
          })
        );
      }
      return Promise.resolve(mockJsonResponse({ data: {} }));
    });

    render(<App />);

    // Stats rendered from backend response
    const statsRegion = await screen.findByLabelText("Notification delivery statistics");
    expect(within(statsRegion).getByText("25")).toBeInTheDocument();
    expect(within(statsRegion).getByText("18")).toBeInTheDocument();
    expect(within(statsRegion).getByText(/2 retryable/i)).toBeInTheDocument();

    // Error state + Retry recovery
    expect(await screen.findByText("Database error.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findAllByText("Guest Confirmation")).not.toHaveLength(0);
    expect(screen.getAllByText("Anonymised Guest")).not.toHaveLength(0);

    // Filter to SENT via status pill -> empty state
    const statusPills = screen.getByRole("group", { name: "Filter by status" });
    await user.click(within(statusPills).getByRole("button", { name: "Sent" }));
    expect(await screen.findByText("No notifications found")).toBeInTheDocument();
    expect(
      fetchSpy.mock.calls.some(([u]) => String(u).includes("status=SENT"))
    ).toBe(true);

    // Clear filters -> items restored
    await user.click(screen.getAllByRole("button", { name: "Clear Filters" })[0]);
    const itemButtons = await screen.findAllByRole("button", { name: /Guest Confirmation/i });
    await user.click(itemButtons[0]);

    await waitFor(() => {
      expect(window.location.pathname).toBe(`/notifications/${NOTIF_RETRYABLE_ID}`);
    });
    expect(
      await screen.findByText("Email provider rate limit exceeded; delivery can be retried.")
    ).toBeInTheDocument();
    // Last Attempt intentionally omitted when null
    expect(screen.queryByText("Last Attempt")).not.toBeInTheDocument();
    // Sensitive payload / tracking token / URL / dedupeKey must NEVER render
    expect(screen.queryByText(/SECRET_TOKEN_123/)).not.toBeInTheDocument();
    expect(screen.queryByText(/secret-dedupe-key/)).not.toBeInTheDocument();
  });

  it("handles manual retry with confirmation, no request body, duplicate prevention, non-retryable state, 409 refresh, 403/404, and 401 logout", async () => {
    const user = userEvent.setup();
    const onLogout = vi.fn();

    let retryCount = 0;
    let resolvePendingRetry;
    let detailGets = 0;

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith(`/${NOTIF_RETRYABLE_ID}/retry`) && init?.method === "POST") {
        retryCount += 1;
        if (retryCount === 1) {
          return new Promise((resolve) => {
            resolvePendingRetry = resolve;
          });
        }
        if (retryCount === 2) {
          return Promise.resolve(
            mockJsonResponse({ message: "Notification is already queued for delivery." }, 409)
          );
        }
        if (retryCount === 3) {
          return Promise.resolve(mockJsonResponse({ message: "Forbidden." }, 403));
        }
        return Promise.resolve(mockJsonResponse({ message: "Session expired." }, 401));
      }

      if (url.endsWith(`/${NOTIF_RETRYABLE_ID}`)) {
        detailGets += 1;
        return Promise.resolve(mockJsonResponse({ data: SAMPLE_DETAIL_RETRYABLE }));
      }
      if (url.endsWith(`/${NOTIF_BLOCKED_ID}`)) {
        return Promise.resolve(
          mockJsonResponse({
            data: {
              ...SAMPLE_ITEMS[1],
              ccRecipients: [],
              errorSummary: "Notification was cancelled because the associated complaint has been anonymised.",
            },
          })
        );
      }
      return Promise.resolve(mockJsonResponse({ data: {} }));
    });

    const { rerender } = render(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId={NOTIF_RETRYABLE_ID}
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={onLogout}
      />
    );

    // 1. Retry button shown when canManualRetry === true; duplicate confirm clicks prevented
    await user.click(await screen.findByRole("button", { name: "Retry Notification" }));
    const dialog1 = await screen.findByRole("dialog");
    const confirm1 = within(dialog1).getByRole("button", { name: "Confirm Retry" });
    await user.click(confirm1);
    await user.click(confirm1);
    expect(retryCount).toBe(1);

    // Verify POST /retry has NO request body
    const retryCall = fetchSpy.mock.calls.find(([u]) => String(u).endsWith("/retry"));
    expect(retryCall[1].method).toBe("POST");
    expect(retryCall[1].body).toBeUndefined();

    // Resolve retry -> updates detail to PENDING and disables further retry
    resolvePendingRetry(mockJsonResponse({ data: SAMPLE_DETAIL_AFTER_RETRY }));
    expect(await screen.findByText(/Manual retry scheduled/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry Notification" })).not.toBeInTheDocument();
    expect(screen.getByText("Manual retry unavailable")).toBeInTheDocument();

    // 2. Non-retryable notification (canManualRetry: false) hides retry button
    rerender(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId={NOTIF_BLOCKED_ID}
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={onLogout}
      />
    );
    expect(await screen.findByText("Manual retry unavailable")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry Notification" })).not.toBeInTheDocument();

    // 3. Switch back to retryable -> test 409 conflict (triggers automatic detail refresh), 403, and 401 logout
    rerender(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId={NOTIF_RETRYABLE_ID}
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={onLogout}
      />
    );

    const getsBefore409 = detailGets;
    await user.click(await screen.findByRole("button", { name: "Retry Notification" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Retry" })
    );
    expect(
      await screen.findByText("Notification is already queued for delivery.")
    ).toBeInTheDocument();
    await waitFor(() => expect(detailGets).toBeGreaterThan(getsBefore409));

    // 403 inline without logout
    await user.click(await screen.findByRole("button", { name: "Retry Notification" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Retry" })
    );
    expect(await screen.findByText("Forbidden.")).toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();

    // 401 invokes centralized logout
    await user.click(screen.getByRole("button", { name: "Retry Notification" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Retry" })
    );
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
  });

  it("prevents stale retry response from notification A from overwriting notification B on switch", async () => {
    const user = userEvent.setup();
    let resolveRetryA;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith(`/${NOTIF_RETRYABLE_ID}/retry`) && init?.method === "POST") {
        return new Promise((resolve) => {
          resolveRetryA = resolve;
        });
      }
      if (url.endsWith(`/${NOTIF_RETRYABLE_ID}`)) {
        return Promise.resolve(mockJsonResponse({ data: SAMPLE_DETAIL_RETRYABLE }));
      }
      if (url.endsWith(`/${NOTIF_BLOCKED_ID}`)) {
        return Promise.resolve(
          mockJsonResponse({
            data: {
              ...SAMPLE_ITEMS[1],
              ccRecipients: [],
              errorSummary: "Cancelled due to anonymisation.",
            },
          })
        );
      }
      return Promise.resolve(mockJsonResponse({ data: {} }));
    });

    const { rerender } = render(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId={NOTIF_RETRYABLE_ID}
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await user.click(await screen.findByRole("button", { name: "Retry Notification" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Retry" })
    );
    await waitFor(() => expect(typeof resolveRetryA).toBe("function"));

    // Switch to notification B while A's retry is pending
    rerender(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId={NOTIF_BLOCKED_ID}
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("Cancelled due to anonymisation.")).toBeInTheDocument();

    // Resolve stale retry A -> must NOT overwrite B or display A's success banner
    resolveRetryA(mockJsonResponse({ data: SAMPLE_DETAIL_AFTER_RETRY }));
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("Cancelled due to anonymisation.")).toBeInTheDocument();
    expect(screen.queryByText(/Manual retry scheduled/i)).not.toBeInTheDocument();
  });

  it("Phase 3G-2: distinguishes Retryable vs Not Retryable failed notifications, renders accessible filter region, and shows active filter chips", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/v1/staff/notifications/stats")) {
        return Promise.resolve(mockJsonResponse({ data: SAMPLE_STATS }));
      }
      return Promise.resolve(
        mockJsonResponse({
          data: {
            items: SAMPLE_ITEMS,
            pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
          },
        })
      );
    });

    render(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId=""
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("2 notifications")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Notifications directory" })).toBeInTheDocument();
    expect(screen.getAllByText("Retryable")).not.toHaveLength(0);
    expect(screen.getAllByText("Not Retryable")).not.toHaveLength(0);

    const statusPills = screen.getByRole("group", { name: "Filter by status" });
    await user.click(within(statusPills).getByRole("button", { name: "Failed" }));

    const filterRegion = screen.getByRole("region", { name: "Filter notifications" });
    expect(await within(filterRegion).findByText("Status: Failed")).toBeInTheDocument();
  });

  it("normalizes both [ANONYMISED] and anonymised@redacted.invalid (case/whitespace insensitive) to Anonymised Guest and suppresses CC recipients", async () => {
    const bracketItem = {
      ...SAMPLE_ITEMS[1],
      id: NOTIF_ANON_BRACKET_ID,
      recipient: "  [AnOnYmIsEd]  ",
      ccCount: 2,
    };
    const legacyItem = {
      ...SAMPLE_ITEMS[1],
      id: NOTIF_BLOCKED_ID,
      recipient: "  ANONYMISED@REDACTED.INVALID ",
      ccCount: 1,
    };

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/v1/staff/notifications/stats")) {
        return Promise.resolve(mockJsonResponse({ data: SAMPLE_STATS }));
      }
      if (url.endsWith(`/${NOTIF_ANON_BRACKET_ID}`)) {
        return Promise.resolve(
          mockJsonResponse({
            data: {
              ...bracketItem,
              ccRecipients: ["leaked-cc@example.com"],
              errorSummary: "Cancelled due to anonymisation.",
            },
          })
        );
      }
      if (url.endsWith(`/${NOTIF_BLOCKED_ID}`)) {
        return Promise.resolve(
          mockJsonResponse({
            data: {
              ...legacyItem,
              ccRecipients: ["leaked-cc-2@example.com"],
              errorSummary: "Cancelled due to anonymisation.",
            },
          })
        );
      }
      return Promise.resolve(
        mockJsonResponse({
          data: {
            items: [bracketItem, legacyItem],
            pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
          },
        })
      );
    });

    const { rerender } = render(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId=""
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findAllByText("Anonymised Guest")).not.toHaveLength(0);
    expect(screen.queryByText(/\[ANONYMISED\]/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/anonymised@redacted\.invalid/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/CC\)/)).not.toBeInTheDocument();

    // Detail view for [ANONYMISED] suppresses ccRecipients
    rerender(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId={NOTIF_ANON_BRACKET_ID}
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    expect(await screen.findByText("Anonymised Guest")).toBeInTheDocument();
    expect(screen.getByText("Suppressed for anonymised guest")).toBeInTheDocument();
    expect(screen.queryByText(/leaked-cc@example\.com/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\[ANONYMISED\]/i)).not.toBeInTheDocument();

    // Detail view for anonymised@redacted.invalid suppresses ccRecipients
    rerender(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId={NOTIF_BLOCKED_ID}
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    expect(await screen.findByText("Anonymised Guest")).toBeInTheDocument();
    expect(screen.getByText("Suppressed for anonymised guest")).toBeInTheDocument();
    expect(screen.queryByText(/leaked-cc-2@example\.com/)).not.toBeInTheDocument();
    expect(screen.queryByText(/anonymised@redacted\.invalid/i)).not.toBeInTheDocument();
  });

  it("supports KPI click filtering, collapsible secondary filters, inline recipient validation, active chips, and Clear Filters", async () => {
    const user = userEvent.setup();
    const listUrls = [];

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/v1/staff/notifications/stats")) {
        return Promise.resolve(mockJsonResponse({ data: SAMPLE_STATS }));
      }
      listUrls.push(url);
      return Promise.resolve(
        mockJsonResponse({
          data: {
            items: SAMPLE_ITEMS,
            pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
          },
        })
      );
    });

    render(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId=""
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const statsRegion = await screen.findByLabelText("Notification delivery statistics");

    // Clicking Failed KPI filters to FAILED
    await user.click(within(statsRegion).getByRole("button", { name: /Failed/i }));
    await waitFor(() => expect(listUrls[listUrls.length - 1]).toContain("status=FAILED"));

    // Clicking active Failed KPI again resets to All
    await user.click(within(statsRegion).getByRole("button", { name: /Failed/i }));
    await waitFor(() => expect(listUrls[listUrls.length - 1]).not.toContain("status="));

    // Clicking Pending KPI filters to PENDING; clicking Total resets to All
    await user.click(within(statsRegion).getByRole("button", { name: /Pending/i }));
    await waitFor(() => expect(listUrls[listUrls.length - 1]).toContain("status=PENDING"));
    await user.click(within(statsRegion).getByRole("button", { name: /Total/i }));
    await waitFor(() => expect(listUrls[listUrls.length - 1]).not.toContain("status="));

    // Inline recipient validation blocks malformed email without calling API
    const callsBeforeInvalid = listUrls.length;
    const recipientInput = screen.getByLabelText("Recipient Email (Exact Match)");
    await user.type(recipientInput, "not-an-email");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/valid exact email/i);
    expect(listUrls.length).toBe(callsBeforeInvalid);

    // Valid recipient trims/lowercases and sends exact-match query
    await user.clear(recipientInput);
    await user.type(recipientInput, "  Guest@Example.COM ");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(listUrls[listUrls.length - 1]).toContain("recipient=guest%40example.com")
    );

    // Open collapsible secondary filters
    await user.click(screen.getByRole("button", { name: /^Filters/i }));
    await user.selectOptions(
      screen.getByLabelText("Filter by notification type"),
      "GUEST_CONFIRMATION"
    );
    await user.type(screen.getByLabelText("From Date"), "2026-12-01");
    await user.type(screen.getByLabelText("To Date"), "2026-12-16");
    await user.selectOptions(screen.getByLabelText("Notifications per page"), "10");

    await waitFor(() => {
      const last = listUrls[listUrls.length - 1];
      expect(last).toContain("type=GUEST_CONFIRMATION");
      expect(last).toContain("createdFrom=2026-12-01");
      expect(last).toContain("createdTo=2026-12-16");
      expect(last).toContain("pageSize=10");
    });

    const filterRegion = screen.getByRole("region", { name: "Filter notifications" });
    expect(within(filterRegion).getByText("Type: Guest Confirmation")).toBeInTheDocument();
    expect(within(filterRegion).getByText("Rows: 10")).toBeInTheDocument();

    // Clear Filters resets everything including pageSize back to 20
    await user.click(screen.getByRole("button", { name: "Clear Filters" }));
    await waitFor(() => {
      const last = listUrls[listUrls.length - 1];
      expect(last).toContain("pageSize=20");
      expect(last).not.toContain("type=");
      expect(last).not.toContain("recipient=");
      expect(last).not.toContain("createdFrom=");
    });
  });

  it("prevents previous-record flash and ignores stale detail responses when switching notification IDs", async () => {
    let resolveA;
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith(`/${NOTIF_RETRYABLE_ID}`)) {
        return new Promise((resolve) => {
          resolveA = resolve;
        });
      }
      if (url.endsWith(`/${NOTIF_BLOCKED_ID}`)) {
        return Promise.resolve(
          mockJsonResponse({
            data: {
              ...SAMPLE_ITEMS[1],
              ccRecipients: [],
              errorSummary: "Detail B authoritative summary.",
            },
          })
        );
      }
      return Promise.resolve(mockJsonResponse({ data: {} }));
    });

    const { rerender } = render(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId={NOTIF_RETRYABLE_ID}
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(screen.getByLabelText("Loading notification details")).toBeInTheDocument();

    // Switch to B while A is still pending
    rerender(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId={NOTIF_BLOCKED_ID}
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("Detail B authoritative summary.")).toBeInTheDocument();

    // Late resolution of A must NOT overwrite B
    await act(async () => {
      resolveA(mockJsonResponse({ data: SAMPLE_DETAIL_RETRYABLE }));
    });
    expect(screen.getByText("Detail B authoritative summary.")).toBeInTheDocument();
    expect(
      screen.queryByText("Email provider rate limit exceeded; delivery can be retried.")
    ).not.toBeInTheDocument();

    // Switching to another ID clears B immediately (zero flash of previous record)
    let resolveC;
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(
      () => new Promise((resolve) => { resolveC = resolve; })
    );
    rerender(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId={NOTIF_ANON_BRACKET_ID}
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    expect(screen.getByLabelText("Loading notification details")).toBeInTheDocument();
    expect(screen.queryByText("Detail B authoritative summary.")).not.toBeInTheDocument();
    await act(async () => {
      resolveC(mockJsonResponse({ data: { ...SAMPLE_ITEMS[1], id: NOTIF_ANON_BRACKET_ID } }));
    });
  });

  it("discards stale out-of-order list responses when filters change rapidly", async () => {
    const user = userEvent.setup();
    let resolveFirstList;
    let firstList = true;

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/v1/staff/notifications/stats")) {
        return Promise.resolve(mockJsonResponse({ data: SAMPLE_STATS }));
      }
      if (firstList) {
        firstList = false;
        return new Promise((resolve) => {
          resolveFirstList = resolve;
        });
      }
      return Promise.resolve(
        mockJsonResponse({
          data: {
            items: [SAMPLE_ITEMS[1]],
            pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
          },
        })
      );
    });

    render(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId=""
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    // Filter while first list request is still pending (must NOT be locked out)
    const statusPills = screen.getByRole("group", { name: "Filter by status" });
    await user.click(within(statusPills).getByRole("button", { name: "Failed" }));
    expect(await screen.findAllByText("Guest Custom Message")).not.toHaveLength(0);

    // Resolve stale first response -> must NOT overwrite second filter's results
    await act(async () => {
      resolveFirstList(
        mockJsonResponse({
          data: {
            items: [SAMPLE_ITEMS[0]],
            pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
          },
        })
      );
    });

    expect(screen.queryByText("Guest Confirmation")).not.toBeInTheDocument();
    expect(screen.getAllByText("Guest Custom Message")).not.toHaveLength(0);
  });

  it("invalidates pending stats, list, and detail requests safely on unmount", async () => {
    let resolveStats;
    let resolveList;
    let resolveDetail;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/v1/staff/notifications/stats")) {
        return new Promise((resolve) => { resolveStats = resolve; });
      }
      if (url.endsWith(`/${NOTIF_RETRYABLE_ID}`)) {
        return new Promise((resolve) => { resolveDetail = resolve; });
      }
      return new Promise((resolve) => { resolveList = resolve; });
    });

    const dirView = render(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId=""
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    dirView.unmount();

    const detailView = render(
      <StaffNotificationsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedNotificationId={NOTIF_RETRYABLE_ID}
        onSelectNotification={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    detailView.unmount();

    await act(async () => {
      resolveStats?.(mockJsonResponse({ data: SAMPLE_STATS }));
      resolveList?.(
        mockJsonResponse({
          data: { items: SAMPLE_ITEMS, pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 } },
        })
      );
      resolveDetail?.(mockJsonResponse({ data: SAMPLE_DETAIL_RETRYABLE }));
    });

    expect(errorSpy).not.toHaveBeenCalled();
  });
});
