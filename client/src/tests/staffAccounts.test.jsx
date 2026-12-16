import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App.jsx";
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
    window.history.replaceState({}, "", "/staff/accounts");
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

  it("renders safe account directory fields (never sensitive auth fields), handles loading/empty/error + retry, and navigates to /staff/accounts/:id", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "mgmt-jwt");
    window.history.replaceState({}, "", "/staff/accounts");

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

    // Open account detail -> URL becomes /staff/accounts/acc-2
    const accountButtons = screen.getAllByText("Housekeeping Desk");
    await user.click(accountButtons[0]);

    await waitFor(() => {
      expect(window.location.pathname).toBe("/staff/accounts/acc-2");
    });
    expect(
      await screen.findByRole("heading", { name: "Housekeeping Desk" })
    ).toBeInTheDocument();
    expect(screen.getByText(/Role and department assignments are immutable/i)).toBeInTheDocument();

    // Back to directory
    await user.click(screen.getByRole("button", { name: /Back to Staff Accounts/i }));
    await waitFor(() => {
      expect(window.location.pathname).toBe("/staff/accounts");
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
});
