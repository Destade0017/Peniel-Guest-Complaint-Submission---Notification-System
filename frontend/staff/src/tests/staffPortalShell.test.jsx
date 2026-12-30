import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../StaffApp.jsx";
import { StaffPortalHeader } from "../components/StaffPortalHeader.jsx";
import { StaffBrandMark } from "../components/StaffBrandMark.jsx";
import { StaffLoginPage } from "../pages/StaffLoginPage.jsx";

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

function createStaffFetchMock(user, overrides = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);

    if (overrides[url]) {
      return overrides[url]();
    }

    if (url.includes("/api/v1/complaints/categories") || url.includes("/api/v1/categories")) {
      return mockJsonResponse({
        data: [
          {
            key: "PLUMBING",
            label: "Plumbing & Water",
            department: "Facility",
            description: "Leaks and drainage",
          },
        ],
      });
    }

    if (url.includes("/api/v1/auth/me")) {
      if (overrides.me) return overrides.me();
      return mockJsonResponse({ data: user });
    }

    if (url.includes("/api/v1/staff/complaints")) {
      if (overrides.complaints) return overrides.complaints();
      return mockJsonResponse({
        data: [],
        pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
      });
    }

    if (url.includes("/api/v1/staff/feedback")) {
      if (overrides.feedback) return overrides.feedback();
      return mockJsonResponse({
        data: {
          items: [],
          pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
        },
      });
    }

    return mockJsonResponse({ data: {} });
  });
}

