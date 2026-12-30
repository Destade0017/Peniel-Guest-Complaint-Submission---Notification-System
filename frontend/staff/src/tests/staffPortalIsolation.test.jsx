import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import StaffApp from "../StaffApp.jsx";
import { StaffPortalHeader } from "../components/StaffPortalHeader.jsx";
import * as staffAuthApi from "../api/staffAuth.js";
import * as staffComplaintsApi from "../api/staffComplaints.js";
import * as staffFeedbackApi from "../api/staffFeedback.js";
import * as staffAccountsApi from "../api/staffAccounts.js";
import * as staffNotificationsApi from "../api/staffNotifications.js";

const MGMT_USER = {
  id: "acc-mgmt-1",
  email: "mgmt@peniel.example",
  displayName: "Peniel Management",
  role: "MANAGEMENT",
  departmentKey: null,
  mustChangePassword: false,
};

function makeJsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  };
}

describe("Phase 10B-4 — Independent Staff Portal Isolation, Routing & Security", () => {
  let originalFetch;
  let storageMap;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    storageMap = new Map();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
        setItem: (k, v) => storageMap.set(k, String(v)),
        removeItem: (k) => storageMap.delete(k),
        clear: () => storageMap.clear(),
      },
    });
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    storageMap.clear();
    window.history.replaceState({}, "", "/");
    vi.restoreAllMocks();
  });

  it("renders Staff Login with official BrandLogo and zero Guest Portal navigation when signed out", async () => {
    render(<StaffApp />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in to Staff Portal" })
    ).toBeInTheDocument();
    const logo = screen.getByRole("img", { name: "Peniel Apartments" });
    expect(logo.tagName).toBe("IMG");
    expect(logo.getAttribute("src")).toMatch(/peniel-logo|data:image\/png/);

    expect(screen.queryByRole("button", { name: /Guest Portal/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Guest Portal/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Submit Complaint/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Share Feedback/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Track Complaint/i)).not.toBeInTheDocument();
  });

  it("renders StaffPortalHeader with BrandLogo and zero Guest Portal menu items when authenticated", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "jwt-mgmt");

    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).includes("/api/v1/auth/me")) {
        return makeJsonResponse({ data: MGMT_USER });
      }
      if (String(url).includes("/api/v1/staff/complaints")) {
        return makeJsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } },
        });
      }
      return makeJsonResponse({ data: {} });
    });

    render(<StaffApp />);
    expect(await screen.findByText("Peniel Management")).toBeInTheDocument();
    const logo = screen.getByRole("img", { name: "Peniel Apartments" });
    expect(logo.tagName).toBe("IMG");
    expect(logo.getAttribute("src")).toMatch(/peniel-logo|data:image\/png/);

    // Open desktop account menu -> verify no Guest Portal link
    await user.click(screen.getByRole("button", { name: /Peniel Management/i }));
    const accountMenu = screen.getByRole("menu", { name: "Account menu" });
    expect(within(accountMenu).getByRole("menuitem", { name: "Settings" })).toBeInTheDocument();
    expect(within(accountMenu).queryByRole("menuitem", { name: "Change Password" })).not.toBeInTheDocument();
    expect(within(accountMenu).getByRole("menuitem", { name: "Sign Out" })).toBeInTheDocument();
    expect(within(accountMenu).queryByText(/Guest Portal/i)).not.toBeInTheDocument();

    // Open mobile menu -> verify Settings replaces Change Password and no Guest Portal link
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));
    const mobilePanel = document.getElementById("staff-mobile-menu");
    expect(within(mobilePanel).getByRole("button", { name: "Settings" })).toBeInTheDocument();
    expect(within(mobilePanel).queryByRole("button", { name: "Change Password" })).not.toBeInTheDocument();
    expect(within(mobilePanel).queryByText(/Guest Portal/i)).not.toBeInTheDocument();
  });

  it.each(["/track", "/staff", "/staff/login", "/unknown-route"])(
    "renders a proper 404 Page Not Found view for unknown route %s when signed out",
    async (unknownPath) => {
      window.history.replaceState({}, "", unknownPath);
      render(<StaffApp />);

      expect(await screen.findByRole("heading", { name: "Page Not Found" })).toBeInTheDocument();
      expect(screen.queryByText(/Track Your Complaint/i)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Go to Staff Sign In" })).toBeInTheDocument();
    }
  );

  it("renders a proper 404 Page Not Found view for unknown routes when authenticated instead of silently showing dashboard", async () => {
    window.localStorage.setItem("peniel_staff_token", "jwt-mgmt");
    window.history.replaceState({}, "", "/nonexistent-staff-section");

    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).includes("/api/v1/auth/me")) {
        return makeJsonResponse({ data: MGMT_USER });
      }
      return makeJsonResponse({ data: {} });
    });

    render(<StaffApp />);
    expect(await screen.findByRole("heading", { name: "Page Not Found" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to Complaints" })).toBeInTheDocument();
  });

  it("enforces forced password-change gate on all routes when mustChangePassword is true", async () => {
    window.localStorage.setItem("peniel_staff_token", "jwt-must-change");
    window.history.replaceState({}, "", "/accounts");

    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).includes("/api/v1/auth/me")) {
        return makeJsonResponse({ data: { ...MGMT_USER, mustChangePassword: true } });
      }
      return makeJsonResponse({ data: {} });
    });

    render(<StaffApp />);
    expect(
      await screen.findByRole("heading", { name: "Password Update Required" })
    ).toBeInTheDocument();
    const logo = screen.getByRole("img", { name: "Peniel Apartments" });
    expect(logo.tagName).toBe("IMG");
    expect(logo.getAttribute("src")).toMatch(/peniel-logo|data:image\/png/);
    expect(screen.queryByRole("navigation", { name: "Staff portal navigation" })).not.toBeInTheDocument();
  });

  it("renders official Peniel logo inside compact rail-light and rail-dark variants with light contrast surface on dark rail", () => {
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

    const lightLogo = screen.getByRole("img", { name: "Peniel Apartments" });
    expect(lightLogo.tagName).toBe("IMG");
    expect(lightLogo.getAttribute("src")).toMatch(/peniel-logo|data:image\/png/);
    expect(lightLogo.parentElement.className).toContain("w-[44px]");
    expect(lightLogo.parentElement.className).not.toContain("bg-[var(--bg-elevated)]");

    rerender(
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

    const darkLogo = screen.getByRole("img", { name: "Peniel Apartments" });
    expect(darkLogo.tagName).toBe("IMG");
    expect(darkLogo.getAttribute("src")).toMatch(/peniel-logo|data:image\/png/);
    expect(darkLogo.parentElement.className).toContain("w-[44px]");
    expect(darkLogo.parentElement.className).toContain("bg-[var(--bg-elevated)]");
  });

  it("exports zero guest-only API functions across all staff API modules", () => {
    const allStaffExports = [
      ...Object.keys(staffAuthApi),
      ...Object.keys(staffComplaintsApi),
      ...Object.keys(staffFeedbackApi),
      ...Object.keys(staffAccountsApi),
      ...Object.keys(staffNotificationsApi),
    ];

    expect(allStaffExports).not.toContain("fetchComplaintCategories");
    expect(allStaffExports).not.toContain("submitGuestComplaint");
    expect(allStaffExports).not.toContain("trackComplaintByToken");
    expect(allStaffExports).not.toContain("lookupComplaintManual");
    expect(allStaffExports).not.toContain("submitGuestFeedback");
  });

  it("enforces cache: 'no-store' on authenticated staff API calls via shared httpClient (F-1)", async () => {
    const fetchMock = vi.fn(async () => makeJsonResponse({ data: MGMT_USER }));
    globalThis.fetch = fetchMock;

    await staffAuthApi.fetchStaffMe("jwt-mgmt");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].cache).toBe("no-store");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer jwt-mgmt");
  });

  it("shows branded StaffSessionLoader while /auth/me is pending without flashing Login, then transitions into the authenticated workspace", async () => {
    window.localStorage.setItem("peniel_staff_token", "jwt-mgmt");

    let resolveMe;
    globalThis.fetch = vi.fn((url) => {
      if (String(url).includes("/api/v1/auth/me")) {
        return new Promise((resolve) => {
          resolveMe = resolve;
        });
      }
      if (String(url).includes("/api/v1/staff/complaints")) {
        return Promise.resolve(
          makeJsonResponse({
            data: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } },
          })
        );
      }
      return Promise.resolve(makeJsonResponse({ data: {} }));
    });

    render(<StaffApp />);

    const statusRegion = screen.getByRole("status");
    expect(statusRegion).toHaveAttribute("aria-live", "polite");
    expect(statusRegion).toHaveAttribute("aria-busy", "true");
    expect(within(statusRegion).getByText("Verifying session...")).toBeInTheDocument();
    expect(within(statusRegion).getByText("Restoring your workspace securely.")).toBeInTheDocument();

    const logo = screen.getByRole("img", { name: "Peniel Apartments" });
    expect(logo.tagName).toBe("IMG");
    expect(logo.getAttribute("src")).toMatch(/peniel-logo|data:image\/png/);
    expect(screen.getByText("Peniel Apartments")).toBeInTheDocument();
    expect(screen.getByText("Staff Portal")).toBeInTheDocument();

    expect(screen.queryByRole("heading", { name: "Sign in to Staff Portal" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign In" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Staff portal navigation" })).not.toBeInTheDocument();

    resolveMe(makeJsonResponse({ data: MGMT_USER }));

    expect(await screen.findByText("Peniel Management")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Staff portal navigation" })).toBeInTheDocument();
    expect(screen.queryByText("Verifying session...")).not.toBeInTheDocument();
  });

  it("shows branded StaffSessionLoader on pending /auth/me and transitions cleanly to Login when session verification fails", async () => {
    window.localStorage.setItem("peniel_staff_token", "jwt-expired");

    let resolveMe;
    globalThis.fetch = vi.fn((url) => {
      if (String(url).includes("/api/v1/auth/me")) {
        return new Promise((resolve) => {
          resolveMe = resolve;
        });
      }
      return Promise.resolve(makeJsonResponse({ data: {} }));
    });

    render(<StaffApp />);

    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Verifying session...")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sign in to Staff Portal" })).not.toBeInTheDocument();

    resolveMe(makeJsonResponse({ message: "Invalid or expired session." }, 401));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in to Staff Portal" })
    ).toBeInTheDocument();
    expect(screen.queryByText("Verifying session...")).not.toBeInTheDocument();
    expect(window.localStorage.getItem("peniel_staff_token")).toBeNull();
  });

  it("shows branded StaffSessionLoader on pending /auth/me and transitions directly to mandatory password-change when mustChangePassword is true", async () => {
    window.localStorage.setItem("peniel_staff_token", "jwt-must-change");
    window.history.replaceState({}, "", "/accounts");

    let resolveMe;
    globalThis.fetch = vi.fn((url) => {
      if (String(url).includes("/api/v1/auth/me")) {
        return new Promise((resolve) => {
          resolveMe = resolve;
        });
      }
      return Promise.resolve(makeJsonResponse({ data: {} }));
    });

    render(<StaffApp />);

    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Verifying session...")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sign in to Staff Portal" })).not.toBeInTheDocument();

    resolveMe(makeJsonResponse({ data: { ...MGMT_USER, mustChangePassword: true } }));

    expect(
      await screen.findByRole("heading", { name: "Password Update Required" })
    ).toBeInTheDocument();
    expect(screen.queryByText("Verifying session...")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Staff portal navigation" })).not.toBeInTheDocument();
  });
});
