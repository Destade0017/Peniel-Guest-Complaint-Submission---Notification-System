import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../StaffApp.jsx";
import {
  CANONICAL_DEPARTMENT_OPTIONS,
  StaffDashboardPage,
} from "../pages/StaffDashboardPage.jsx";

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

const FORCED_USER = {
  ...MGMT_USER,
  id: "u-forced",
  mustChangePassword: true,
};

const SAMPLE_COMPLAINTS = [
  {
    id: "cmp-101",
    reference: "PNL-20261216-AAA101",
    guestName: "Chidi Okafor",
    roomNumber: "E-302",
    block: "ELIM",
    phone: "+2348011122233",
    email: "chidi@example.com",
    category: "MAINTENANCE_FACILITIES",
    categoryLabel: "Maintenance & Facilities",
    departmentKey: "FACILITY",
    subject: "Air conditioner leaking onto floor",
    status: "IN_PROGRESS",
    awaitingGuestCommunication: true,
    escalationRequestedAt: "2026-12-16T08:00:00.000Z",
    escalationAcknowledgedAt: null,
    createdAt: "2026-12-16T07:30:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
  },
  {
    id: "cmp-102",
    reference: "PNL-20261215-BBB202",
    guestName: "Amaka Eze",
    roomNumber: "B-104",
    block: "BETHANY",
    phone: "+2348099988877",
    email: "amaka@example.com",
    category: "ROOM_CLEANLINESS_HOUSEKEEPING",
    categoryLabel: "Room Cleanliness & Housekeeping",
    departmentKey: "HOUSEKEEPING",
    subject: "Fresh towels requested for suite",
    status: "SUBMITTED",
    awaitingGuestCommunication: false,
    escalationRequestedAt: null,
    escalationAcknowledgedAt: null,
    createdAt: "2026-12-15T12:00:00.000Z",
    updatedAt: "2026-12-15T12:00:00.000Z",
  },
];

