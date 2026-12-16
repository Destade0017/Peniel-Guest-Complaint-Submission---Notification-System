import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App.jsx";
import { StaffPortalHeader } from "../components/StaffPortalHeader.jsx";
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
        onNavigateChangePassword={noop}
        onNavigateGuestPortal={noop}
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
        onNavigateChangePassword={noop}
        onNavigateGuestPortal={noop}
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
        onNavigateChangePassword={noop}
        onNavigateGuestPortal={noop}
        onLogout={noop}
      />
    );
    expect(within(nav).getByRole("button", { name: "Complaints" })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Feedback" })).toBeInTheDocument();
    expect(within(nav).queryByRole("button", { name: /Accounts/i })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("button", { name: /Notifications/i })).not.toBeInTheDocument();
  });

  it("opens the account menu with display name, role, Change Password and Sign Out, and closes on Escape", async () => {
    const user = userEvent.setup();
    const onNavigateChangePassword = vi.fn();
    const onLogout = vi.fn();

    render(
      <StaffPortalHeader
        user={MGMT_USER}
        activeSection="complaints"
        onNavigateComplaints={vi.fn()}
        onNavigateFeedback={vi.fn()}
        onNavigateChangePassword={onNavigateChangePassword}
        onNavigateGuestPortal={vi.fn()}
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
    expect(within(menu).getByRole("menuitem", { name: "Change Password" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Sign Out" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu", { name: /Account menu/i })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    await user.click(screen.getByRole("menuitem", { name: "Change Password" }));
    expect(onNavigateChangePassword).toHaveBeenCalledTimes(1);

    await user.click(trigger);
    await user.click(screen.getByRole("menuitem", { name: "Sign Out" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("switches active navigation state cleanly between Complaints and Feedback in App", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "valid-jwt");
    window.history.replaceState({}, "", "/staff");
    createStaffFetchMock(MGMT_USER);

    render(<App />);

    const nav = await screen.findByRole("navigation", { name: "Staff portal navigation" });
    const complaintsBtn = within(nav).getByRole("button", { name: "Complaints" });
    const feedbackBtn = within(nav).getByRole("button", { name: "Feedback" });

    expect(complaintsBtn).toHaveAttribute("aria-current", "page");
    expect(feedbackBtn).not.toHaveAttribute("aria-current");

    await user.click(feedbackBtn);

    await waitFor(() => {
      expect(window.location.pathname).toBe("/staff/feedback");
    });
    expect(feedbackBtn).toHaveAttribute("aria-current", "page");
    expect(complaintsBtn).not.toHaveAttribute("aria-current");

    await user.click(complaintsBtn);

    await waitFor(() => {
      expect(window.location.pathname).toBe("/staff");
    });
    expect(complaintsBtn).toHaveAttribute("aria-current", "page");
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

    const emailInput = screen.getByLabelText(/Email Address/i);
    const passwordInput = screen.getByLabelText(/Password/i);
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
    window.history.replaceState({}, "", "/staff/feedback");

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
    window.history.replaceState({}, "", "/staff/feedback");

    createStaffFetchMock(FRONT_DESK_USER, {
      feedback: () => mockJsonResponse({ message: "Session expired." }, 401),
    });

    render(<App />);

    expect(await screen.findByText("Staff & Management Sign In")).toBeInTheDocument();
    expect(window.localStorage.getItem("peniel_staff_token")).toBeNull();
    expect(window.location.pathname).toBe("/staff/login");
  });

  it("keeps existing public guest routes (/, /track, /feedback) functional without staff shell leakage", async () => {
    createStaffFetchMock(MGMT_USER);
    window.history.replaceState({}, "", "/");

    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "Guest Complaint Submission" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Staff portal navigation" })
    ).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Share Feedback" }));
    expect(
      await screen.findByRole("heading", { name: "Guest Feedback" })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Track Complaint" }));
    expect(
      await screen.findByRole("heading", { name: "Complaint Status & Tracking" })
    ).toBeInTheDocument();
  });
});
