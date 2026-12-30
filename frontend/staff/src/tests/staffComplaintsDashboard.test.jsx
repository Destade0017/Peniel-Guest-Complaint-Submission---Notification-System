import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../StaffApp.jsx";
import {
  CANONICAL_DEPARTMENT_OPTIONS,
  StaffDashboardPage,
} from "../pages/StaffDashboardPage.jsx";
import { StaffOverviewPage } from "../pages/StaffOverviewPage.jsx";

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
  {
    id: "cmp-103",
    reference: "PNL-20261214-CCC303",
    guestName: "Anonymised",
    anonymisedAt: "2026-12-15T10:00:00.000Z",
    roomNumber: "E-101",
    block: "EBENEZER",
    category: "SECURITY",
    categoryLabel: "Security",
    departmentKey: "SECURITY",
    subject: "Keycard access check requested",
    status: "CLOSED",
    awaitingGuestCommunication: false,
    escalationRequestedAt: null,
    escalationAcknowledgedAt: null,
    createdAt: "2026-12-14T09:00:00.000Z",
    updatedAt: "2026-12-14T15:00:00.000Z",
  },
];

const SAMPLE_FEEDBACK = [
  {
    id: "fb-201",
    reference: "FDB-20261216-001",
    topic: "SERVICE",
    roomNumber: "B-205",
    status: "NEW",
    createdAt: "2026-12-16T09:15:00.000Z",
    updatedAt: "2026-12-16T09:15:00.000Z",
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

describe("Phase 3 — Operations Overview, Complaints Queue & URL Routing", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    installMemoryLocalStorage();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/");
  });

  it("renders Operations Overview for Management/Front Desk with exact API metrics, Needs Attention, and non-fabricated Recent Records", async () => {
    const user = userEvent.setup();
    const onNavigateComplaints = vi.fn();
    const onSelectComplaint = vi.fn();
    const onSelectFeedback = vi.fn();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/v1/staff/complaints") {
        if (url.searchParams.get("status") === "SUBMITTED") {
          return mockJsonResponse({
            data: [SAMPLE_COMPLAINTS[1]],
            pagination: { page: 1, pageSize: 1, total: 7, totalPages: 7 },
          });
        }
        if (url.searchParams.get("status") === "RESOLUTION_SUBMITTED") {
          return mockJsonResponse({
            data: [],
            pagination: { page: 1, pageSize: 1, total: 4, totalPages: 4 },
          });
        }
        return mockJsonResponse({
          data: SAMPLE_COMPLAINTS,
          pagination: { page: 1, pageSize: 20, total: 42, totalPages: 3 },
        });
      }
      if (url.pathname === "/api/v1/staff/feedback") {
        return mockJsonResponse({
          data: {
            items: SAMPLE_FEEDBACK,
            pagination: { page: 1, pageSize: 5, total: 6, totalPages: 2 },
          },
        });
      }
      return mockJsonResponse({ data: {} });
    });

    render(
      <StaffOverviewPage
        token="mgmt-jwt"
        user={MGMT_USER}
        onSelectComplaint={onSelectComplaint}
        onSelectFeedback={onSelectFeedback}
        onNavigateComplaints={onNavigateComplaints}
        onNavigateFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByRole("heading", { name: "Operations Overview" })).toBeInTheDocument();
    const metrics = await screen.findByRole("region", { name: "Operations overview metrics" });
    expect(await within(metrics).findByText("42")).toBeInTheDocument();
    expect(within(metrics).getByText("Total Complaints")).toBeInTheDocument();
    expect(within(metrics).getByText("Pending Review")).toBeInTheDocument();
    const pendingCaption = within(metrics).getByText("Resolution submitted");
    expect(pendingCaption).toBeInTheDocument();
    expect(pendingCaption).not.toHaveClass("truncate");
    expect(pendingCaption).toHaveClass("break-words");
    expect(within(metrics).getByText("4")).toBeInTheDocument();
    expect(within(metrics).queryByText("Escalated")).not.toBeInTheDocument();
    expect(within(metrics).getByText("Awaiting Triage")).toBeInTheDocument();
    expect(within(metrics).getByText("7")).toBeInTheDocument();
    expect(within(metrics).getByText("New Feedback")).toBeInTheDocument();
    expect(within(metrics).getByText("6")).toBeInTheDocument();

    // Needs Attention shows open items only (excludes CLOSED cmp-103) and no Escalated badges
    const needsAttentionHeading = screen.getByRole("heading", { name: "Needs Attention" });
    const needsAttentionHeader = needsAttentionHeading.parentElement.parentElement;
    expect(needsAttentionHeader).toHaveClass("flex-col", "min-[380px]:flex-row");
    expect(within(needsAttentionHeader).getByText("Latest 20 cases")).toBeInTheDocument();

    const attentionTable = screen.getByRole("table", { name: "Complaints needing attention" });
    expect(within(attentionTable).getByText("PNL-20261216-AAA101")).toBeInTheDocument();
    expect(within(attentionTable).getByText("PNL-20261215-BBB202")).toBeInTheDocument();
    expect(within(attentionTable).queryByText("PNL-20261214-CCC303")).not.toBeInTheDocument();
    expect(within(attentionTable).queryByText("Escalated")).not.toBeInTheDocument();

    // Recent Records shows real records without fake staff names or priority badges
    const recentAside = screen.getByRole("complementary", { name: "Recent Records" });
    expect(within(recentAside).getByText("Guest Feedback")).toBeInTheDocument();
    expect(within(recentAside).queryByText(/A\. Okafor/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/All Priority/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/High Priority/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /View All Complaints/i }));
    expect(onNavigateComplaints).toHaveBeenCalledTimes(1);

    await user.click(within(attentionTable).getByText("PNL-20261216-AAA101"));
    expect(onSelectComplaint).toHaveBeenCalledWith("cmp-101");

    await user.click(within(recentAside).getByText("Guest Feedback"));
    expect(onSelectFeedback).toHaveBeenCalledWith("fb-201");
  });

  it("renders department-scoped Operations Overview without Pending Review or Awaiting Triage metrics", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/v1/staff/complaints") {
        const status = url.searchParams.get("status");
        if (status === "ASSIGNED") {
          return mockJsonResponse({
            data: [],
            pagination: { page: 1, pageSize: 1, total: 2, totalPages: 2 },
          });
        }
        if (status === "IN_PROGRESS") {
          return mockJsonResponse({
            data: [SAMPLE_COMPLAINTS[0]],
            pagination: { page: 1, pageSize: 1, total: 3, totalPages: 3 },
          });
        }
        return mockJsonResponse({
          data: [SAMPLE_COMPLAINTS[0]],
          pagination: { page: 1, pageSize: 20, total: 5, totalPages: 1 },
        });
      }
      if (url.pathname === "/api/v1/staff/feedback") {
        return mockJsonResponse({
          data: {
            items: [],
            pagination: { page: 1, pageSize: 5, total: 1, totalPages: 1 },
          },
        });
      }
      return mockJsonResponse({ data: {} });
    });

    render(
      <StaffOverviewPage
        token="dept-jwt"
        user={DEPT_USER}
        onSelectComplaint={vi.fn()}
        onSelectFeedback={vi.fn()}
        onNavigateComplaints={vi.fn()}
        onNavigateFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const metrics = await screen.findByRole("region", { name: "Operations overview metrics" });
    expect(await within(metrics).findByText("Assigned Complaints")).toBeInTheDocument();
    expect(within(metrics).getByText("5")).toBeInTheDocument();
    expect(within(metrics).getByText("Awaiting Start")).toBeInTheDocument();
    expect(within(metrics).getByText("In Progress")).toBeInTheDocument();
    expect(within(metrics).queryByText("Escalated")).not.toBeInTheDocument();
    expect(within(metrics).queryByText("Pending Review")).not.toBeInTheDocument();
    expect(within(metrics).queryByText("Awaiting Triage")).not.toBeInTheDocument();
    expect(screen.queryByText(/chidi@example\.com/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\+2348011122233/)).not.toBeInTheDocument();
  });

  it("renders Complaints Queue for Management with canonical 10 departments (excluding Front Desk), anonymised badge, zero guest email/phone clutter, and pagination metadata", async () => {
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

    expect(screen.getByLabelText("Loading records")).toBeInTheDocument();
    expect(await screen.findAllByText("PNL-20261216-AAA101")).not.toHaveLength(0);
    expect(screen.getAllByText("Air conditioner leaking onto floor")).not.toHaveLength(0);
    expect(screen.getByText("Anonymised Guest")).toBeInTheDocument();
    expect(
      screen.getByText(/Showing 1–20 of 42 complaints · Page 1 of 3/i)
    ).toBeInTheDocument();
    // Guest contact details belong on Detail page, never cluttering the queue table
    expect(screen.queryByText(/chidi@example\.com/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\+2348011122233/)).not.toBeInTheDocument();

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

  it("renders Complaints Queue for Front Desk with department filter", async () => {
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
    expect(screen.queryByText("Escalated")).not.toBeInTheDocument();
    expect(screen.getAllByText("Awaiting Update").length).toBeGreaterThanOrEqual(1);
  });

  it("renders backend-scoped list for Department users without department selector, escalation flags, or guest email/phone", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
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
    expect(screen.getAllByText("Chidi Okafor")).not.toHaveLength(0);
    expect(screen.queryByLabelText("Filter by department")).not.toBeInTheDocument();
    expect(screen.queryByText(/chidi@example\.com/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\+2348011122233/)).not.toBeInTheDocument();
    expect(screen.queryByText("Escalated")).not.toBeInTheDocument();
    expect(screen.queryByText("Awaiting Update")).not.toBeInTheDocument();

    const calledUrl = String(fetchSpy.mock.calls[0][0]);
    expect(calledUrl).not.toContain("departmentKey=");
  });

  it("filters via D3 underline status tabs and department select, resets page to 1, and preserves filters across pagination", async () => {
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

    const desktopPagination = await screen.findByRole("navigation", {
      name: "Complaints pagination",
    });
    expect(within(desktopPagination).getByText(/Page 1 of 3/i)).toBeInTheDocument();
    expect(within(desktopPagination).getByText(/Showing 1–20 of 45 complaints/i)).toBeInTheDocument();
    expect(screen.queryByText(/Rows per page/i)).not.toBeInTheDocument();
    expect(String(fetchSpy.mock.calls[0][0])).toContain("pageSize=20");

    await user.click(within(desktopPagination).getByRole("button", { name: "Next" }));
    await waitFor(() => {
      const pag = screen.getByRole("navigation", { name: "Complaints pagination" });
      expect(within(pag).getByText(/Page 2 of 3/i)).toBeInTheDocument();
    });
    expect(String(fetchSpy.mock.calls[1][0])).toContain("page=2");

    await user.click(
      within(screen.getByRole("navigation", { name: "Complaints pagination" })).getByRole(
        "button",
        { name: "Previous" }
      )
    );
    await waitFor(() => {
      const pag = screen.getByRole("navigation", { name: "Complaints pagination" });
      expect(within(pag).getByText(/Page 1 of 3/i)).toBeInTheDocument();
    });
    expect(String(fetchSpy.mock.calls[2][0])).toContain("page=1");

    await user.click(
      within(screen.getByRole("navigation", { name: "Complaints pagination" })).getByRole(
        "button",
        { name: "Next" }
      )
    );
    await waitFor(() => {
      const pag = screen.getByRole("navigation", { name: "Complaints pagination" });
      expect(within(pag).getByText(/Page 2 of 3/i)).toBeInTheDocument();
    });

    const statusTabs = screen.getByRole("tablist", { name: "Filter complaints by status" });
    await user.click(within(statusTabs).getByRole("tab", { name: /In Progress/i }));
    await waitFor(() => {
      const pag = screen.getByRole("navigation", { name: "Complaints pagination" });
      expect(within(pag).getByText(/Page 1 of 3/i)).toBeInTheDocument();
    });
    const statusCallUrl = String(fetchSpy.mock.calls[4][0]);
    expect(statusCallUrl).toContain("status=IN_PROGRESS");
    expect(statusCallUrl).toContain("page=1");

    await user.selectOptions(screen.getByLabelText("Filter by department"), "FACILITY");
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(6));
    const deptCallUrl = String(fetchSpy.mock.calls[5][0]);
    expect(deptCallUrl).toContain("status=IN_PROGRESS");
    expect(deptCallUrl).toContain("departmentKey=FACILITY");
    expect(deptCallUrl).toContain("page=1");

    await user.click(
      within(screen.getByRole("navigation", { name: "Complaints pagination" })).getByRole(
        "button",
        { name: "Next" }
      )
    );
    await waitFor(() => {
      const pag = screen.getByRole("navigation", { name: "Complaints pagination" });
      expect(within(pag).getByText(/Page 2 of 3/i)).toBeInTheDocument();
    });
    const page2FilteredUrl = String(fetchSpy.mock.calls[6][0]);
    expect(page2FilteredUrl).toContain("status=IN_PROGRESS");
    expect(page2FilteredUrl).toContain("departmentKey=FACILITY");
    expect(page2FilteredUrl).toContain("page=2");
  });

  it("supports honest page-scoped search with scope label, active filter chips, and Clear all", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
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

    expect(await screen.findAllByText("PNL-20261216-AAA101")).not.toHaveLength(0);
    expect(screen.getByRole("table", { name: "Guest complaints queue" })).toBeInTheDocument();

    const searchInput = screen.getByLabelText("Filter loaded complaints");
    expect(searchInput).toHaveAttribute(
      "placeholder",
      "Filter this page by ref, issue, guest, or room..."
    );

    await user.type(searchInput, "Amaka");
    expect(screen.getByText("Filtering loaded page (1 of 3 shown)")).toBeInTheDocument();
    expect(screen.getAllByText("PNL-20261215-BBB202")).not.toHaveLength(0);
    expect(screen.queryByText("PNL-20261216-AAA101")).not.toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, "nonexistent-query-xyz");
    expect(screen.getByText("No matching complaints on this page")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(searchInput).toHaveValue("");
    expect(await screen.findAllByText("PNL-20261216-AAA101")).not.toHaveLength(0);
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

    expect(screen.getByRole("button", { name: "Refresh" })).toBeDisabled();
    const tabs = screen.getByRole("tablist", { name: "Filter complaints by status" });
    expect(within(tabs).getByRole("tab", { name: "Rejected" })).toBeDisabled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    resolvePending(
      mockJsonResponse({
        data: [SAMPLE_COMPLAINTS[0]],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })
    );
    await screen.findAllByText("PNL-20261216-AAA101");

    await user.click(within(tabs).getByRole("tab", { name: "Rejected" }));
    expect(await screen.findByText("Database temporarily unavailable.")).toBeInTheDocument();
    expect(within(tabs).getByRole("tab", { name: /Rejected/i })).toHaveAttribute(
      "aria-selected",
      "true"
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No complaints found")).toBeInTheDocument();
    expect(String(fetchSpy.mock.calls[2][0])).toContain("status=REJECTED");
  });

  it("supports / -> /complaints -> /complaints/:id -> Back to Complaints, popstate Back/Forward, and direct /complaints refresh", async () => {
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
          pagination: { page: 1, pageSize: 20, total: 3, totalPages: 1 },
        });
      }
      if (url.includes("/api/v1/staff/feedback")) {
        return mockJsonResponse({
          data: { items: SAMPLE_FEEDBACK, pagination: { page: 1, pageSize: 5, total: 1, totalPages: 1 } },
        });
      }
      return mockJsonResponse({ data: {} });
    });

    const { unmount } = render(<App />);

    // Starts on Operations Overview (/)
    expect(await screen.findByRole("heading", { name: "Operations Overview" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /View All Complaints/i }));

    await waitFor(() => {
      expect(window.location.pathname).toBe("/complaints");
    });
    expect(await screen.findByRole("heading", { name: "Complaints" })).toBeInTheDocument();

    // Open complaint from queue
    const refMatches = await screen.findAllByText("PNL-20261216-AAA101");
    await user.click(refMatches[0]);

    await waitFor(() => {
      expect(window.location.pathname).toBe("/complaints/cmp-101");
    });
    expect(
      await screen.findByText("Water is dripping steadily from the bedroom split AC unit.")
    ).toBeInTheDocument();

    // Back to Complaints returns to /complaints (NOT /)
    await user.click(screen.getByRole("button", { name: /Back to Complaints/i }));
    await waitFor(() => {
      expect(window.location.pathname).toBe("/complaints");
    });

    // Browser Back via popstate returns to /
    act(() => {
      window.history.replaceState({}, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(await screen.findByRole("heading", { name: "Operations Overview" })).toBeInTheDocument();

    // Direct refresh on /complaints
    unmount();
    window.history.replaceState({}, "", "/complaints");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Complaints" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/complaints");
  });

  it("handles invalid/inaccessible complaint URLs safely and invokes centralized logout on detail 401", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("peniel_staff_token", "mgmt-jwt");
    window.history.replaceState({}, "", "/complaints/nonexistent-id");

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
      expect(window.location.pathname).toBe("/complaints");
    });

    unmount();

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

  it("blocks direct /complaints and /complaints/:id access when mustChangePassword is true", async () => {
    window.localStorage.setItem("peniel_staff_token", "forced-jwt");
    window.history.replaceState({}, "", "/complaints");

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
});
