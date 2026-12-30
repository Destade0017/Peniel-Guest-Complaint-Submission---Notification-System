import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../StaffApp.jsx";
import { StaffSettingsPage } from "../pages/StaffSettingsPage.jsx";
import { ToastProvider } from "../components/toast/index.js";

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

const DEPT_LOGIN_SHAPE_USER = {
  id: "u-dept-login",
  email: "facility@peniel.example",
  role: "DEPARTMENT",
  departmentKey: "FACILITY",
  displayName: "Facility Department",
  mustChangePassword: false,
};

const DEPT_ME_SHAPE_USER = {
  ...DEPT_LOGIN_SHAPE_USER,
  id: "u-dept-me",
  isActive: true,
  department: {
    key: "FACILITY",
    isActive: true,
    isAssignable: true,
    isLegacy: false,
  },
};

const FORCED_USER = {
  ...FRONT_DESK_USER,
  id: "u-forced",
  mustChangePassword: true,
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

describe("Phase 2 — Staff Settings Page & /settings Route", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    installMemoryLocalStorage();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/");
  });

  it("renders Shared Account Overview, Management-only shortcuts, Password & Security, and Session & Sign Out for MANAGEMENT", async () => {
    const user = userEvent.setup();
    const onLogout = vi.fn();
    const onNavigateAccounts = vi.fn();
    const onNavigateNotifications = vi.fn();

    render(
      <StaffSettingsPage
        user={MGMT_USER}
        onSubmitPasswordChange={vi.fn(async () => ({ ok: true }))}
        onLogout={onLogout}
        onNavigateAccounts={onNavigateAccounts}
        onNavigateNotifications={onNavigateNotifications}
      />
    );

    expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();

    const overview = screen.getByRole("region", { name: "Shared Account Overview" });
    expect(within(overview).getByText("Management Desk")).toBeInTheDocument();
    expect(within(overview).getByText("management@peniel.example")).toBeInTheDocument();
    expect(within(overview).getByText("Management")).toBeInTheDocument();
    expect(within(overview).getByText("Shared Staff Account")).toBeInTheDocument();
    expect(within(overview).queryByText("Assigned Department")).not.toBeInTheDocument();
    expect(
      within(overview).getByText(/attributed to this shared account and role, never to an individual employee/i)
    ).toBeInTheDocument();
    expect(within(overview).queryByText(/Contact Management/i)).not.toBeInTheDocument();

    // Management navigation list rows present with decorative icons and wired callbacks
    const admin = screen.getByRole("region", { name: "Workspace Administration" });
    const accountsRow = within(admin).getByRole("button", { name: "Open Staff Accounts" });
    expect(accountsRow.querySelectorAll('svg[aria-hidden="true"]').length).toBeGreaterThanOrEqual(2);
    await user.click(accountsRow);
    expect(onNavigateAccounts).toHaveBeenCalledTimes(1);

    const notificationsRow = within(admin).getByRole("button", { name: "Open Notifications" });
    expect(notificationsRow.querySelectorAll('svg[aria-hidden="true"]').length).toBeGreaterThanOrEqual(2);
    await user.click(notificationsRow);
    expect(onNavigateNotifications).toHaveBeenCalledTimes(1);

    // Session section factual copy + sign out callback
    const session = screen.getByRole("region", { name: "Session & Sign Out" });
    expect(within(session).getByText(/clears your session on this browser only/i)).toBeInTheDocument();
    const signOutBtn = within(session).getByRole("button", { name: "Sign Out" });
    expect(signOutBtn.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
    await user.click(signOutBtn);
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("renders FRONT_DESK Settings with Contact Management guidance and without Assigned Department or Management shortcuts", () => {
    render(
      <StaffSettingsPage
        user={FRONT_DESK_USER}
        onSubmitPasswordChange={vi.fn()}
        onLogout={vi.fn()}
        onNavigateAccounts={vi.fn()}
        onNavigateNotifications={vi.fn()}
      />
    );

    const overview = screen.getByRole("region", { name: "Shared Account Overview" });
    expect(within(overview).getAllByText("Front Desk")).toHaveLength(2);
    expect(within(overview).getByText("frontdesk@peniel.example")).toBeInTheDocument();
    expect(within(overview).getByText(/Contact Management/i)).toBeInTheDocument();
    expect(within(overview).queryByText("Assigned Department")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Workspace Administration" })).not.toBeInTheDocument();
  });

  it("renders DEPARTMENT Assigned Department safely for both login and /auth/me payload shapes without Management shortcuts", () => {
    const { rerender } = render(
      <StaffSettingsPage
        user={DEPT_LOGIN_SHAPE_USER}
        onSubmitPasswordChange={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    let overview = screen.getByRole("region", { name: "Shared Account Overview" });
    expect(within(overview).getByText("Department")).toBeInTheDocument();
    expect(within(overview).getByText("Assigned Department")).toBeInTheDocument();
    expect(within(overview).getByText("Facility")).toBeInTheDocument();
    expect(within(overview).getByText(/Contact Management/i)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Workspace Administration" })).not.toBeInTheDocument();

    rerender(
      <StaffSettingsPage
        user={DEPT_ME_SHAPE_USER}
        onSubmitPasswordChange={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    overview = screen.getByRole("region", { name: "Shared Account Overview" });
    expect(within(overview).getByText("Facility")).toBeInTheDocument();
  });

  it("wraps long email addresses safely using wbr, break-words, and min-w-0 while preserving exact textContent", () => {
    const longEmail =
      "operations.shared.account@extraordinary-hospitality-apartments.example.com";

    render(
      <StaffSettingsPage
        user={{ ...MGMT_USER, email: longEmail }}
        onSubmitPasswordChange={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const overview = screen.getByRole("region", { name: "Shared Account Overview" });
    const emailDt = within(overview).getByText("Sign-In Email");
    const emailCell = emailDt.parentElement;
    const emailDd = emailCell.querySelector("dd");

    expect(emailCell.className).toContain("min-w-0");
    expect(emailDd.className).toContain("break-words");
    expect(emailDd.querySelectorAll("wbr")).toHaveLength(1);
    expect(emailDd.textContent).toBe(longEmail);
  });

  it("reuses ChangePasswordForm with unique settings-prefixed IDs, no Cancel button, and shows inline success feedback", async () => {
    const user = userEvent.setup();
    const onSubmitPasswordChange = vi.fn(async ({ clearFields }) => {
      clearFields();
      return { ok: true };
    });

    render(
      <StaffSettingsPage
        user={MGMT_USER}
        onSubmitPasswordChange={onSubmitPasswordChange}
        onLogout={vi.fn()}
      />,
      { wrapper: ToastProvider }
    );

    const security = screen.getByRole("region", { name: "Password & Security" });
    expect(
      within(security).getByText(/immediately signs out all other active browsers and devices/i)
    ).toBeInTheDocument();
    expect(within(security).queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();

    const currentInput = within(security).getByLabelText(/Current Password/i);
    const newInput = within(security).getByLabelText(/^New Password/i);
    const confirmInput = within(security).getByLabelText(/Confirm New Password/i);

    expect(currentInput).toHaveAttribute("id", "settings-current-password");
    expect(newInput).toHaveAttribute("id", "settings-new-password");
    expect(confirmInput).toHaveAttribute("id", "settings-confirm-password");

    await user.type(currentInput, "CurrentPass!2026");
    await user.type(newInput, "UpdatedStrongPass!2026");
    await user.type(confirmInput, "UpdatedStrongPass!2026");
    await user.click(within(security).getByRole("button", { name: "Update Password" }));

    expect(onSubmitPasswordChange).toHaveBeenCalledTimes(1);
    const toastMsg = await screen.findByText(/Password updated successfully/i);
    expect(toastMsg.closest("[role='status']")).toBeInTheDocument();
    expect(
      within(security).queryByText(/Password updated successfully/i)
    ).not.toBeInTheDocument();
    expect(currentInput).toHaveValue("");
    expect(newInput).toHaveValue("");
    expect(confirmInput).toHaveValue("");
  });

  it("preserves /settings across sign-in and rotates tokens while staying on /settings after voluntary password change", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/settings");

    let loginCallCount = 0;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/auth/login")) {
        loginCallCount += 1;
        return mockJsonResponse({
          data: {
            token: loginCallCount === 1 ? "initial-jwt" : "rotated-jwt",
            user: MGMT_USER,
          },
        });
      }
      if (url.includes("/api/v1/auth/change-password")) {
        return mockJsonResponse({ message: "Password updated." });
      }
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: MGMT_USER });
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);

    // Deep-linked /settings while signed out -> login -> lands back on /settings
    await user.type(await screen.findByLabelText(/Work Email/i), MGMT_USER.email);
    await user.type(screen.getByLabelText(/^Password/i), "OldPassword!2026");
    await user.click(screen.getByRole("button", { name: "Sign In" }));

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/settings");
    expect(window.localStorage.getItem("peniel_staff_token")).toBe("initial-jwt");

    // Voluntary password update on /settings rotates token and stays on /settings
    const security = screen.getByRole("region", { name: "Password & Security" });
    await user.type(within(security).getByLabelText(/Current Password/i), "OldPassword!2026");
    await user.type(within(security).getByLabelText(/^New Password/i), "RotatedPassword!2026");
    await user.type(within(security).getByLabelText(/Confirm New Password/i), "RotatedPassword!2026");
    await user.click(within(security).getByRole("button", { name: "Update Password" }));

    const rotatedToast = await screen.findByText(/Password updated successfully/i);
    expect(rotatedToast.closest("[role='status']")).toBeInTheDocument();
    expect(
      within(security).queryByText(/Password updated successfully/i)
    ).not.toBeInTheDocument();
    await waitFor(() => {
      expect(window.localStorage.getItem("peniel_staff_token")).toBe("rotated-jwt");
    });
    expect(window.location.pathname).toBe("/settings");

    const loginCalls = fetchSpy.mock.calls.filter(([u]) => String(u).includes("/api/v1/auth/login"));
    expect(loginCalls).toHaveLength(2);
  });

  it("treats /settings as a safe return path when cancelling voluntary /change-password", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "valid-jwt");
    window.history.replaceState({}, "", "/settings");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: MGMT_USER });
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();

    // Navigate from /settings to /change-password and cancel back to /settings
    await act(async () => {
      window.history.pushState({}, "", "/change-password");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(await screen.findByRole("heading", { name: "Change Password" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/change-password");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/settings");
  });

  it("reaches /settings from both desktop profile menu and mobile Drawer in App", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "valid-jwt");
    window.history.replaceState({}, "", "/");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: MGMT_USER });
      }
      if (url.includes("/api/v1/staff/complaints")) {
        return mockJsonResponse({
          data: [],
          pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
        });
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);
    await screen.findByRole("navigation", { name: "Staff portal navigation" });

    // Desktop profile menu -> /settings
    await user.click(screen.getByRole("button", { name: /Management Desk/i }));
    await user.click(screen.getByRole("menuitem", { name: "Settings" }));
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/settings");

    // Navigate away, then mobile Drawer -> /settings closes Drawer
    await user.click(
      within(screen.getByRole("navigation", { name: "Staff portal navigation" })).getByRole(
        "button",
        { name: "Complaints" }
      )
    );
    await waitFor(() => expect(window.location.pathname).toBe("/complaints"));

    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));
    const drawer = screen.getByRole("dialog");
    await user.click(within(drawer).getByRole("button", { name: "Settings" }));
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/settings");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("blocks /settings when mustChangePassword is true (mandatory gate preserved)", async () => {
    window.localStorage.setItem("peniel_staff_token", "forced-jwt");
    window.history.replaceState({}, "", "/settings");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: FORCED_USER });
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "Password Update Required" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Settings" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Staff portal navigation" })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Front Desk/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open navigation menu" })).not.toBeInTheDocument();
  });
});
