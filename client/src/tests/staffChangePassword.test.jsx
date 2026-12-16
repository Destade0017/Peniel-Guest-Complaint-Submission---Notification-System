import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App.jsx";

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
  };
  Object.defineProperty(window, "localStorage", {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
  return memoryStorage;
}

describe("Phase 9C-2 — Forced & Voluntary Staff Password Change", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    installMemoryLocalStorage();
    window.history.replaceState({}, "", "/staff");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/");
  });

  it("blocks normal staff routes when mustChangePassword is true, even on direct manual URL navigation", async () => {
    window.localStorage.setItem("peniel_staff_token", "forced-jwt");
    window.history.replaceState({}, "", "/staff/feedback");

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
    window.history.replaceState({}, "", "/staff");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: FORCED_USER });
      }
      if (url.includes("/api/v1/auth/change-password")) {
        return mockJsonResponse(
          { message: "Current password is incorrect." },
          401
        );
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

  it("completes mandatory password change with tokenVersion rotation, refreshes /me, and redirects to /staff", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "old-jwt");
    window.history.replaceState({}, "", "/staff");

    let passwordChanged = false;

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const authHeader = init?.headers?.Authorization || "";

      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        if (!passwordChanged) {
          return mockJsonResponse({ data: FORCED_USER });
        }
        // Simulate real backend: old JWT is revoked (401) after tokenVersion increment
        if (authHeader === "Bearer old-jwt") {
          return mockJsonResponse({ error: "Session revoked." }, 401);
        }
        if (authHeader === "Bearer fresh-jwt") {
          return mockJsonResponse({ data: ACTIVE_USER });
        }
        return mockJsonResponse({ error: "Unauthorized" }, 401);
      }
      if (url.includes("/api/v1/auth/change-password")) {
        passwordChanged = true;
        return mockJsonResponse({
          message: "Password updated successfully. Please sign in again.",
        });
      }
      if (url.includes("/api/v1/auth/login")) {
        return mockJsonResponse({
          data: {
            token: "fresh-jwt",
            user: ACTIVE_USER,
          },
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
    expect(window.location.pathname).toBe("/staff");
    expect(window.localStorage.getItem("peniel_staff_token")).toBe("fresh-jwt");

    const changeCalls = fetchSpy.mock.calls.filter(([u]) =>
      String(u).includes("/api/v1/auth/change-password")
    );
    expect(changeCalls).toHaveLength(1);
    expect(JSON.parse(changeCalls[0][1].body)).toEqual({
      currentPassword: "TempPass1234!",
      newPassword: "RotatedPass2026!",
    });
  });

  it("supports voluntary password change from Account menu and returns to previous safe staff destination", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "active-jwt");
    window.history.replaceState({}, "", "/staff/feedback");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: ACTIVE_USER });
      }
      if (url.includes("/api/v1/auth/change-password")) {
        return mockJsonResponse({ message: "Password updated." });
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

    await user.click(screen.getByRole("button", { name: /New Front Desk/i }));
    await user.click(screen.getByRole("menuitem", { name: "Change Password" }));

    expect(
      await screen.findByRole("heading", { name: "Change Password" })
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/staff/change-password");

    await user.type(screen.getByLabelText(/Current Password/i), "OldPassword2026!");
    await user.type(screen.getByLabelText(/^New Password/i), "VoluntaryPass2026!");
    await user.type(screen.getByLabelText(/Confirm New Password/i), "VoluntaryPass2026!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    await waitFor(() => {
      expect(window.location.pathname).toBe("/staff/feedback");
    });
  });

  it("allows Sign Out directly from the forced password-change screen", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "forced-jwt");
    window.history.replaceState({}, "", "/staff");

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

    await user.click(screen.getByRole("button", { name: "Sign Out" }));

    expect(await screen.findByText("Staff & Management Sign In")).toBeInTheDocument();
    expect(window.localStorage.getItem("peniel_staff_token")).toBeNull();
    expect(window.location.pathname).toBe("/staff/login");
  });
});
