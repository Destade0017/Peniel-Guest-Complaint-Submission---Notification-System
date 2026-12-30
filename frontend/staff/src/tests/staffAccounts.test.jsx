import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render as rtlRender, screen, waitFor, within } from "@testing-library/react";
import { ToastProvider } from "../components/toast/index.js";

const render = (ui, options) => rtlRender(ui, { wrapper: ToastProvider, ...options });
import userEvent from "@testing-library/user-event";
import App from "../StaffApp.jsx";
import { StaffAccountsPage } from "../pages/StaffAccountsPage.jsx";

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

const SAMPLE_ACCOUNTS = [
  {
    id: "acc-1",
    email: "management@peniel.example",
    role: "MANAGEMENT",
    departmentKey: null,
    department: null,
    displayName: "Management Desk",
    isActive: true,
    mustChangePassword: false,
    isLocked: false,
    lockedUntil: null,
    lastLoginAt: "2026-12-16T08:00:00.000Z",
    passwordChangedAt: "2026-12-01T08:00:00.000Z",
    deactivatedAt: null,
    createdAt: "2026-01-10T09:00:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
    // Unexpected sensitive fields defensively injected — must NEVER render
    passwordHash: "$2b$10$SHOULD_NEVER_RENDER",
    tokenVersion: 42,
    failedLoginCount: 3,
  },
  {
    id: "acc-2",
    email: "housekeeping@peniel.example",
    role: "DEPARTMENT",
    departmentKey: "HOUSEKEEPING",
    department: {
      key: "HOUSEKEEPING",
      name: "Housekeeping",
      isActive: true,
      isAssignable: true,
      isLegacy: false,
    },
    displayName: "Housekeeping Desk",
    isActive: true,
    mustChangePassword: true,
    isLocked: false,
    lockedUntil: null,
    lastLoginAt: null,
    passwordChangedAt: null,
    deactivatedAt: null,
    createdAt: "2026-12-15T10:00:00.000Z",
    updatedAt: "2026-12-15T10:00:00.000Z",
  },
];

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
    _snapshot: () => Object.fromEntries(store.entries()),
  };
  Object.defineProperty(window, "localStorage", {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
  return memoryStorage;
}

describe("Phase 9C-5A — Management Staff Account Directory & Account Creation", () => {
  let memoryStorage;

  beforeEach(() => {
    vi.restoreAllMocks();
    memoryStorage = installMemoryLocalStorage();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/accounts");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  it("denies FRONT_DESK and DEPARTMENT access without firing any account API requests", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const { rerender } = render(
      <StaffAccountsPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        onSelectAccount={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    expect(screen.getByText("Management access required")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    rerender(
      <StaffAccountsPage
        token="dept-jwt"
        user={DEPT_USER}
        onSelectAccount={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    expect(screen.getByText("Management access required")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("renders safe account directory fields (never sensitive auth fields), handles loading/empty/error + retry, and navigates to /accounts/:id", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "mgmt-jwt");
    window.history.replaceState({}, "", "/accounts");

    let listAttempts = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/v1/complaints/categories")) {
        return Promise.resolve(mockJsonResponse({ data: [] }));
      }
      if (url.includes("/api/v1/auth/me")) {
        return Promise.resolve(mockJsonResponse({ data: MGMT_USER }));
      }
      if (url.includes("/api/v1/staff/accounts/acc-2")) {
        return Promise.resolve(mockJsonResponse({ data: SAMPLE_ACCOUNTS[1] }));
      }
      if (url.includes("/api/v1/staff/accounts")) {
        listAttempts += 1;
        if (listAttempts === 1) {
          return Promise.resolve(
            mockJsonResponse({ message: "Temporary database error." }, 503)
          );
        }
        return Promise.resolve(
          mockJsonResponse({
            data: {
              items: SAMPLE_ACCOUNTS,
              pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
            },
          })
        );
      }
      return Promise.resolve(mockJsonResponse({ data: {} }));
    });

    render(<App />);

    // Error state + Retry recovery
    expect(await screen.findByText("Temporary database error.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findAllByText("Housekeeping Desk")).not.toHaveLength(0);
    expect(screen.getAllByText("housekeeping@peniel.example")).not.toHaveLength(0);
    // Sensitive fields must NEVER render
    expect(screen.queryByText(/SHOULD_NEVER_RENDER/)).not.toBeInTheDocument();

    // Open account detail -> URL becomes /accounts/acc-2
    const accountButtons = screen.getAllByText("Housekeeping Desk");
    await user.click(accountButtons[0]);

    await waitFor(() => {
      expect(window.location.pathname).toBe("/accounts/acc-2");
    });
    expect(
      await screen.findByRole("heading", { name: "Housekeeping Desk" })
    ).toBeInTheDocument();
    expect(screen.getByText(/Role and department assignments are immutable/i)).toBeInTheDocument();

    // Back to directory
    await user.click(screen.getByRole("button", { name: /Back to Staff Accounts/i }));
    await waitFor(() => {
      expect(window.location.pathname).toBe("/accounts");
    });
  });

  it("validates create-account form, shows department selector only for DEPARTMENT, handles 409 duplicate email, prevents duplicate submits, refreshes directory, and never persists temp password", async () => {
    const user = userEvent.setup();
    const createdAccount = {
      id: "acc-3",
      email: "security@peniel.example",
      role: "DEPARTMENT",
      departmentKey: "SECURITY",
      department: { key: "SECURITY", name: "Security", isActive: true, isAssignable: true, isLegacy: false },
      displayName: "Security Desk",
      isActive: true,
      mustChangePassword: true,
      isLocked: false,
      createdAt: "2026-12-16T12:00:00.000Z",
    };

    let postAttempt = 0;
    let resolvePendingPost;
    let listCount = 0;
    const postPayloads = [];

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      const method = init?.method || "GET";

      if (url.endsWith("/api/v1/staff/accounts") && method === "POST") {
        postAttempt += 1;
        postPayloads.push(JSON.parse(init.body));
        if (postAttempt === 1) {
          return Promise.resolve(
            mockJsonResponse({ message: "A staff account with this email already exists." }, 409)
          );
        }
        return new Promise((resolve) => {
          resolvePendingPost = resolve;
        });
      }

      listCount += 1;
      return Promise.resolve(
        mockJsonResponse({
          data: {
            items: listCount === 1 ? [] : [createdAccount],
            pagination: {
              page: 1,
              pageSize: 20,
              total: listCount === 1 ? 0 : 1,
              totalPages: listCount === 1 ? 0 : 1,
            },
          },
        })
      );
    });

    render(
      <StaffAccountsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        onSelectAccount={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    // Empty state rendered initially
    expect(await screen.findByText("No staff accounts found")).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Create Staff Account" })[0]);
    const dialog = await screen.findByRole("dialog");

    // Switching role to FRONT_DESK hides Assigned Department selector
    const roleSelect = within(dialog).getByLabelText(/Account Role/i);
    await user.selectOptions(roleSelect, "FRONT_DESK");
    expect(within(dialog).queryByLabelText(/Assigned Department/i)).not.toBeInTheDocument();

    // Switching to MANAGEMENT also hides Assigned Department
    await user.selectOptions(roleSelect, "MANAGEMENT");
    expect(within(dialog).queryByLabelText(/Assigned Department/i)).not.toBeInTheDocument();

    // Switching back to DEPARTMENT shows Assigned Department
    await user.selectOptions(roleSelect, "DEPARTMENT");
    expect(within(dialog).getByLabelText(/Assigned Department/i)).toBeInTheDocument();

    // Client-side required-field validation
    await user.click(within(dialog).getByRole("button", { name: "Create Account" }));
    expect(
      await within(dialog).findByText("Display name must be at least 2 characters.")
    ).toBeInTheDocument();
    expect(postAttempt).toBe(0);

    // Fill valid DEPARTMENT account -> 409 duplicate email
    const tempSecret = "TempSecPass2026!";
    await user.type(within(dialog).getByLabelText(/Display Name/i), "Security Desk");
    await user.type(within(dialog).getByLabelText(/Email Address/i), "security@peniel.example");
    await user.selectOptions(within(dialog).getByLabelText(/Assigned Department/i), "SECURITY");
    await user.type(within(dialog).getByLabelText(/^Temporary Password/i), tempSecret);
    await user.type(within(dialog).getByLabelText(/Confirm Temporary Password/i), tempSecret);

    await user.click(within(dialog).getByRole("button", { name: "Create Account" }));
    expect(
      await within(dialog).findAllByText("A staff account with this email already exists.")
    ).not.toHaveLength(0);

    // Retry -> duplicate submit prevented while pending
    const createBtn = within(dialog).getByRole("button", { name: "Create Account" });
    await user.click(createBtn);
    await user.click(createBtn);
    expect(postAttempt).toBe(2);

    // Verify exact POST body contract
    expect(postPayloads[1]).toEqual({
      displayName: "Security Desk",
      email: "security@peniel.example",
      role: "DEPARTMENT",
      departmentKey: "SECURITY",
      temporaryPassword: tempSecret,
    });

    // Resolve creation -> modal closes, directory refreshes, temp password never persisted
    resolvePendingPost(mockJsonResponse({ data: createdAccount }, 201));

    expect(
      await screen.findByText(/Staff account created for Security Desk/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await screen.findAllByText("Security Desk")).not.toHaveLength(0);
    expect(listCount).toBe(2);

    // Temporary password never written to storage, URL, or history
    expect(JSON.stringify(memoryStorage._snapshot())).not.toContain(tempSecret);
    expect(JSON.stringify(window.sessionStorage ?? {}) || "").not.toContain(tempSecret);
    expect(window.location.href).not.toContain(tempSecret);
    expect(JSON.stringify(window.history.state ?? {}) || "").not.toContain(tempSecret);
  });

  it("invokes centralized logout on 401 from account directory or detail", async () => {
    const onLogout = vi.fn();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ message: "Invalid or expired session." }, 401)
    );

    render(
      <StaffAccountsPage
        token="expired-jwt"
        user={MGMT_USER}
        onSelectAccount={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={onLogout}
      />
    );

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
    expect(onLogout).toHaveBeenCalledWith("Your session has expired. Please sign in again.");
  });

  it("Phase 9C-5B: edits displayName (role/dept immutable), deactivates & activates with confirmation, and resets password without persisting temporary password", async () => {
    const user = userEvent.setup();
    const initial = SAMPLE_ACCOUNTS[1];
    const renamed = { ...initial, displayName: "Housekeeping Operations" };
    const deactivated = {
      ...renamed,
      isActive: false,
      deactivatedAt: "2026-12-16T14:00:00.000Z",
    };
    const reactivated = { ...renamed, isActive: true, deactivatedAt: null };
    const passwordReset = { ...reactivated, mustChangePassword: true };

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: initial }))
      .mockResolvedValueOnce(mockJsonResponse({ data: renamed }))
      .mockResolvedValueOnce(mockJsonResponse({ data: deactivated }))
      .mockResolvedValueOnce(mockJsonResponse({ data: reactivated }))
      .mockResolvedValueOnce(mockJsonResponse({ data: passwordReset }));

    render(
      <StaffAccountsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedAccountId="acc-2"
        onSelectAccount={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const displayInput = await screen.findByLabelText(/Display Name/i);
    // Role and department have no editable inputs on detail page
    expect(screen.queryByLabelText(/Account Role/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Assigned Department/i)).not.toBeInTheDocument();

    // 1. Edit displayName (PATCH /api/v1/staff/accounts/acc-2)
    await user.clear(displayInput);
    await user.type(displayInput, "Housekeeping Operations");
    await user.click(screen.getByRole("button", { name: "Save Display Name" }));

    expect(
      await screen.findByText("Staff account display name updated.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Housekeeping Operations" })
    ).toBeInTheDocument();
    expect(fetchSpy.mock.calls[1][1].method).toBe("PATCH");
    expect(JSON.parse(fetchSpy.mock.calls[1][1].body)).toEqual({
      displayName: "Housekeeping Operations",
    });

    // 2. Deactivate with confirmation (POST /deactivate, no body)
    await user.click(screen.getByRole("button", { name: "Deactivate Account" }));
    const deactDialog = await screen.findByRole("dialog");
    await user.click(within(deactDialog).getByRole("button", { name: "Confirm Deactivation" }));
    expect(
      await screen.findByText("Staff account deactivated and active sessions revoked.")
    ).toBeInTheDocument();
    expect(String(fetchSpy.mock.calls[2][0])).toContain("/api/v1/staff/accounts/acc-2/deactivate");
    expect(fetchSpy.mock.calls[2][1].body).toBeUndefined();

    // 3. Activate with confirmation (POST /activate, no body)
    await user.click(screen.getByRole("button", { name: "Activate Account" }));
    const actDialog = await screen.findByRole("dialog");
    await user.click(within(actDialog).getByRole("button", { name: "Confirm Activation" }));
    expect(await screen.findByText("Staff account activated.")).toBeInTheDocument();
    expect(String(fetchSpy.mock.calls[3][0])).toContain("/api/v1/staff/accounts/acc-2/activate");
    expect(fetchSpy.mock.calls[3][1].body).toBeUndefined();

    // 4. Reset password with confirmation modal (POST /reset-password)
    const resetTempPw = "ResetTempPass2026!";
    await user.click(screen.getByRole("button", { name: "Reset Account Password" }));
    const resetDialog = await screen.findByRole("dialog");
    expect(resetDialog).toHaveTextContent(/immediately signs out all active sessions/i);
    expect(resetDialog).toHaveTextContent(/choose a new password on next sign-in/i);

    await user.type(within(resetDialog).getByLabelText(/^New Temporary Password/i), resetTempPw);
    await user.type(
      within(resetDialog).getByLabelText(/Confirm New Temporary Password/i),
      resetTempPw
    );
    await user.click(within(resetDialog).getByRole("button", { name: "Confirm Password Reset" }));

    expect(
      await screen.findByText(/Temporary password updated\. Active sessions revoked/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(String(fetchSpy.mock.calls[4][0])).toContain(
      "/api/v1/staff/accounts/acc-2/reset-password"
    );
    expect(JSON.parse(fetchSpy.mock.calls[4][1].body)).toEqual({
      temporaryPassword: resetTempPw,
    });

    // Temp password never persisted to storage, URL, or history
    expect(JSON.stringify(memoryStorage._snapshot())).not.toContain(resetTempPw);
    expect(JSON.stringify(window.sessionStorage ?? {}) || "").not.toContain(resetTempPw);
    expect(window.location.href).not.toContain(resetTempPw);
    expect(JSON.stringify(window.history.state ?? {}) || "").not.toContain(resetTempPw);

    // Re-opening reset modal shows cleared fields
    await user.click(screen.getByRole("button", { name: "Reset Account Password" }));
    const reopened = await screen.findByRole("dialog");
    expect(within(reopened).getByLabelText(/^New Temporary Password/i)).toHaveValue("");
  });

  it("Phase 9C-5B: blocks self-deactivation, handles last-Management 409/403/404/401, prevents duplicate submits, and protects against account-switch races", async () => {
    const user = userEvent.setup();
    const selfAccount = { ...SAMPLE_ACCOUNTS[0], id: MGMT_USER.id };
    const otherMgmt = {
      ...SAMPLE_ACCOUNTS[0],
      id: "acc-mgmt-2",
      email: "management2@peniel.example",
      displayName: "Management Two",
    };
    const accountB = {
      ...SAMPLE_ACCOUNTS[1],
      id: "acc-B",
      displayName: "Account B",
    };

    // 1. Self-deactivation disabled on own account
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: selfAccount }));
    const { unmount } = render(
      <StaffAccountsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedAccountId={MGMT_USER.id}
        onSelectAccount={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    expect(
      await screen.findByText(/Self-deactivation is not permitted/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Deactivate Account" })).toBeDisabled();
    unmount();

    // 2. Last active Management 409, 403, 404, 401, duplicate-submit guard, and account-switch race
    vi.restoreAllMocks();
    const onLogout = vi.fn();
    let deactCalls = 0;
    let resolvePendingDeact;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/acc-mgmt-2/deactivate") && init?.method === "POST") {
        deactCalls += 1;
        if (deactCalls === 1) {
          return Promise.resolve(
            mockJsonResponse(
              { message: "Cannot deactivate the last active Management account." },
              409
            )
          );
        }
        if (deactCalls === 2) {
          return Promise.resolve(mockJsonResponse({ message: "Forbidden." }, 403));
        }
        if (deactCalls === 3) {
          return Promise.resolve(mockJsonResponse({ message: "Staff account not found." }, 404));
        }
        if (deactCalls === 4) {
          return new Promise((resolve) => {
            resolvePendingDeact = resolve;
          });
        }
        return Promise.resolve(mockJsonResponse({ message: "Session expired." }, 401));
      }
      if (url.endsWith("/acc-B/deactivate") && init?.method === "POST") {
        return Promise.resolve(mockJsonResponse({ message: "Session expired." }, 401));
      }
      if (url.endsWith("/acc-mgmt-2")) return Promise.resolve(mockJsonResponse({ data: otherMgmt }));
      if (url.endsWith("/acc-B")) return Promise.resolve(mockJsonResponse({ data: accountB }));
      return Promise.resolve(mockJsonResponse({ data: {} }));
    });

    const { rerender } = render(
      <StaffAccountsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedAccountId="acc-mgmt-2"
        onSelectAccount={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={onLogout}
      />
    );

    await screen.findByRole("heading", { name: "Management Two" });

    // 409 last Management protection
    await user.click(screen.getByRole("button", { name: "Deactivate Account" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Deactivation" })
    );
    expect(
      await screen.findByText("Cannot deactivate the last active Management account.")
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Staff account deactivated/i)
    ).not.toBeInTheDocument();

    // 403 inline without logout
    await user.click(screen.getByRole("button", { name: "Deactivate Account" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Deactivation" })
    );
    expect(await screen.findByText("Forbidden.")).toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();

    // 404 inline without logout
    await user.click(screen.getByRole("button", { name: "Deactivate Account" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Deactivation" })
    );
    expect(await screen.findByText("Staff account not found.")).toBeInTheDocument();

    // Duplicate click prevented while pending + account-switch race protection
    await user.click(screen.getByRole("button", { name: "Deactivate Account" }));
    const raceDialog = await screen.findByRole("dialog");
    const confirmBtn = within(raceDialog).getByRole("button", { name: "Confirm Deactivation" });
    await user.click(confirmBtn);
    await user.click(confirmBtn);
    expect(deactCalls).toBe(4);

    // Switch to Account B while acc-mgmt-2 deactivation is in flight
    rerender(
      <StaffAccountsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedAccountId="acc-B"
        onSelectAccount={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={onLogout}
      />
    );

    expect(await screen.findByRole("heading", { name: "Account B" })).toBeInTheDocument();

    // Resolve stale acc-mgmt-2 deactivation -> must NOT overwrite Account B
    resolvePendingDeact(mockJsonResponse({ data: { ...otherMgmt, isActive: false } }));
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByRole("heading", { name: "Account B" })).toBeInTheDocument();
    expect(screen.queryByText(/Staff account deactivated/i)).not.toBeInTheDocument();

    // 401 on Account B triggers centralized logout
    await user.click(screen.getByRole("button", { name: "Deactivate Account" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Deactivation" })
    );
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
  });

  it("Phase 3G-1: renders accessible directory region, active filter chips, table caption, and never exposes sensitive fields", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/staff/accounts/acc-1")) {
        return mockJsonResponse({ data: SAMPLE_ACCOUNTS[0] });
      }
      return mockJsonResponse({
        data: {
          items: SAMPLE_ACCOUNTS,
          pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
        },
      });
    });

    render(
      <StaffAccountsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedAccountId=""
        onSelectAccount={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("2 accounts")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Staff accounts directory" })).toBeInTheDocument();
    expect(screen.queryByText(/SHOULD_NEVER_RENDER/)).not.toBeInTheDocument();

    const filterRegion = screen.getByRole("region", { name: "Filter staff accounts" });
    await user.selectOptions(within(filterRegion).getByLabelText("Filter by role"), "DEPARTMENT");
    expect(await within(filterRegion).findByText("Role: Department")).toBeInTheDocument();

    await user.selectOptions(within(filterRegion).getByLabelText("Filter by status"), "false");
    expect(await within(filterRegion).findByText("Status: Inactive")).toBeInTheDocument();
  });

  it("removes Rows per page selector while preserving server-driven pagination at default pageSize=20", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input), "http://localhost");
      const reqPage = Number(url.searchParams.get("page") || "1");
      const reqPageSize = Number(url.searchParams.get("pageSize") || "20");
      return mockJsonResponse({
        data: {
          items: SAMPLE_ACCOUNTS,
          pagination: {
            page: reqPage,
            pageSize: reqPageSize,
            total: 25,
            totalPages: 2,
          },
        },
      });
    });

    render(
      <StaffAccountsPage
        token="mgmt-jwt"
        user={MGMT_USER}
        selectedAccountId=""
        onSelectAccount={vi.fn()}
        onBackToDirectory={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("Page 1 of 2 (25 total)")).toBeInTheDocument();
    expect(screen.queryByText(/Rows per page/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Accounts per page/i)).not.toBeInTheDocument();

    const firstUrl = new URL(String(fetchSpy.mock.calls[0][0]), "http://localhost");
    expect(firstUrl.searchParams.get("page")).toBe("1");
    expect(firstUrl.searchParams.get("pageSize")).toBe("20");

    const paginationNav1 = screen.getByRole("navigation", { name: "Staff accounts pagination" });
    expect(within(paginationNav1).getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(within(paginationNav1).getByRole("button", { name: "Next" })).not.toBeDisabled();

    // Go to page 2
    await user.click(within(paginationNav1).getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page 2 of 2 (25 total)")).toBeInTheDocument();
    const secondUrl = new URL(String(fetchSpy.mock.calls.at(-1)[0]), "http://localhost");
    expect(secondUrl.searchParams.get("page")).toBe("2");
    expect(secondUrl.searchParams.get("pageSize")).toBe("20");
    const paginationNav2 = screen.getByRole("navigation", { name: "Staff accounts pagination" });
    expect(within(paginationNav2).getByRole("button", { name: "Next" })).toBeDisabled();
    expect(within(paginationNav2).getByRole("button", { name: "Previous" })).not.toBeDisabled();

    // Go back to page 1 via Previous
    await user.click(within(paginationNav2).getByRole("button", { name: "Previous" }));
    expect(await screen.findByText("Page 1 of 2 (25 total)")).toBeInTheDocument();
    const thirdUrl = new URL(String(fetchSpy.mock.calls.at(-1)[0]), "http://localhost");
    expect(thirdUrl.searchParams.get("page")).toBe("1");
    expect(thirdUrl.searchParams.get("pageSize")).toBe("20");

    // Advance to page 2 again, then change role filter -> resets to page 1 with pageSize=20
    const paginationNav3 = screen.getByRole("navigation", { name: "Staff accounts pagination" });
    await user.click(within(paginationNav3).getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page 2 of 2 (25 total)")).toBeInTheDocument();
    const filterRegion = screen.getByRole("region", { name: "Filter staff accounts" });
    await user.selectOptions(within(filterRegion).getByLabelText("Filter by role"), "DEPARTMENT");
    expect(await screen.findByText("Page 1 of 2 (25 total)")).toBeInTheDocument();
    const filteredUrl = new URL(String(fetchSpy.mock.calls.at(-1)[0]), "http://localhost");
    expect(filteredUrl.searchParams.get("role")).toBe("DEPARTMENT");
    expect(filteredUrl.searchParams.get("page")).toBe("1");
    expect(filteredUrl.searchParams.get("pageSize")).toBe("20");
  });
});