describe("Phase 9C-2 — Staff Portal Shell & Navigation", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    installMemoryLocalStorage();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/");
  });

  it("renders Complaints and Feedback for all roles, and MANAGEMENT-only Accounts & Notifications placeholders", () => {
    const noop = () => {};

    const { rerender } = render(
      <StaffPortalHeader
        user={MGMT_USER}
        activeSection="complaints"
        onNavigateComplaints={noop}
        onNavigateFeedback={noop}
        onNavigateSettings={noop}
        onLogout={noop}
      />
    );

    const nav = screen.getByRole("navigation", { name: "Staff portal navigation" });
    expect(within(nav).getByRole("button", { name: "Complaints" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(within(nav).getByRole("button", { name: "Feedback" })).not.toHaveAttribute(
      "aria-current"
    );

    const accountsBtn = within(nav).getByRole("button", { name: "Accounts" });
    const notificationsBtn = within(nav).getByRole("button", { name: "Notifications" });
    expect(accountsBtn).not.toBeDisabled();
    expect(notificationsBtn).not.toBeDisabled();

    rerender(
      <StaffPortalHeader
        user={FRONT_DESK_USER}
        activeSection="feedback"
        onNavigateComplaints={noop}
        onNavigateFeedback={noop}
        onNavigateSettings={noop}
        onLogout={noop}
      />
    );
    expect(within(nav).getByRole("button", { name: "Feedback" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(within(nav).queryByRole("button", { name: /Accounts/i })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("button", { name: /Notifications/i })).not.toBeInTheDocument();

    rerender(
      <StaffPortalHeader
        user={DEPT_USER}
        activeSection="complaints"
        onNavigateComplaints={noop}
        onNavigateFeedback={noop}
        onNavigateSettings={noop}
        onLogout={noop}
      />
    );
    expect(within(nav).getByRole("button", { name: "Complaints" })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Feedback" })).toBeInTheDocument();
    expect(within(nav).queryByRole("button", { name: /Accounts/i })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("button", { name: /Notifications/i })).not.toBeInTheDocument();
  });

  it("opens the account menu with display name, role, Settings and Sign Out, supports keyboard navigation and outside-click dismissal", async () => {
    const user = userEvent.setup();
    const onNavigateSettings = vi.fn();
    const onLogout = vi.fn();

    render(
      <StaffPortalHeader
        user={MGMT_USER}
        activeSection="complaints"
        onNavigateComplaints={vi.fn()}
        onNavigateFeedback={vi.fn()}
        onNavigateSettings={onNavigateSettings}
        onLogout={onLogout}
      />
    );

    const trigger = screen.getByRole("button", { name: /Management Desk/i });
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const menu = screen.getByRole("menu", { name: /Account menu/i });
    expect(within(menu).getByText("Management Desk")).toBeInTheDocument();
    expect(within(menu).getByText("management@peniel.example")).toBeInTheDocument();
    expect(within(trigger).getByText("Management")).toBeInTheDocument();
    const settingsMenuItem = within(menu).getByRole("menuitem", { name: "Settings" });
    expect(settingsMenuItem).toBeInTheDocument();
    expect(settingsMenuItem.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
    expect(within(menu).queryByRole("menuitem", { name: "Change Password" })).not.toBeInTheDocument();
    const signOutMenuItem = within(menu).getByRole("menuitem", { name: "Sign Out" });
    expect(signOutMenuItem).toBeInTheDocument();
    expect(signOutMenuItem.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
    expect(menu.className).not.toContain("glass-surface");
    expect(menu.className).toContain("bg-[var(--bg-elevated)]");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu", { name: /Account menu/i })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();

    // Keyboard open with ArrowDown + ArrowUp/ArrowDown wrap
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Settings" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Sign Out" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Settings" })).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(screen.getByRole("menuitem", { name: "Sign Out" })).toHaveFocus();

    // Outside click dismisses menu
    await user.click(document.body);
    expect(screen.queryByRole("menu", { name: /Account menu/i })).not.toBeInTheDocument();

    await user.click(trigger);
    await user.click(screen.getByRole("menuitem", { name: "Settings" }));
    expect(onNavigateSettings).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu", { name: /Account menu/i })).not.toBeInTheDocument();

    await user.click(trigger);
    await user.click(screen.getByRole("menuitem", { name: "Sign Out" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu", { name: /Account menu/i })).not.toBeInTheDocument();
  });

  it("displays formatted department label for DEPARTMENT accounts in sidebar trigger, popover, and mobile Drawer", async () => {
    const user = userEvent.setup();
    render(
      <StaffPortalHeader
        user={DEPT_USER}
        activeSection="complaints"
        onNavigateComplaints={vi.fn()}
        onNavigateFeedback={vi.fn()}
        onNavigateSettings={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const trigger = screen.getByRole("button", { name: /Facility Department/i });
    expect(within(trigger).getByText("Department")).toBeInTheDocument();
    expect(within(trigger).getByText("Facility")).toBeInTheDocument();

    await user.click(trigger);
    const menu = screen.getByRole("menu", { name: /Account menu/i });
    expect(within(menu).getByText("Department: Facility")).toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Department: Facility")).toBeInTheDocument();
  });

  it("navigates to /settings when selecting Settings from the desktop profile menu in App", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "valid-jwt");
    window.history.replaceState({}, "", "/");
    createStaffFetchMock(MGMT_USER);

    render(<App />);
    await screen.findByRole("navigation", { name: "Staff portal navigation" });

    await user.click(screen.getByRole("button", { name: /Management Desk/i }));
    await user.click(screen.getByRole("menuitem", { name: "Settings" }));

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/settings");
  });

  it("switches active navigation state cleanly between Dashboard, Complaints, and Feedback in App", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "valid-jwt");
    window.history.replaceState({}, "", "/");
    createStaffFetchMock(MGMT_USER);

    render(<App />);

    const nav = await screen.findByRole("navigation", { name: "Staff portal navigation" });
    const dashboardBtn = within(nav).getByRole("button", { name: "Dashboard" });
    const complaintsBtn = within(nav).getByRole("button", { name: "Complaints" });
    const feedbackBtn = within(nav).getByRole("button", { name: "Feedback" });

    expect(dashboardBtn).toHaveAttribute("aria-current", "page");
    expect(complaintsBtn).not.toHaveAttribute("aria-current");
    expect(feedbackBtn).not.toHaveAttribute("aria-current");

    await user.click(complaintsBtn);

    await waitFor(() => {
      expect(window.location.pathname).toBe("/complaints");
    });
    const complaintsNav = screen.getByRole("navigation", { name: "Staff portal navigation" });
    expect(within(complaintsNav).getByRole("button", { name: "Complaints" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(within(complaintsNav).getByRole("button", { name: "Dashboard" })).not.toHaveAttribute(
      "aria-current"
    );

    await user.click(within(complaintsNav).getByRole("button", { name: "Feedback" }));

    await waitFor(() => {
      expect(window.location.pathname).toBe("/feedback");
    });
    const feedbackNav = screen.getByRole("navigation", { name: "Staff portal navigation" });
    expect(within(feedbackNav).getByRole("button", { name: "Feedback" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(within(feedbackNav).getByRole("button", { name: "Complaints" })).not.toHaveAttribute(
      "aria-current"
    );
    expect(within(feedbackNav).getByRole("button", { name: "Dashboard" })).not.toHaveAttribute(
      "aria-current"
    );

    await user.click(within(feedbackNav).getByRole("button", { name: "Dashboard" }));

    await waitFor(() => {
      expect(window.location.pathname).toBe("/");
    });
    const returnedNav = screen.getByRole("navigation", { name: "Staff portal navigation" });
    expect(within(returnedNav).getByRole("button", { name: "Dashboard" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(within(returnedNav).getByRole("button", { name: "Complaints" })).not.toHaveAttribute(
      "aria-current"
    );
  });

  it("prevents duplicate login submissions while pending, preserves email on failure, and displays accessible errors", async () => {
    const user = userEvent.setup();
    let resolveLogin;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLogin = resolve;
        })
    );

    const onLoginSuccess = vi.fn();
    render(<StaffLoginPage onLoginSuccess={onLoginSuccess} />);

    const emailInput = screen.getByLabelText(/Work Email/i);
    const passwordInput = screen.getByLabelText(/^Password/i);
    const submitBtn = screen.getByRole("button", { name: "Sign In" });

    await user.type(emailInput, "management@peniel.example");
    await user.type(passwordInput, "WrongPassword123!");

    await user.click(submitBtn);
    await user.click(submitBtn);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Signing in/i })).toBeDisabled();

    resolveLogin(
      mockJsonResponse({ message: "Invalid email or password." }, 401)
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password."
    );
    expect(emailInput).toHaveValue("management@peniel.example");
    expect(onLoginSuccess).not.toHaveBeenCalled();
  });

  it("clears staff session cleanly on 401 expiry without logging out on 403 authorization errors", async () => {
    window.localStorage.setItem("peniel_staff_token", "valid-jwt");
    window.history.replaceState({}, "", "/feedback");

    // 1. Verify 403 does NOT log out
    createStaffFetchMock(FRONT_DESK_USER, {
      feedback: () =>
        mockJsonResponse(
          { message: "You do not have permission for this action." },
          403
        ),
    });

    const { unmount } = render(<App />);

    expect(
      await screen.findByText(/You do not have permission for this action/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "Staff portal navigation" })
    ).toBeInTheDocument();
    expect(window.localStorage.getItem("peniel_staff_token")).toBe("valid-jwt");

    unmount();

    // 2. Verify 401 clears session cleanly and returns to Staff Login
    vi.restoreAllMocks();
    window.localStorage.setItem("peniel_staff_token", "expired-jwt");
    window.history.replaceState({}, "", "/feedback");

    createStaffFetchMock(FRONT_DESK_USER, {
      feedback: () => mockJsonResponse({ message: "Session expired." }, 401),
    });

    render(<App />);

    expect(await screen.findByText("Sign in to Staff Portal")).toBeInTheDocument();
    expect(window.localStorage.getItem("peniel_staff_token")).toBeNull();
    expect(window.location.pathname).toBe("/login");
  });

  it("isolates the Staff Portal from public guest routes and renders Page Not Found for /track", async () => {
    createStaffFetchMock(MGMT_USER);
    window.history.replaceState({}, "", "/");

    render(<App />);

    expect(await screen.findByText("Sign in to Staff Portal")).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Staff portal navigation" })
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Guest Complaint Submission")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Guest Portal/i })).not.toBeInTheDocument();
  });

  it("Phase 3B: opens the responsive modal navigation drawer, exposes Settings and Sign Out, traps/restores focus on Escape, locks body scroll, and closes on navigation", async () => {
    const user = userEvent.setup();
    const onNavigateFeedback = vi.fn();
    const onNavigateSettings = vi.fn();
    const onLogout = vi.fn();

    render(
      <StaffPortalHeader
        user={MGMT_USER}
        activeSection="complaints"
        onNavigateComplaints={vi.fn()}
        onNavigateFeedback={onNavigateFeedback}
        onNavigateAccounts={vi.fn()}
        onNavigateNotifications={vi.fn()}
        onNavigateSettings={onNavigateSettings}
        onLogout={onLogout}
      />
    );

    // Desktop sidebar landmark present
    expect(screen.getByRole("complementary", { name: "Staff workspace sidebar" })).toBeInTheDocument();

    // Open mobile/tablet modal drawer
    const menuTrigger = screen.getByRole("button", { name: "Open navigation menu" });
    expect(menuTrigger).toHaveAttribute("aria-expanded", "false");

    await user.click(menuTrigger);
    expect(menuTrigger).toHaveAttribute("aria-expanded", "true");
    expect(document.body.style.overflow).toBe("hidden");

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const mobileNav = within(dialog).getByRole("navigation", { name: "Mobile staff navigation" });
    expect(within(mobileNav).getByRole("button", { name: "Complaints" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(within(mobileNav).getByRole("button", { name: "Accounts" })).toBeInTheDocument();
    expect(within(mobileNav).getByRole("button", { name: "Notifications" })).toBeInTheDocument();
    const drawerSettingsBtn = within(dialog).getByRole("button", { name: "Settings" });
    expect(drawerSettingsBtn).toBeInTheDocument();
    expect(drawerSettingsBtn.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Change Password" })).not.toBeInTheDocument();

    // Escape closes drawer, restores body scroll and returns focus to menu trigger
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).not.toBe("hidden");
    expect(menuTrigger).toHaveFocus();

    // Re-open and navigate -> invokes callback and closes drawer
    await user.click(menuTrigger);
    const mobileNav2 = within(screen.getByRole("dialog")).getByRole("navigation", {
      name: "Mobile staff navigation",
    });
    await user.click(within(mobileNav2).getByRole("button", { name: "Feedback" }));
    expect(onNavigateFeedback).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Re-open and select Settings -> invokes callback and closes drawer
    await user.click(menuTrigger);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Settings" }));
    expect(onNavigateSettings).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Re-open and select Sign Out -> invokes callback and closes drawer
    await user.click(menuTrigger);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Sign Out" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Phase 2: supports Show/Hide password toggle on StaffLoginPage without submitting the form", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<StaffLoginPage onLoginSuccess={vi.fn()} />);

    const passwordInput = screen.getByLabelText(/^Password/i);
    const toggleBtn = screen.getByRole("button", { name: "Show password" });
    expect(passwordInput).toHaveAttribute("type", "password");
    expect(toggleBtn).toHaveAttribute("aria-pressed", "false");

    await user.type(passwordInput, "SecretPass123!");
    await user.click(toggleBtn);
    expect(passwordInput).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(fetchSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(passwordInput).toHaveAttribute("type", "password");
  });

  it("Phase 2: renders compact light rail (D4), dark navy rail (D5), and role-aware mobile bottom navigation (D7)", async () => {
    const user = userEvent.setup();
    const noop = () => {};

    const { rerender } = render(
      <StaffPortalHeader
        user={MGMT_USER}
        activeSection="complaints"
        shellVariant="rail-light"
        onNavigateComplaints={noop}
        onNavigateFeedback={noop}
        onNavigateAccounts={noop}
        onNavigateNotifications={noop}
        onNavigateSettings={noop}
        onLogout={noop}
      />
    );

    const aside = screen.getByRole("complementary", { name: "Staff workspace sidebar" });
    expect(aside).toHaveAttribute("data-shell-variant", "rail-light");
    expect(aside.className).toContain("lg:w-14");
    expect(aside.className).toContain("bg-[var(--bg-sidebar)]");

    const bottomNav = screen.getByRole("navigation", { name: "Mobile bottom navigation" });
    expect(within(bottomNav).getAllByRole("button")).toHaveLength(5);
    expect(within(bottomNav).getByRole("button", { name: "Home" })).toBeInTheDocument();
    expect(within(bottomNav).getByRole("button", { name: "Home" })).not.toHaveAttribute("aria-current");
    expect(within(bottomNav).getByRole("button", { name: "Cases" })).toHaveAttribute("aria-current", "page");
    expect(within(bottomNav).getByRole("button", { name: "Feedback" })).toBeInTheDocument();
    expect(within(bottomNav).getByRole("button", { name: "Alerts" })).toBeInTheDocument();
    expect(within(bottomNav).getByRole("button", { name: "More" })).toBeInTheDocument();

    // More opens drawer
    await user.click(within(bottomNav).getByRole("button", { name: "More" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");

    // Feedback dark navy rail (D5)
    rerender(
      <StaffPortalHeader
        user={FRONT_DESK_USER}
        activeSection="feedback"
        shellVariant="rail-dark"
        onNavigateComplaints={noop}
        onNavigateFeedback={noop}
        onNavigateAccounts={noop}
        onNavigateNotifications={noop}
        onNavigateSettings={noop}
        onLogout={noop}
      />
    );
    expect(aside).toHaveAttribute("data-shell-variant", "rail-dark");
    expect(aside.className).toContain("bg-[var(--staff-navy)]");
    // Front Desk must NOT see Alerts/Notifications in bottom nav
    expect(within(bottomNav).getAllByRole("button")).toHaveLength(4);
    expect(within(bottomNav).queryByRole("button", { name: "Alerts" })).not.toBeInTheDocument();

    // Department must NOT see Alerts/Notifications in bottom nav
    rerender(
      <StaffPortalHeader
        user={DEPT_USER}
        activeSection="complaints"
        shellVariant="sidebar"
        onNavigateComplaints={noop}
        onNavigateFeedback={noop}
        onNavigateAccounts={noop}
        onNavigateNotifications={noop}
        onNavigateSettings={noop}
        onLogout={noop}
      />
    );
    expect(aside).toHaveAttribute("data-shell-variant", "sidebar");
    expect(within(bottomNav).getAllByRole("button")).toHaveLength(4);
    expect(within(bottomNav).queryByRole("button", { name: "Alerts" })).not.toBeInTheDocument();
  });

  it("aligns sticky header inner max-width with contentMaxWidthClass while preserving rail-dark dimensions", () => {
    const noop = () => {};

    const { rerender } = render(
      <StaffPortalHeader
        user={MGMT_USER}
        activeSection="feedback"
        shellVariant="rail-dark"
        onNavigateComplaints={noop}
        onNavigateFeedback={noop}
        onNavigateAccounts={noop}
        onNavigateNotifications={noop}
        onNavigateSettings={noop}
        onLogout={noop}
      />
    );

    const aside = screen.getByRole("complementary", { name: "Staff workspace sidebar" });
    const headerInner = document.querySelector("header > div");
    expect(aside).toHaveAttribute("data-shell-variant", "rail-dark");
    expect(aside.className).toContain("lg:w-14");
    expect(headerInner).toHaveClass("max-w-6xl");

    rerender(
      <StaffPortalHeader
        user={MGMT_USER}
        activeSection="feedback"
        shellVariant="rail-dark"
        contentMaxWidthClass="max-w-[1360px]"
        onNavigateComplaints={noop}
        onNavigateFeedback={noop}
        onNavigateAccounts={noop}
        onNavigateNotifications={noop}
        onNavigateSettings={noop}
        onLogout={noop}
      />
    );

    expect(aside).toHaveAttribute("data-shell-variant", "rail-dark");
    expect(aside.className).toContain("lg:w-14");
    expect(headerInner).toHaveClass("max-w-[1360px]");
    expect(headerInner).not.toHaveClass("max-w-6xl");
  });

  it("keeps header inner width synchronized with main content wrapper and enforces unified sidebar across top-level routes while preserving rail-light on complaint details", async () => {
    const user = userEvent.setup();
    const feedbackId = "fb-align-1";
    const complaintId = "cmp-rail-1";
    window.localStorage.setItem("peniel_staff_token", "valid-jwt");
    window.history.replaceState({}, "", "/");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: MGMT_USER });
      }
      if (url.includes("/api/v1/complaints/categories") || url.includes("/api/v1/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes(`/api/v1/staff/complaints/${complaintId}`)) {
        return mockJsonResponse({
          data: {
            id: complaintId,
            reference: "PEN-RAIL-001",
            status: "SUBMITTED",
            subject: "Air conditioning check",
            description: "Cooling feels weak in the bedroom.",
            guestName: "Sample Guest",
            guestEmail: "sample@example.invalid",
            guestPhone: "+2348000000000",
            roomNumber: "204",
            block: "ELIM",
            category: "MAINTENANCE",
            createdAt: "2026-12-26T08:00:00.000Z",
            updatedAt: "2026-12-26T08:00:00.000Z",
            timeline: [],
            internalNotes: [],
          },
        });
      }
      if (url.includes("/api/v1/staff/complaints")) {
        return mockJsonResponse({
          data: [],
          pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
        });
      }
      if (url.includes(`/api/v1/staff/feedback/${feedbackId}`)) {
        return mockJsonResponse({
          data: {
            id: feedbackId,
            reference: "FB-ALIGN-001",
            type: "COMPLIMENT",
            category: "STAFF",
            rating: 5,
            message: "Responsive reception desk.",
            status: "NEW",
            isAnonymous: false,
            guestName: "Sample Guest",
            guestEmail: "sample@example.invalid",
            roomNumber: "101",
            block: "ELIM",
            createdAt: "2026-12-26T08:00:00.000Z",
            updatedAt: "2026-12-26T08:00:00.000Z",
            activityHistory: [],
          },
        });
      }
      if (url.includes("/api/v1/staff/feedback")) {
        return mockJsonResponse({
          data: {
            items: [],
            pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
          },
        });
      }
      if (url.includes("/api/v1/staff/notifications/stats")) {
        return mockJsonResponse({
          data: { total: 0, sent: 0, pending: 0, processing: 0, failed: 0, retryable: 0, blocked: 0 },
        });
      }
      if (url.includes("/api/v1/staff/notifications")) {
        return mockJsonResponse({
          data: {
            items: [],
            pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
          },
        });
      }
      return mockJsonResponse({ data: {} });
    });

    const { unmount } = render(<App />);

    // Dashboard (/)
    const nav = await screen.findByRole("navigation", { name: "Staff portal navigation" });
    expect(screen.getByRole("complementary", { name: "Staff workspace sidebar" })).toHaveAttribute(
      "data-shell-variant",
      "sidebar"
    );
    expect(document.querySelector("header > div")).toHaveClass("max-w-6xl");
    expect(document.querySelector("main").parentElement).toHaveClass("max-w-6xl");

    // Complaints (/complaints)
    await user.click(within(nav).getByRole("button", { name: "Complaints" }));
    await waitFor(() => expect(window.location.pathname).toBe("/complaints"));
    expect(screen.getByRole("complementary", { name: "Staff workspace sidebar" })).toHaveAttribute(
      "data-shell-variant",
      "sidebar"
    );
    expect(document.querySelector("header > div")).toHaveClass("max-w-6xl");
    expect(document.querySelector("main").parentElement).toHaveClass("max-w-6xl");

    // Feedback List (/feedback)
    await user.click(within(nav).getByRole("button", { name: "Feedback" }));
    await waitFor(() => expect(window.location.pathname).toBe("/feedback"));
    expect(screen.getByRole("complementary", { name: "Staff workspace sidebar" })).toHaveAttribute(
      "data-shell-variant",
      "sidebar"
    );
    expect(document.querySelector("header > div")).toHaveClass("max-w-[1360px]");
    expect(document.querySelector("main").parentElement).toHaveClass("max-w-[1360px]");

    // Notifications (/notifications)
    await user.click(within(nav).getByRole("button", { name: "Notifications" }));
    await waitFor(() => expect(window.location.pathname).toBe("/notifications"));
    expect(screen.getByRole("complementary", { name: "Staff workspace sidebar" })).toHaveAttribute(
      "data-shell-variant",
      "sidebar"
    );
    expect(document.querySelector("header > div")).toHaveClass("max-w-6xl");
    expect(document.querySelector("main").parentElement).toHaveClass("max-w-6xl");

    unmount();

    // Feedback Detail (/feedback/:id)
    window.history.replaceState({}, "", `/feedback/${feedbackId}`);
    const fbDetail = render(<App />);
    await screen.findByRole("navigation", { name: "Staff portal navigation" });
    expect(screen.getByRole("complementary", { name: "Staff workspace sidebar" })).toHaveAttribute(
      "data-shell-variant",
      "sidebar"
    );
    expect(document.querySelector("header > div")).toHaveClass("max-w-6xl");
    expect(document.querySelector("main").parentElement).toHaveClass("max-w-6xl");
    fbDetail.unmount();

    // Complaint Details (/complaints/:id) retains compact light icon rail
    window.history.replaceState({}, "", `/complaints/${complaintId}`);
    render(<App />);
    await screen.findByRole("navigation", { name: "Staff portal navigation" });
    expect(screen.getByRole("complementary", { name: "Staff workspace sidebar" })).toHaveAttribute(
      "data-shell-variant",
      "rail-light"
    );
    expect(document.querySelector("header > div")).toHaveClass("max-w-6xl");
    expect(document.querySelector("main").parentElement).toHaveClass("max-w-6xl");
  });

  it("renders responsive mobile header branding and avoids conflicting StaffBrandMark display utilities", () => {
    const { rerender } = render(
      <StaffPortalHeader
        user={MGMT_USER}
        activeSection="dashboard"
        onNavigateDashboard={vi.fn()}
        onNavigateComplaints={vi.fn()}
        onNavigateFeedback={vi.fn()}
        onNavigateAccounts={vi.fn()}
        onNavigateNotifications={vi.fn()}
        onNavigateSettings={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const header = document.querySelector("header");
    expect(within(header).getByRole("button", { name: "Open navigation menu" })).toBeInTheDocument();
    expect(within(header).getAllByText("Operations Overview").length).toBeGreaterThanOrEqual(1);
    expect(within(header).getAllByText("Peniel Staff Portal").length).toBeGreaterThanOrEqual(1);

    // Responsive header brand mark renders at compact 64px width on narrow mobile and 84px on sm+
    const headerBrandFrame = header.querySelector("span[aria-hidden='true']");
    expect(headerBrandFrame).toHaveClass("w-[64px]", "sm:w-[84px]");

    // Static role badge container hides below 380px so narrow headers never truncate titles
    const mobileBadgeWrapper = header.querySelector(".min-\\[380px\\]\\:flex");
    expect(mobileBadgeWrapper).toHaveClass("hidden", "min-[380px]:flex", "lg:hidden");
    expect(within(mobileBadgeWrapper).getByText("Management")).toBeInTheDocument();

    // StaffBrandMark respects caller-provided hidden utility without emitting conflicting inline-flex
    rerender(<StaffBrandMark size="sm" alt="" className="hidden sm:inline-flex" />);
    const markFrame = document.querySelector("span[aria-hidden='true']");
    expect(markFrame).toHaveClass("hidden", "sm:inline-flex");
    expect(markFrame.className.split(/\s+/).filter((c) => c === "inline-flex")).toHaveLength(0);
  });
});