const SAMPLE_DETAIL = {
  ...SAMPLE_COMPLAINTS[0],
  description: "Water is dripping steadily from the bedroom split AC unit.",
  updates: [],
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

describe("Phase 9C-3 — Staff Complaints Dashboard & URL Routing", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    installMemoryLocalStorage();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/");
  });

  it("renders dashboard for Management with canonical 10 departments (excluding Front Desk), guest contacts, and server pagination metadata", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: SAMPLE_COMPLAINTS,
        pagination: { page: 1, pageSize: 20, total: 42, totalPages: 3 },
      })
    );

    render(
      <StaffDashboardPage
        token="mgmt-jwt"
        user={MGMT_USER}
        onSelectComplaint={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    // Loading skeleton shown initially
    expect(screen.getByLabelText("Loading records")).toBeInTheDocument();

    expect(await screen.findAllByText("PNL-20261216-AAA101")).not.toHaveLength(0);
    expect(screen.getAllByText("Air conditioner leaking onto floor")).not.toHaveLength(0);
    expect(screen.getAllByText(/chidi@example\.com/)).not.toHaveLength(0);
    expect(screen.getAllByText(/\+2348011122233/)).not.toHaveLength(0);
    expect(screen.getByText("Page 1 of 3 (42 total)")).toBeInTheDocument();

    // Canonical 10 departments present; FRONT_DESK excluded
    const deptSelect = screen.getByLabelText("Filter by department");
    const optionValues = within(deptSelect)
      .getAllByRole("option")
      .map((opt) => opt.value);
    expect(CANONICAL_DEPARTMENT_OPTIONS).toHaveLength(10);
    expect(optionValues).not.toContain("FRONT_DESK");
    expect(optionValues).toContain("PPCM");
    expect(optionValues).toContain("FACILITY");
    expect(optionValues).toContain("FOOD_AND_BEVERAGE");
  });

  it("renders dashboard for Front Desk with department filter and guest contact visibility", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: [SAMPLE_COMPLAINTS[0]],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
    );

    render(
      <StaffDashboardPage
        token="fd-jwt"
        user={FRONT_DESK_USER}
        onSelectComplaint={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findAllByText("PNL-20261216-AAA101")).not.toHaveLength(0);
    expect(screen.getByLabelText("Filter by department")).toBeInTheDocument();
    expect(screen.getAllByText(/chidi@example\.com/)).not.toHaveLength(0);
  });

  it("renders backend-scoped list for Department users without department selector or guest email/phone", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        // Even if phone/email were defensively present, DEPARTMENT view must never render them
        data: [SAMPLE_COMPLAINTS[0]],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
    );

    render(
      <StaffDashboardPage
        token="dept-jwt"
        user={DEPT_USER}
        onSelectComplaint={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findAllByText("PNL-20261216-AAA101")).not.toHaveLength(0);
    expect(screen.getAllByText("Chidi Okafor")).not.toHaveLength(0);
    expect(screen.queryByLabelText("Filter by department")).not.toBeInTheDocument();
    expect(screen.queryByText(/chidi@example\.com/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\+2348011122233/)).not.toBeInTheDocument();

    // Verify no departmentKey query param was sent by DEPARTMENT user
    const calledUrl = String(fetchSpy.mock.calls[0][0]);
    expect(calledUrl).not.toContain("departmentKey=");
  });

  it("filters by status and department, resets page to 1 on filter change, and preserves active filters across pagination", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input));
      const page = Number(url.searchParams.get("page") || "1");
      const pageSize = Number(url.searchParams.get("pageSize") || "20");
      return mockJsonResponse({
        data: [SAMPLE_COMPLAINTS[0]],
        pagination: { page, pageSize, total: 45, totalPages: 3 },
      });
    });

    render(
      <StaffDashboardPage
        token="mgmt-jwt"
        user={MGMT_USER}
        onSelectComplaint={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("Page 1 of 3 (45 total)");
    expect(screen.queryByText(/Rows per page/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Complaints per page/i)).not.toBeInTheDocument();
    expect(String(fetchSpy.mock.calls[0][0])).toContain("pageSize=20");

    // Advance to page 2
    await user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Page 2 of 3 (45 total)");
    expect(String(fetchSpy.mock.calls[1][0])).toContain("page=2");
    expect(String(fetchSpy.mock.calls[1][0])).toContain("pageSize=20");

    // Return to page 1 via Previous
    await user.click(screen.getByRole("button", { name: "Previous" }));
    await screen.findByText("Page 1 of 3 (45 total)");
    expect(String(fetchSpy.mock.calls[2][0])).toContain("page=1");
    expect(String(fetchSpy.mock.calls[2][0])).toContain("pageSize=20");

    // Advance to page 2 again before filtering
    await user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Page 2 of 3 (45 total)");

    // Select status filter -> must reset page to 1
    await user.selectOptions(screen.getByLabelText("Filter by status"), "IN_PROGRESS");
    await screen.findByText("Page 1 of 3 (45 total)");
    const statusCallUrl = String(fetchSpy.mock.calls[4][0]);
    expect(statusCallUrl).toContain("status=IN_PROGRESS");
    expect(statusCallUrl).toContain("page=1");
    expect(statusCallUrl).toContain("pageSize=20");

    // Select department filter -> keeps status and stays at page 1
    await user.selectOptions(screen.getByLabelText("Filter by department"), "FACILITY");
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(6));
    const deptCallUrl = String(fetchSpy.mock.calls[5][0]);
    expect(deptCallUrl).toContain("status=IN_PROGRESS");
    expect(deptCallUrl).toContain("departmentKey=FACILITY");
    expect(deptCallUrl).toContain("page=1");

    // Paginate to page 2 -> preserves both status and departmentKey
    await user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Page 2 of 3 (45 total)");
    const page2FilteredUrl = String(fetchSpy.mock.calls[6][0]);
    expect(page2FilteredUrl).toContain("status=IN_PROGRESS");
    expect(page2FilteredUrl).toContain("departmentKey=FACILITY");
    expect(page2FilteredUrl).toContain("page=2");
  });

  it("handles empty state, error state with retry preserving filters, and prevents duplicate requests while loading", async () => {
    const user = userEvent.setup();
    let resolvePending;
    let callNum = 0;

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      callNum += 1;
      if (callNum === 1) {
        return new Promise((resolve) => {
          resolvePending = resolve;
        });
      }
      if (callNum === 2) {
        return Promise.resolve(
          mockJsonResponse({ message: "Database temporarily unavailable." }, 503)
        );
      }
      return Promise.resolve(
        mockJsonResponse({
          data: [],
          pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
        })
      );
    });

    render(
      <StaffDashboardPage
        token="mgmt-jwt"
        user={MGMT_USER}
        onSelectComplaint={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    // Controls disabled while initial request is loading -> prevents duplicate requests
    expect(screen.getByRole("button", { name: "Refresh" })).toBeDisabled();
    expect(screen.getByLabelText("Filter by status")).toBeDisabled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    resolvePending(
      mockJsonResponse({
        data: [SAMPLE_COMPLAINTS[0]],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
    );
    await screen.findAllByText("PNL-20261216-AAA101");

    // Change filter -> triggers 503 error; selected filter is retained
    await user.selectOptions(screen.getByLabelText("Filter by status"), "REJECTED");
    expect(await screen.findByText("Database temporarily unavailable.")).toBeInTheDocument();
    expect(screen.getByLabelText("Filter by status")).toHaveValue("REJECTED");

    // Click Retry -> preserves REJECTED filter and recovers to EmptyState
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No complaints found")).toBeInTheDocument();
    expect(String(fetchSpy.mock.calls[2][0])).toContain("status=REJECTED");
  });

  it("supports clicking a complaint to /complaints/:id, browser Back/Forward, direct URL refresh, and feedback nav", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "mgmt-jwt");
    window.history.replaceState({}, "", "/");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: MGMT_USER });
      }
      if (url.includes("/api/v1/staff/complaints/cmp-101")) {
        return mockJsonResponse({ data: SAMPLE_DETAIL });
      }
      if (url.includes("/api/v1/staff/complaints")) {
        return mockJsonResponse({
          data: SAMPLE_COMPLAINTS,
          pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
        });
      }
      if (url.includes("/api/v1/staff/feedback")) {
        return mockJsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 } },
        });
      }
      return mockJsonResponse({ data: {} });
    });

    const { unmount } = render(<App />);

    // Click complaint row to open /complaints/cmp-101
    const refMatches = await screen.findAllByText("PNL-20261216-AAA101");
    await user.click(refMatches[0]);

    await waitFor(() => {
      expect(window.location.pathname).toBe("/complaints/cmp-101");
    });
    expect(
      await screen.findByText("Water is dripping steadily from the bedroom split AC unit.")
    ).toBeInTheDocument();

    // Browser Back via popstate returns to /staff dashboard
    act(() => {
      window.history.replaceState({}, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(await screen.findByRole("heading", { name: "Guest Complaints" })).toBeInTheDocument();

    // Browser Forward via popstate returns to /complaints/cmp-101
    act(() => {
      window.history.replaceState({}, "", "/complaints/cmp-101");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(
      await screen.findByText("Water is dripping steadily from the bedroom split AC unit.")
    ).toBeInTheDocument();

    // Existing Feedback navigation works from complaint detail
    await user.click(
      within(screen.getByRole("navigation", { name: "Staff portal navigation" })).getByRole(
        "button",
        { name: "Feedback" }
      )
    );
    await waitFor(() => {
      expect(window.location.pathname).toBe("/feedback");
    });

    // Simulate full page refresh directly on /complaints/cmp-101
    unmount();
    window.history.replaceState({}, "", "/complaints/cmp-101");
    render(<App />);
    expect(
      await screen.findByText("Water is dripping steadily from the bedroom split AC unit.")
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/complaints/cmp-101");
  });

  it("handles invalid/inaccessible complaint URLs safely and invokes centralized logout on detail 401", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "mgmt-jwt");
    window.history.replaceState({}, "", "/complaints/nonexistent-id");

    // 1. 404 invalid complaint shows safe error + Back to dashboard
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: MGMT_USER });
      }
      if (url.includes("/api/v1/staff/complaints/nonexistent-id")) {
        return mockJsonResponse({ message: "Complaint not found." }, 404);
      }
      if (url.includes("/api/v1/staff/complaints")) {
        return mockJsonResponse({
          data: [],
          pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
        });
      }
      return mockJsonResponse({ data: {} });
    });

    const { unmount } = render(<App />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Complaint not found.");
    await user.click(screen.getByRole("button", { name: /Back to Complaints/i }));
    await waitFor(() => {
      expect(window.location.pathname).toBe("/");
    });

    unmount();

    // 2. Detail 401 invokes centralized logout
    vi.restoreAllMocks();
    window.localStorage.setItem("peniel_staff_token", "expired-jwt");
    window.history.replaceState({}, "", "/complaints/cmp-101");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/complaints/categories")) {
        return mockJsonResponse({ data: [] });
      }
      if (url.includes("/api/v1/auth/me")) {
        return mockJsonResponse({ data: MGMT_USER });
      }
      if (url.includes("/api/v1/staff/complaints/cmp-101")) {
        return mockJsonResponse({ message: "Invalid or expired session." }, 401);
      }
      return mockJsonResponse({ data: {} });
    });

    render(<App />);

    expect(await screen.findByText("Sign in to Staff Portal")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/login");
    expect(window.localStorage.getItem("peniel_staff_token")).toBeNull();
  });

  it("blocks direct /complaints/:id access when mustChangePassword is true", async () => {
    window.localStorage.setItem("peniel_staff_token", "forced-jwt");
    window.history.replaceState({}, "", "/complaints/cmp-101");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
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

    expect(
      await screen.findByRole("heading", { name: "Password Update Required" })
    ).toBeInTheDocument();
    expect(
      fetchSpy.mock.calls.filter(([u]) => String(u).includes("/api/v1/staff/complaints"))
    ).toHaveLength(0);
  });

  it("renders role-aware operational summary cards for Management using only backend-provided values and hides escalation/communication cards for Department users", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: SAMPLE_COMPLAINTS,
        pagination: { page: 1, pageSize: 20, total: 42, totalPages: 3 },
      })
    );

    const { unmount } = render(
      <StaffDashboardPage
        token="mgmt-jwt"
        user={MGMT_USER}
        onSelectComplaint={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findAllByText("PNL-20261216-AAA101")).not.toHaveLength(0);
    const mgmtSummary = screen.getByRole("region", { name: "Complaints overview summary" });
    expect(within(mgmtSummary).getByText("Total Complaints")).toBeInTheDocument();
    expect(within(mgmtSummary).getByText("42")).toBeInTheDocument();
    expect(within(mgmtSummary).getByText("Active Queue")).toBeInTheDocument();
    expect(within(mgmtSummary).getByText("Awaiting Update")).toBeInTheDocument();
    expect(within(mgmtSummary).getByText("Escalated")).toBeInTheDocument();
    // Multi-page honesty captions
    expect(within(mgmtSummary).getByText("Open on this page")).toBeInTheDocument();
    expect(within(mgmtSummary).getByText("Guest follow-up (this page)")).toBeInTheDocument();
    expect(within(mgmtSummary).getByText("Unacknowledged (this page)")).toBeInTheDocument();

    unmount();

    // Department user sees department-scoped summary cards and NEVER sees Awaiting Update or Escalated
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: [SAMPLE_COMPLAINTS[0]],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
    );

    render(
      <StaffDashboardPage
        token="dept-jwt"
        user={DEPT_USER}
        onSelectComplaint={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findAllByText("PNL-20261216-AAA101")).not.toHaveLength(0);
    const deptSummary = screen.getByRole("region", { name: "Complaints overview summary" });
    expect(within(deptSummary).getByText("Assigned Total")).toBeInTheDocument();
    expect(within(deptSummary).getByText("In Progress")).toBeInTheDocument();
    expect(within(deptSummary).getByText("Resolution Review")).toBeInTheDocument();
    expect(within(deptSummary).queryByText("Awaiting Update")).not.toBeInTheDocument();
    expect(within(deptSummary).queryByText("Escalated")).not.toBeInTheDocument();
  });

  it("displays accessible filter region with active-filter chips, table caption, and clears active filters cleanly", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      mockJsonResponse({
        data: [SAMPLE_COMPLAINTS[0]],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
    );

    render(
      <StaffDashboardPage
        token="mgmt-jwt"
        user={MGMT_USER}
        onSelectComplaint={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findAllByText("PNL-20261216-AAA101")).not.toHaveLength(0);

    // Table caption and category visible across desktop & mobile views
    expect(screen.getByRole("table", { name: "Guest complaints queue" })).toBeInTheDocument();
    expect(screen.getAllByText("Maintenance & Facilities").length).toBeGreaterThanOrEqual(2);

    const filterRegion = screen.getByRole("region", { name: "Filter complaints" });
    expect(within(filterRegion).queryByText("Active filters:")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Filter by status"), "IN_PROGRESS");
    expect(await within(filterRegion).findByText("Status: In Progress")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Filter by department"), "FACILITY");
    expect(await within(filterRegion).findByText("Department: Facility")).toBeInTheDocument();

    await user.click(within(filterRegion).getByRole("button", { name: "Clear Filters" }));
    await waitFor(() => {
      expect(within(filterRegion).queryByText("Active filters:")).not.toBeInTheDocument();
    });
  });
});
