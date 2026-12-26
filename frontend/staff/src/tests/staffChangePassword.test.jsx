import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../StaffApp.jsx";
import { StaffChangePasswordPage } from "../pages/StaffChangePasswordPage.jsx";

const FORCED_USER = {
  id: "u-forced",
  email: "newstaff@peniel.example",
  role: "FRONT_DESK",
  departmentKey: null,
  displayName: "New Front Desk",
  isActive: true,
  mustChangePassword: true,
};

const ACTIVE_USER = {
  ...FORCED_USER,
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
    _snapshot: () => Object.fromEntries(store.entries()),
  };
  Object.defineProperty(window, "localStorage", {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
  return memoryStorage;
}

function assertPasswordsAbsentEverywhere(storage, passwords) {
  const localDump = JSON.stringify(storage._snapshot());
  const sessionDump = JSON.stringify(window.sessionStorage ?? {}) || "";
  const urlDump = window.location.href;
  const historyDump = JSON.stringify(window.history.state ?? {}) || "";

  for (const secret of passwords) {
    expect(localDump).not.toContain(secret);
    expect(sessionDump).not.toContain(secret);
    expect(urlDump).not.toContain(secret);
    expect(historyDump).not.toContain(secret);
  }
}

describe("Phase 9C-2 & 9C-2B — Staff Password Change, Token Rotation & Session-Race Guards", () => {
  let memoryStorage;

  beforeEach(() => {
    vi.restoreAllMocks();
    memoryStorage = installMemoryLocalStorage();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  it("blocks normal staff routes when mustChangePassword is true, even on direct manual URL navigation", async () => {
    window.localStorage.setItem("peniel_staff_token", "forced-jwt");
    window.history.replaceState({}, "", "/feedback");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: FORCED_USER });
      }
      if (url.includes("/api/v1/staff/feedback")) {
        return mockJsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 } },
        });
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "Password Update Required" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Staff portal navigation" })
    ).not.toBeInTheDocument();

    const feedbackCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).includes("/api/v1/staff/feedback")
    );
    expect(feedbackCalls).toHaveLength(0);
  });

  it("validates password mismatch client-side and keeps wrong current password 401 inline without logging out", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "forced-jwt");
    window.history.replaceState({}, "", "/");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: FORCED_USER });
      }
      if (url.includes("/api/v1/auth/change-password")) {
        return mockJsonResponse({ message: "Current password is incorrect." }, 401);
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);

    await screen.findByRole("heading", { name: "Password Update Required" });

    // 1. Client-side mismatch check
    await user.type(screen.getByLabelText(/Current Password/i), "TempPass1234!");
    await user.type(screen.getByLabelText(/^New Password/i), "NewStrongPass99!");
    await user.type(screen.getByLabelText(/Confirm New Password/i), "DifferentPass99!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    expect(
      await screen.findByText(/New password and confirmation do not match/i)
    ).toBeInTheDocument();
    expect(
      fetchSpy.mock.calls.filter(([u]) => String(u).includes("/change-password"))
    ).toHaveLength(0);

    // 2. Wrong current password 401 must remain inline and NOT log out
    await user.clear(screen.getByLabelText(/Confirm New Password/i));
    await user.type(screen.getByLabelText(/Confirm New Password/i), "NewStrongPass99!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    const matches = await screen.findAllByText(/Current password is incorrect/i);
    expect(matches.length).toBeGreaterThanOrEqual(1);
    expect(document.getElementById("current-password-error")).toHaveTextContent(
      "Current password is incorrect."
    );
    expect(
      screen.getByRole("heading", { name: "Password Update Required" })
    ).toBeInTheDocument();
    expect(window.localStorage.getItem("peniel_staff_token")).toBe("forced-jwt");
  });

  it("completes mandatory password change via direct login -> /me without an old-token /me probe, and keeps passwords out of storage/URL/history", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "old-jwt");
    window.history.replaceState({}, "", "/");

    let passwordChanged = false;

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const authHeader = init?.headers?.Authorization || "";

      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        if (!passwordChanged && authHeader === "Bearer old-jwt") {
          return mockJsonResponse({ data: FORCED_USER });
        }
        if (passwordChanged && authHeader === "Bearer fresh-jwt") {
          return mockJsonResponse({ data: ACTIVE_USER });
        }
        return mockJsonResponse({ message: "Invalid or expired session." }, 401);
      }
      if (url.includes("/api/v1/auth/change-password")) {
        passwordChanged = true;
        return mockJsonResponse({
          message: "Password updated successfully. Please sign in again.",
        });
      }
      if (url.includes("/api/v1/auth/login")) {
        return mockJsonResponse({
          data: { token: "fresh-jwt", user: ACTIVE_USER },
        });
      }
      if (url.includes("/api/v1/staff/complaints")) {
        return mockJsonResponse({
          data: [],
          pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
        });
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);
    await screen.findByRole("heading", { name: "Password Update Required" });

    await user.type(screen.getByLabelText(/Current Password/i), "TempPass1234!");
    await user.type(screen.getByLabelText(/^New Password/i), "RotatedPass2026!");
    await user.type(screen.getByLabelText(/Confirm New Password/i), "RotatedPass2026!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    expect(
      await screen.findByRole("navigation", { name: "Staff portal navigation" })
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
    expect(window.localStorage.getItem("peniel_staff_token")).toBe("fresh-jwt");

    // Verify NO old-token /auth/me probe occurred after change-password
    const meCalls = fetchSpy.mock.calls.filter(([u]) => String(u).includes("/api/v1/auth/me"));
    const oldTokenMeCalls = meCalls.filter(
      ([, init]) => init?.headers?.Authorization === "Bearer old-jwt"
    );
    const freshTokenMeCalls = meCalls.filter(
      ([, init]) => init?.headers?.Authorization === "Bearer fresh-jwt"
    );
    expect(oldTokenMeCalls).toHaveLength(1); // Only initial boot /me
    expect(freshTokenMeCalls).toHaveLength(1); // Verification /me with replacement token

    assertPasswordsAbsentEverywhere(memoryStorage, ["TempPass1234!", "RotatedPass2026!"]);
  });

  it("supports voluntary password change with token rotation and returns to previous safe staff destination", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "active-jwt");
    window.history.replaceState({}, "", "/feedback");

    let passwordChanged = false;

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const authHeader = init?.headers?.Authorization || "";

      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        if (!passwordChanged && authHeader === "Bearer active-jwt") {
          return mockJsonResponse({ data: ACTIVE_USER });
        }
        if (passwordChanged && authHeader === "Bearer rotated-voluntary-jwt") {
          return mockJsonResponse({ data: ACTIVE_USER });
        }
        return mockJsonResponse({ message: "Invalid or expired session." }, 401);
      }
      if (url.includes("/api/v1/auth/change-password")) {
        passwordChanged = true;
        return mockJsonResponse({ message: "Password updated." });
      }
      if (url.includes("/api/v1/auth/login")) {
        return mockJsonResponse({
          data: { token: "rotated-voluntary-jwt", user: ACTIVE_USER },
        });
      }
      if (url.includes("/api/v1/staff/feedback")) {
        return mockJsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 } },
        });
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);

    await screen.findByRole("navigation", { name: "Staff portal navigation" });

    await act(async () => {
      window.history.pushState({}, "", "/change-password");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(
      await screen.findByRole("heading", { name: "Change Password" })
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/change-password");

    await user.type(screen.getByLabelText(/Current Password/i), "OldPassword2026!");
    await user.type(screen.getByLabelText(/^New Password/i), "VoluntaryPass2026!");
    await user.type(screen.getByLabelText(/Confirm New Password/i), "VoluntaryPass2026!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    await waitFor(() => {
      expect(window.location.pathname).toBe("/feedback");
    });
    expect(window.localStorage.getItem("peniel_staff_token")).toBe("rotated-voluntary-jwt");

    const oldTokenMeCalls = fetchSpy.mock.calls.filter(
      ([u, init]) =>
        String(u).includes("/api/v1/auth/me") &&
        init?.headers?.Authorization === "Bearer active-jwt"
    );
    expect(oldTokenMeCalls).toHaveLength(1);
    assertPasswordsAbsentEverywhere(memoryStorage, ["OldPassword2026!", "VoluntaryPass2026!"]);
  });

  it("prevents logout during in-flight voluntary password-change reauthentication from restoring the session or navigating back into /staff", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "active-jwt");
    window.history.replaceState({}, "", "/feedback");

    let resolveReauthLogin;
    let resolveReauthMe;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      const authHeader = init?.headers?.Authorization || "";

      if (url.includes("/api/v1/complaints/categories")) {
        return Promise.resolve(mockJsonResponse({ data: [] }));
      }
      if (url.includes("/api/v1/auth/me")) {
        if (authHeader === "Bearer active-jwt") {
          return Promise.resolve(mockJsonResponse({ data: ACTIVE_USER }));
        }
        return new Promise((resolve) => {
          resolveReauthMe = resolve;
        });
      }
      if (url.includes("/api/v1/auth/change-password")) {
        return Promise.resolve(mockJsonResponse({ message: "Password updated." }));
      }
      if (url.includes("/api/v1/auth/login")) {
        return new Promise((resolve) => {
          resolveReauthLogin = resolve;
        });
      }
      if (url.includes("/api/v1/staff/feedback")) {
        return Promise.resolve(
          mockJsonResponse({
            data: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 } },
          })
        );
      }
      return Promise.resolve(mockJsonResponse({ data: {} }));
    });

    render(<App />);
    await screen.findByRole("navigation", { name: "Staff portal navigation" });

    // Navigate to /change-password preserving /feedback as return path
    await act(async () => {
      window.history.pushState({}, "", "/change-password");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await screen.findByRole("heading", { name: "Change Password" });

    await user.type(screen.getByLabelText(/Current Password/i), "OldPassword2026!");
    await user.type(screen.getByLabelText(/^New Password/i), "RaceGuardPass2026!");
    await user.type(screen.getByLabelText(/Confirm New Password/i), "RaceGuardPass2026!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    // Wait until reauth login is in flight
    await waitFor(() => {
      expect(typeof resolveReauthLogin).toBe("function");
    });

    // User clicks Sign Out from StaffPortalHeader while reauth is still pending
    await user.click(screen.getByRole("button", { name: /New Front Desk/i }));
    await user.click(screen.getByRole("menuitem", { name: "Sign Out" }));

    expect(await screen.findByText("Sign in to Staff Portal")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/login");
    expect(window.localStorage.getItem("peniel_staff_token")).toBeNull();

    // Now resolve the stale in-flight login response
    resolveReauthLogin(
      mockJsonResponse({ data: { token: "stale-replacement-jwt", user: ACTIVE_USER } })
    );
    // Give microtasks a chance to flush
    await Promise.resolve();
    await Promise.resolve();
    if (resolveReauthMe) {
      resolveReauthMe(mockJsonResponse({ data: ACTIVE_USER }));
    }
    await new Promise((r) => setTimeout(r, 20));

    // Must STILL be logged out on /login with no resurrected token or staff shell
    expect(window.location.pathname).toBe("/login");
    expect(window.localStorage.getItem("peniel_staff_token")).toBeNull();
    expect(screen.getByText("Sign in to Staff Portal")).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Staff portal navigation" })
    ).not.toBeInTheDocument();
  });

  it("does not override deliberate navigation when user navigates away during an in-flight voluntary password change", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "active-jwt");
    window.history.replaceState({}, "", "/feedback");

    let resolveReauthLogin;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      const authHeader = init?.headers?.Authorization || "";

      if (url.includes("/api/v1/complaints/categories")) {
        return Promise.resolve(mockJsonResponse({ data: [] }));
      }
      if (url.includes("/api/v1/auth/me")) {
        return Promise.resolve(mockJsonResponse({ data: ACTIVE_USER }));
      }
      if (url.includes("/api/v1/auth/change-password")) {
        return Promise.resolve(mockJsonResponse({ message: "Password updated." }));
      }
      if (url.includes("/api/v1/auth/login")) {
        return new Promise((resolve) => {
          resolveReauthLogin = resolve;
        });
      }
      if (url.includes("/api/v1/staff/feedback")) {
        return Promise.resolve(
          mockJsonResponse({
            data: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 } },
          })
        );
      }
      if (url.includes("/api/v1/staff/complaints")) {
        return Promise.resolve(
          mockJsonResponse({
            data: [],
            pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
          })
        );
      }
      if (authHeader === "Bearer fresh-nav-jwt") {
        return Promise.resolve(mockJsonResponse({ data: ACTIVE_USER }));
      }
      return Promise.resolve(mockJsonResponse({ data: {} }));
    });

    render(<App />);
    await screen.findByRole("navigation", { name: "Staff portal navigation" });

    // Start from /feedback -> navigate to /change-password
    await act(async () => {
      window.history.pushState({}, "", "/change-password");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await screen.findByRole("heading", { name: "Change Password" });

    await user.type(screen.getByLabelText(/Current Password/i), "OldPassword2026!");
    await user.type(screen.getByLabelText(/^New Password/i), "NavGuardPass2026!");
    await user.type(screen.getByLabelText(/Confirm New Password/i), "NavGuardPass2026!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    await waitFor(() => {
      expect(typeof resolveReauthLogin).toBe("function");
    });

    // Deliberately navigate to Complaints (/complaints) while reauth is in flight
    await user.click(screen.getByRole("button", { name: "Complaints" }));

    await waitFor(() => {
      expect(window.location.pathname).toBe("/complaints");
    });

    // Resolve the in-flight login; it must NOT yank the user back to /feedback
    resolveReauthLogin(
      mockJsonResponse({ data: { token: "fresh-nav-jwt", user: ACTIVE_USER } })
    );
    await waitFor(() => {
      expect(window.localStorage.getItem("peniel_staff_token")).toBe("fresh-nav-jwt");
    });
    expect(window.location.pathname).toBe("/complaints");
  });

  it.each([
    ["401 invalid credentials", () => Promise.resolve(mockJsonResponse({ message: "Invalid email or password." }, 401))],
    ["429 rate limited", () => Promise.resolve(mockJsonResponse({ message: "Too many requests." }, 429))],
    ["500 server error", () => Promise.resolve(mockJsonResponse({ message: "Server error." }, 500))],
    ["network rejection", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])(
    "clears invalid session and shows recovery notice when reauthentication fails (%s)",
    async (_label, loginFailureImpl) => {
      const user = userEvent.setup();
      window.localStorage.setItem("peniel_staff_token", "forced-jwt");
      window.history.replaceState({}, "", "/");

      vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
        const url = String(input);
        if (url.includes("/api/v1/complaints/categories")) {
          return Promise.resolve(mockJsonResponse({ data: [] }));
        }
        if (url.includes("/api/v1/auth/me")) {
          return Promise.resolve(mockJsonResponse({ data: FORCED_USER }));
        }
        if (url.includes("/api/v1/auth/change-password")) {
          return Promise.resolve(mockJsonResponse({ message: "Password updated." }));
        }
        if (url.includes("/api/v1/auth/login")) {
          return loginFailureImpl();
        }
        return Promise.resolve(mockJsonResponse({ data: {} }));
      });

      render(<App />);
      await screen.findByRole("heading", { name: "Password Update Required" });

      await user.type(screen.getByLabelText(/Current Password/i), "TempPass1234!");
      await user.type(screen.getByLabelText(/^New Password/i), "RecoveryPass2026!");
      await user.type(screen.getByLabelText(/Confirm New Password/i), "RecoveryPass2026!");
      await user.click(screen.getByRole("button", { name: "Update Password" }));

      expect(await screen.findByText("Sign in to Staff Portal")).toBeInTheDocument();
      expect(
        screen.getByText(/Password updated successfully\. Please sign in with your new password\./i)
      ).toBeInTheDocument();
      expect(window.location.pathname).toBe("/login");
      expect(window.localStorage.getItem("peniel_staff_token")).toBeNull();
    }
  );

  it("does not persist the replacement token when post-login /me verification fails", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "forced-jwt");
    window.history.replaceState({}, "", "/");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const authHeader = init?.headers?.Authorization || "";

      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        if (authHeader === "Bearer forced-jwt") {
          return mockJsonResponse({ data: FORCED_USER });
        }
        return mockJsonResponse({ message: "Service unavailable" }, 503);
      }
      if (url.includes("/api/v1/auth/change-password")) {
        return mockJsonResponse({ message: "Password updated." });
      }
      if (url.includes("/api/v1/auth/login")) {
        return mockJsonResponse({ data: { token: "unverified-jwt", user: ACTIVE_USER } });
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);
    await screen.findByRole("heading", { name: "Password Update Required" });

    await user.type(screen.getByLabelText(/Current Password/i), "TempPass1234!");
    await user.type(screen.getByLabelText(/^New Password/i), "MeFailPass2026!");
    await user.type(screen.getByLabelText(/Confirm New Password/i), "MeFailPass2026!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    expect(await screen.findByText("Sign in to Staff Portal")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/login");
    expect(window.localStorage.getItem("peniel_staff_token")).toBeNull();
  });

  it("does not unlock staff routes if /me still returns mustChangePassword: true", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "forced-jwt");
    window.history.replaceState({}, "", "/");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: FORCED_USER });
      }
      if (url.includes("/api/v1/auth/change-password")) {
        return mockJsonResponse({ message: "Password updated." });
      }
      if (url.includes("/api/v1/auth/login")) {
        return mockJsonResponse({ data: { token: "still-forced-jwt", user: FORCED_USER } });
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);
    await screen.findByRole("heading", { name: "Password Update Required" });

    await user.type(screen.getByLabelText(/Current Password/i), "TempPass1234!");
    await user.type(screen.getByLabelText(/^New Password/i), "StillForced2026!");
    await user.type(screen.getByLabelText(/Confirm New Password/i), "StillForced2026!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    expect(await screen.findByText("Sign in to Staff Portal")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/login");
    expect(window.localStorage.getItem("peniel_staff_token")).toBeNull();
    expect(
      screen.queryByRole("navigation", { name: "Staff portal navigation" })
    ).not.toBeInTheDocument();
  });

  it("safely rejects a replacement login response missing a valid token without calling /me", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "forced-jwt");
    window.history.replaceState({}, "", "/");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: FORCED_USER });
      }
      if (url.includes("/api/v1/auth/change-password")) {
        return mockJsonResponse({ message: "Password updated." });
      }
      if (url.includes("/api/v1/auth/login")) {
        return mockJsonResponse({ data: { token: "   ", user: ACTIVE_USER } });
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);
    await screen.findByRole("heading", { name: "Password Update Required" });

    await user.type(screen.getByLabelText(/Current Password/i), "TempPass1234!");
    await user.type(screen.getByLabelText(/^New Password/i), "EmptyToken2026!");
    await user.type(screen.getByLabelText(/Confirm New Password/i), "EmptyToken2026!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    expect(await screen.findByText("Sign in to Staff Portal")).toBeInTheDocument();
    expect(window.localStorage.getItem("peniel_staff_token")).toBeNull();

    // Only the initial boot /auth/me should have been called
    const meCalls = fetchSpy.mock.calls.filter(([u]) => String(u).includes("/api/v1/auth/me"));
    expect(meCalls).toHaveLength(1);
  });

  it("rejects a replacement /me response whose user ID differs from the authenticated identity", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "forced-jwt");
    window.history.replaceState({}, "", "/");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const authHeader = init?.headers?.Authorization || "";

      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        if (authHeader === "Bearer forced-jwt") {
          return mockJsonResponse({ data: FORCED_USER });
        }
        return mockJsonResponse({
          data: { ...ACTIVE_USER, id: "u-different-account" },
        });
      }
      if (url.includes("/api/v1/auth/change-password")) {
        return mockJsonResponse({ message: "Password updated." });
      }
      if (url.includes("/api/v1/auth/login")) {
        return mockJsonResponse({
          data: { token: "mismatched-user-jwt", user: { ...ACTIVE_USER, id: "u-different-account" } },
        });
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);
    await screen.findByRole("heading", { name: "Password Update Required" });

    await user.type(screen.getByLabelText(/Current Password/i), "TempPass1234!");
    await user.type(screen.getByLabelText(/^New Password/i), "IdentityCheck2026!");
    await user.type(screen.getByLabelText(/Confirm New Password/i), "IdentityCheck2026!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    expect(await screen.findByText("Sign in to Staff Portal")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/login");
    expect(window.localStorage.getItem("peniel_staff_token")).toBeNull();
  });

  it("explicitly clears password fields and logs out on expired-session 401", async () => {
    const user = userEvent.setup();
    const onLogout = vi.fn();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({ message: "Invalid or expired session." }, 401)
    );

    render(
      <StaffChangePasswordPage
        token="expired-jwt"
        user={FORCED_USER}
        mandatory
        onPasswordChanged={vi.fn()}
        onLogout={onLogout}
      />
    );

    const currentInput = screen.getByLabelText(/Current Password/i);
    const newInput = screen.getByLabelText(/^New Password/i);
    const confirmInput = screen.getByLabelText(/Confirm New Password/i);

    await user.type(currentInput, "TempPass1234!");
    await user.type(newInput, "ExpiredSession2026!");
    await user.type(confirmInput, "ExpiredSession2026!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    await waitFor(() => {
      expect(onLogout).toHaveBeenCalledTimes(1);
    });
    expect(onLogout).toHaveBeenCalledWith("Your session has expired. Please sign in again.");
    expect(currentInput).toHaveValue("");
    expect(newInput).toHaveValue("");
    expect(confirmInput).toHaveValue("");
  });

  it("allows Sign Out directly from the forced password-change screen and preserves single-flight logout", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "forced-jwt");
    window.history.replaceState({}, "", "/");

    const pushStateSpy = vi.spyOn(window.history, "pushState");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: FORCED_USER });
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);
    await screen.findByRole("heading", { name: "Password Update Required" });

    const signOutBtn = screen.getByRole("button", { name: "Sign Out" });
    await user.click(signOutBtn);

    expect(await screen.findByText("Sign in to Staff Portal")).toBeInTheDocument();
    expect(window.localStorage.getItem("peniel_staff_token")).toBeNull();
    expect(window.location.pathname).toBe("/login");
    expect(
      pushStateSpy.mock.calls.filter(([, , url]) => url === "/login")
    ).toHaveLength(1);
  });

  it("Phase 3A-FIX: restores focus to #current-password after an async 401 wrong-current-password response once submitting ends", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "active-jwt");
    window.history.replaceState({}, "", "/change-password");

    let resolveChangePw;
    const pendingChangePw = new Promise((resolve) => {
      resolveChangePw = resolve;
    });

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/v1/auth/me")) {
        return Promise.resolve(mockJsonResponse({ data: ACTIVE_USER }));
      }
      if (url.includes("/api/v1/auth/change-password")) {
        return pendingChangePw;
      }
      return Promise.resolve(mockJsonResponse({ data: {} }));
    });

    render(<App />);
    await screen.findByRole("heading", { name: "Change Password" });

    const currentInput = screen.getByLabelText(/Current Password/i);
    const newInput = screen.getByLabelText(/^New Password/i);
    const confirmInput = screen.getByLabelText(/Confirm New Password/i);

    await user.type(currentInput, "WrongOldPass!2026");
    await user.type(newInput, "ValidNewPass!2026");
    await user.type(confirmInput, "ValidNewPass!2026");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    // While submitting, input is disabled
    expect(currentInput).toBeDisabled();

    // Simulate async 401 wrong current password
    resolveChangePw(mockJsonResponse({ message: "Current password is incorrect." }, 401));

    await waitFor(() => {
      expect(currentInput).toBeEnabled();
      expect(currentInput).toHaveAttribute("aria-invalid", "true");
      expect(currentInput).toHaveFocus();
    });

    expect(screen.getAllByText("Current password is incorrect.").length).toBeGreaterThanOrEqual(1);
    expect(window.localStorage.getItem("peniel_staff_token")).toBe("active-jwt");
    expect(window.location.pathname).toBe("/change-password");
  });
});
