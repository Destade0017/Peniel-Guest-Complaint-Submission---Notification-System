import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../StaffApp.jsx";
import { StaffFeedbackListPage } from "../pages/StaffFeedbackListPage.jsx";

const MGMT_USER = {
  id: "u-mgmt",
  email: "management@peniel.example",
  role: "MANAGEMENT",
  departmentKey: null,
  displayName: "Management",
  isActive: true,
};

const DEPT_USER = {
  id: "u-dept",
  email: "facility@peniel.example",
  role: "DEPARTMENT",
  departmentKey: "FACILITY",
  displayName: "Facility Department",
  isActive: true,
};

const SAMPLE_ITEMS = [
  {
    id: "fb-1",
    reference: "PFB-20261216-AAA111",
    kind: "COMPLIMENT",
    topic: "Food",
    message: "Breakfast buffet was fresh and staff were attentive.",
    rating: 5,
    guestName: "Adaeze Nwosu",
    email: "adaeze@example.com",
    phone: "+2348099911122",
    roomNumber: "E-204",
    block: "EBENEZER",
    status: "NEW",
    version: 1,
    createdAt: "2026-12-16T09:30:00.000Z",
    updatedAt: "2026-12-16T09:30:00.000Z",
    activities: [
      {
        id: "act-1",
        action: "FEEDBACK_SUBMITTED",
        fromStatus: null,
        toStatus: "NEW",
        note: null,
        actorLabel: "Guest Portal",
        actorRole: null,
        createdAt: "2026-12-16T09:30:00.000Z",
      },
    ],
  },
  {
    id: "fb-2",
    reference: "PFB-20261216-BBB222",
    kind: "SUGGESTION",
    topic: "Security",
    message: "Please add brighter motion lights near the back gate.",
    rating: null,
    guestName: null,
    email: null,
    phone: null,
    roomNumber: null,
    block: null,
    status: "REVIEWED",
    version: 2,
    createdAt: "2026-12-15T14:00:00.000Z",
    updatedAt: "2026-12-15T14:00:00.000Z",
    activities: [],
  },
];

function mockJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function makeFeedbackMock({
  items = SAMPLE_ITEMS,
  summary = { NEW: 1, ACTION_REQUIRED: 0, REVIEWED: 1 },
  detailMap = null,
} = {}) {
  const details =
    detailMap ||
    Object.fromEntries(items.map((item) => [item.id, item]));

  return async (url) => {
    const parsed = new URL(url, "http://localhost");
    const pathname = parsed.pathname;

    if (pathname.startsWith("/api/v1/staff/feedback/")) {
      const id = decodeURIComponent(pathname.replace("/api/v1/staff/feedback/", "").split("/")[0]);
      const found = details[id];
      if (!found) return mockJsonResponse({ message: "Not found" }, 404);
      return mockJsonResponse({ data: found });
    }

    if (pathname === "/api/v1/staff/feedback") {
      const pageSize = Number(parsed.searchParams.get("pageSize") || 20);
      const status = parsed.searchParams.get("status") || "";
      if (pageSize === 1 && status) {
        return mockJsonResponse({
          data: {
            items: [],
            pagination: {
              page: 1,
              pageSize: 1,
              total: summary[status] ?? 0,
              totalPages: (summary[status] ?? 0) > 0 ? 1 : 0,
            },
          },
        });
      }
      const page = Number(parsed.searchParams.get("page") || 1);
      return mockJsonResponse({
        data: {
          items,
          pagination: {
            page,
            pageSize,
            total: items.length,
            totalPages: items.length > 0 ? 1 : 0,
          },
        },
      });
    }

    return mockJsonResponse({ data: [] });
  };
}

function mockMatchMedia(matches) {
  const listeners = new Set();
  const mq = {
    matches,
    media: "(min-width: 1280px)",
    addEventListener: vi.fn((event, cb) => {
      if (event === "change") listeners.add(cb);
    }),
    removeEventListener: vi.fn((event, cb) => {
      if (event === "change") listeners.delete(cb);
    }),
    addListener: vi.fn((cb) => listeners.add(cb)),
    removeListener: vi.fn((cb) => listeners.delete(cb)),
  };
  Object.defineProperty(window, "matchMedia", {
    value: vi.fn(() => mq),
    configurable: true,
    writable: true,
  });
  return mq;
}

describe("Phase 6C — StaffFeedbackListPage (D5 Master-Detail Workspace)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.pushState({}, "", "/feedback");
    mockMatchMedia(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.pushState({}, "", "/");
  });

  it("renders summary strip, list items, auto-selected embedded detail with single h1, stepper, and Full link for MANAGEMENT", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      makeFeedbackMock({ summary: { NEW: 3, ACTION_REQUIRED: 2, REVIEWED: 4 } })
    );

    const onSelectFeedback = vi.fn();
    render(
      <StaffFeedbackListPage
        token="jwt-token"
        user={MGMT_USER}
        onSelectFeedback={onSelectFeedback}
        onLogout={vi.fn()}
      />
    );

    expect(screen.getByText(/Loading feedback/i)).toBeInTheDocument();

    // Wait for list and embedded detail pane
    await screen.findAllByText("PFB-20261216-AAA111");
    expect(await screen.findByText("Rating: 5/5")).toBeInTheDocument();

    // Single h1 for /feedback page
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Guest Feedback" })).toBeInTheDocument();

    // Server-backed segmented summary strip counts (no fabricated AVG SCORE)
    const summaryGroup = screen.getByRole("group", { name: "Feedback status summary" });
    expect(within(summaryGroup).getByText("3")).toBeInTheDocument();
    expect(within(summaryGroup).getByText("2")).toBeInTheDocument();
    expect(within(summaryGroup).getByText("4")).toBeInTheDocument();
    expect(screen.queryByText(/AVG SCORE/i)).not.toBeInTheDocument();

    // Guest info visible for MANAGEMENT
    expect(screen.getAllByText(/Adaeze Nwosu/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/adaeze@example\.com/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/\+2348099911122/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("PFB-20261216-BBB222")).toBeInTheDocument();
    expect(screen.getByText("Anonymous guest")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 1 (2 total)")).toBeInTheDocument();
    expect(window.location.search).toBe("?selected=fb-1");

    // Stepper works within current page items
    const user = userEvent.setup();
    expect(screen.getByRole("button", { name: "Previous feedback" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next feedback" }));
    await waitFor(() => expect(window.location.search).toBe("?selected=fb-2"));
    expect(await screen.findByText("Suggestion — Security")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next feedback" })).toBeDisabled();

    // Full ↗ opens standalone /feedback/:id
    await user.click(screen.getByRole("button", { name: "Open full feedback view" }));
    expect(onSelectFeedback).toHaveBeenCalledWith("fb-2");
  });

  it("never renders guest email or phone for DEPARTMENT in list or embedded detail even on contaminated payload, while preserving Warm Amber internal notes on ARCHIVED", async () => {
    const archivedContaminated = {
      ...SAMPLE_ITEMS[0],
      id: "fb-arch",
      reference: "PFB-20261216-ARC999",
      status: "ARCHIVED",
      email: "secret-leak@example.com",
      phone: "+2348000009999",
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(
      makeFeedbackMock({ items: [archivedContaminated] })
    );

    render(
      <StaffFeedbackListPage
        token="jwt-dept"
        user={DEPT_USER}
        onSelectFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findAllByText("PFB-20261216-ARC999");
    expect(await screen.findByRole("region", { name: "Add Internal Note" })).toBeInTheDocument();
    expect(screen.getByText(/INTERNAL NOTE · STAFF ONLY/i)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Status Management" })).not.toBeInTheDocument();

    // Name, room, block preserved; email/phone completely suppressed
    expect(screen.getAllByText(/Adaeze Nwosu/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Room E-204|E-204/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Ebenezer/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/secret-leak@example\.com/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\+2348000009999/)).not.toBeInTheDocument();
  });

  it("applies status pills, collapsible filters including Rows per page, resets pagination to page 1, and clears filters", async () => {
    const listUrls = [];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const parsed = new URL(url, "http://localhost");
      if (parsed.pathname.startsWith("/api/v1/staff/feedback/")) {
        return mockJsonResponse({ data: SAMPLE_ITEMS[0] });
      }
      const pageSize = Number(parsed.searchParams.get("pageSize") || 20);
      const status = parsed.searchParams.get("status") || "";
      if (pageSize === 1 && status) {
        return mockJsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 1, total: 1, totalPages: 1 } },
        });
      }
      listUrls.push(url);
      const page = Number(parsed.searchParams.get("page") || 1);
      return mockJsonResponse({
        data: {
          items: SAMPLE_ITEMS,
          pagination: { page, pageSize, total: 4, totalPages: 2 },
        },
      });
    });

    const user = userEvent.setup();
    render(
      <StaffFeedbackListPage
        token="jwt-token"
        user={MGMT_USER}
        onSelectFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findAllByText("PFB-20261216-AAA111");

    // Advance to page 2
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(screen.getByText("Page 2 of 2 (4 total)")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

    // Status pill resets page to 1
    const statusPills = screen.getByRole("group", { name: "Filter by status" });
    await user.click(within(statusPills).getByRole("button", { name: "Reviewed" }));

    // Open collapsible Filters disclosure
    await user.click(screen.getByRole("button", { name: /^Filters/i }));
    await user.selectOptions(screen.getByLabelText("Filter by topic"), "Food");
    await user.selectOptions(screen.getByLabelText("Filter by kind"), "COMPLIMENT");
    await user.selectOptions(screen.getByLabelText("Rows per page"), "10");
    await user.type(screen.getByLabelText("From Date"), "2026-12-01");
    await user.type(screen.getByLabelText("To Date"), "2026-12-16");
    await user.type(screen.getByLabelText("Search by reference"), "PFB-2026");
    await user.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => {
      const lastUrl = listUrls[listUrls.length - 1];
      expect(lastUrl).toContain("page=1");
      expect(lastUrl).toContain("pageSize=10");
      expect(lastUrl).toContain("status=REVIEWED");
      expect(lastUrl).toContain("topic=Food");
      expect(lastUrl).toContain("kind=COMPLIMENT");
      expect(lastUrl).toContain("from=2026-12-01");
      expect(lastUrl).toContain("to=2026-12-16");
      expect(lastUrl).toContain("reference=PFB-2026");
    });

    expect(screen.getByText("Rows: 10")).toBeInTheDocument();

    // Clear filters removes query filter params and restores default pageSize 20
    await user.click(screen.getByRole("button", { name: "Clear Filters" }));
    await waitFor(() => {
      const lastUrl = listUrls[listUrls.length - 1];
      expect(lastUrl).toContain("page=1");
      expect(lastUrl).toContain("pageSize=20");
      expect(lastUrl).not.toContain("status=");
      expect(lastUrl).not.toContain("reference=");
    });
    expect(fetchSpy).toHaveBeenCalled();
  });

  it("distinguishes empty vs filtered-empty states, shows right-pane empty state, retries errors, and logs out on 401", async () => {
    const onLogout = vi.fn();
    let mode = "empty";

    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const parsed = new URL(url, "http://localhost");
      if (parsed.searchParams.get("pageSize") === "1") {
        return mockJsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 1, total: 0, totalPages: 0 } },
        });
      }
      if (parsed.pathname.startsWith("/api/v1/staff/feedback/")) {
        return mockJsonResponse({ data: SAMPLE_ITEMS[0] });
      }
      if (mode === "empty" || mode === "filtered-empty") {
        return mockJsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } },
        });
      }
      if (mode === "error") {
        return mockJsonResponse({ message: "Database temporarily unavailable." }, 500);
      }
      if (mode === "401") {
        return mockJsonResponse({ message: "Invalid or expired session." }, 401);
      }
      return mockJsonResponse({
        data: {
          items: [SAMPLE_ITEMS[0]],
          pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        },
      });
    });

    const user = userEvent.setup();
    render(
      <StaffFeedbackListPage
        token="jwt-token"
        user={MGMT_USER}
        onSelectFeedback={vi.fn()}
        onLogout={onLogout}
      />
    );

    expect(await screen.findByText(/No guest feedback has been submitted yet/i)).toBeInTheDocument();
    expect(screen.getByText("Select a feedback entry")).toBeInTheDocument();

    const statusPills = screen.getByRole("group", { name: "Filter by status" });

    // Filtered empty state
    mode = "filtered-empty";
    await user.click(within(statusPills).getByRole("button", { name: "Archived" }));
    expect(await screen.findByText(/No feedback matches the selected filters/i)).toBeInTheDocument();

    // API error + Retry recovery
    mode = "error";
    await user.click(within(statusPills).getByRole("button", { name: "New" }));
    expect(await screen.findByText(/Database temporarily unavailable/i)).toBeInTheDocument();

    mode = "success";
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findAllByText("PFB-20261216-AAA111");

    // 401 triggers onLogout
    mode = "401";
    await user.click(within(statusPills).getByRole("button", { name: "Completed" }));
    await waitFor(() => expect(onLogout).toHaveBeenCalled());
  });

  it("synchronizes status mutations while filtered to NEW: removes item, selects adjacent remaining record, updates URL and summary counts", async () => {
    let summaryNew = 2;
    let summaryReviewed = 0;
    const itemA = { ...SAMPLE_ITEMS[0], id: "fb-a", reference: "PFB-A", status: "NEW", version: 1 };
    const itemB = { ...SAMPLE_ITEMS[0], id: "fb-b", reference: "PFB-B", status: "NEW", version: 1, guestName: "Chidi Okoro" };
    let newList = [itemA, itemB];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const parsed = new URL(url, "http://localhost");
      const method = (init?.method || "GET").toUpperCase();

      if (method === "PATCH" && parsed.pathname === "/api/v1/staff/feedback/fb-a/status") {
        summaryNew = 1;
        summaryReviewed = 1;
        newList = [itemB];
        return mockJsonResponse({
          data: { ...itemA, status: "REVIEWED", version: 2 },
        });
      }

      if (parsed.pathname === "/api/v1/staff/feedback/fb-a") {
        return mockJsonResponse({ data: itemA });
      }
      if (parsed.pathname === "/api/v1/staff/feedback/fb-b") {
        return mockJsonResponse({ data: itemB });
      }

      const pageSize = Number(parsed.searchParams.get("pageSize") || 20);
      const status = parsed.searchParams.get("status") || "";
      if (pageSize === 1 && status) {
        const total = status === "NEW" ? summaryNew : status === "REVIEWED" ? summaryReviewed : 0;
        return mockJsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 1, total, totalPages: total > 0 ? 1 : 0 } },
        });
      }

      return mockJsonResponse({
        data: {
          items: newList,
          pagination: { page: 1, pageSize: 20, total: newList.length, totalPages: 1 },
        },
      });
    });

    const user = userEvent.setup();
    render(
      <StaffFeedbackListPage
        token="jwt-token"
        user={MGMT_USER}
        onSelectFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findAllByText("PFB-A");
    // Filter to NEW
    const statusPills = screen.getByRole("group", { name: "Filter by status" });
    await user.click(within(statusPills).getByRole("button", { name: "New" }));
    await screen.findByRole("button", { name: "Mark as Reviewed" });

    // Advance fb-a from NEW -> REVIEWED (leaves active NEW filter)
    await user.click(screen.getByRole("button", { name: "Mark as Reviewed" }));

    // fb-a removed, fb-b auto-selected, URL updated via replaceState, summary refreshed
    await waitFor(() => expect(window.location.search).toBe("?selected=fb-b"));
    await waitFor(() => {
      const summaryGroup = screen.getByRole("group", { name: "Feedback status summary" });
      expect(within(summaryGroup).getByText("New").closest("button")).toHaveTextContent("1");
      expect(within(summaryGroup).getByText("Reviewed").closest("button")).toHaveTextContent("1");
    });
    expect(screen.queryByRole("button", { name: /PFB-A/ })).not.toBeInTheDocument();
  });

  it("synchronizes archive and reopen mutations with filtered list, selection, URL, and summary counts", async () => {
    let newItems = [{ ...SAMPLE_ITEMS[0], id: "fb-arch-1", reference: "PFB-ARCH-1", status: "NEW", version: 1 }];
    let archivedItems = [];

    const byId = () => {
      const map = new Map();
      [...newItems, ...archivedItems].forEach((item) => map.set(item.id, item));
      return map;
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const parsed = new URL(url, "http://localhost");
      const method = (init?.method || "GET").toUpperCase();

      if (method === "POST" && parsed.pathname === "/api/v1/staff/feedback/fb-arch-1/archive") {
        const archived = { ...newItems[0], status: "ARCHIVED", version: 2 };
        newItems = [];
        archivedItems = [archived];
        return mockJsonResponse({ data: archived });
      }

      if (method === "POST" && parsed.pathname === "/api/v1/staff/feedback/fb-arch-1/reopen") {
        const reopened = { ...archivedItems[0], status: "NEW", version: 3 };
        archivedItems = [];
        newItems = [reopened];
        return mockJsonResponse({ data: reopened });
      }

      if (parsed.pathname.startsWith("/api/v1/staff/feedback/")) {
        const id = decodeURIComponent(parsed.pathname.replace("/api/v1/staff/feedback/", ""));
        const found = byId().get(id);
        if (!found) return mockJsonResponse({ message: "Not found" }, 404);
        return mockJsonResponse({ data: found });
      }

      const pageSize = Number(parsed.searchParams.get("pageSize") || 20);
      const status = parsed.searchParams.get("status") || "";
      if (pageSize === 1 && status) {
        const total = status === "NEW" ? newItems.length : 0;
        return mockJsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 1, total, totalPages: total > 0 ? 1 : 0 } },
        });
      }

      const list =
        status === "NEW"
          ? newItems
          : status === "ARCHIVED"
          ? archivedItems
          : [...newItems, ...archivedItems];
      return mockJsonResponse({
        data: {
          items: list,
          pagination: { page: 1, pageSize, total: list.length, totalPages: list.length > 0 ? 1 : 0 },
        },
      });
    });

    const user = userEvent.setup();
    render(
      <StaffFeedbackListPage
        token="jwt-token"
        user={MGMT_USER}
        onSelectFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const statusPills = screen.getByRole("group", { name: "Filter by status" });
    await screen.findAllByText("PFB-ARCH-1");
    await user.click(within(statusPills).getByRole("button", { name: "New" }));

    // Archive the sole NEW record -> leaves New filter, empty state shown, URL cleared, summary decremented
    await user.click(await screen.findByRole("button", { name: "Archive Feedback" }));
    await user.click(screen.getByRole("button", { name: "Confirm Archive" }));

    await waitFor(() => expect(window.location.search).toBe(""));
    expect(await screen.findByText("Select a feedback entry")).toBeInTheDocument();
    await waitFor(() => {
      const summaryGroup = screen.getByRole("group", { name: "Feedback status summary" });
      expect(within(summaryGroup).getByText("New").closest("button")).toHaveTextContent("0");
    });

    // Switch to Archived pill -> reopen record -> leaves Archived filter, New summary increments to 1
    await user.click(within(statusPills).getByRole("button", { name: "Archived" }));
    await user.click(await screen.findByRole("button", { name: "Reopen to New" }));
    await user.click(screen.getByRole("button", { name: "Confirm Reopen" }));

    await waitFor(() => expect(window.location.search).toBe(""));
    expect(await screen.findByText("Select a feedback entry")).toBeInTheDocument();
    await waitFor(() => {
      const summaryGroup = screen.getByRole("group", { name: "Feedback status summary" });
      expect(within(summaryGroup).getByText("New").closest("button")).toHaveTextContent("1");
    });
  });

  it("ignores stale selected-record detail responses without flashing previous record", async () => {
    let resolveFb1;
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const parsed = new URL(url, "http://localhost");
      if (parsed.pathname === "/api/v1/staff/feedback/fb-1") {
        return new Promise((resolve) => {
          resolveFb1 = resolve;
        });
      }
      if (parsed.pathname === "/api/v1/staff/feedback/fb-2") {
        return Promise.resolve(mockJsonResponse({ data: SAMPLE_ITEMS[1] }));
      }
      if (parsed.searchParams.get("pageSize") === "1") {
        return Promise.resolve(
          mockJsonResponse({ data: { items: [], pagination: { page: 1, pageSize: 1, total: 1, totalPages: 1 } } })
        );
      }
      return Promise.resolve(
        mockJsonResponse({
          data: {
            items: SAMPLE_ITEMS,
            pagination: { page: 1, pageSize: 20, total: SAMPLE_ITEMS.length, totalPages: 1 },
          },
        })
      );
    });

    const user = userEvent.setup();
    render(
      <StaffFeedbackListPage
        token="jwt-token"
        user={MGMT_USER}
        onSelectFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    // Wait for list to render while fb-1 detail fetch is still pending
    await screen.findByText("PFB-20261216-BBB222");
    expect(screen.getByText(/Loading feedback details/i)).toBeInTheDocument();

    // Switch to fb-2 before fb-1 resolves -> fb-2 renders cleanly
    await user.click(screen.getByText("PFB-20261216-BBB222"));
    expect(await screen.findByText("Suggestion — Security")).toBeInTheDocument();
    expect(screen.queryByText("Compliment — Food")).not.toBeInTheDocument();

    // Now resolve the stale fb-1 detail response -> must NOT overwrite or flash fb-1
    await act(async () => {
      resolveFb1(mockJsonResponse({ data: SAMPLE_ITEMS[0] }));
    });

    expect(screen.getByText("Suggestion — Security")).toBeInTheDocument();
    expect(screen.queryByText("Compliment — Food")).not.toBeInTheDocument();
  });

  it("ignores stale list responses resolving out of order and syncs popstate Back/Forward selection", async () => {
    let resolveFirstList;
    let firstListUsed = false;

    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const parsed = new URL(url, "http://localhost");
      if (parsed.pathname === "/api/v1/staff/feedback/fb-1") {
        return Promise.resolve(mockJsonResponse({ data: SAMPLE_ITEMS[0] }));
      }
      if (parsed.pathname === "/api/v1/staff/feedback/fb-2") {
        return Promise.resolve(mockJsonResponse({ data: SAMPLE_ITEMS[1] }));
      }
      if (parsed.searchParams.get("pageSize") === "1") {
        return Promise.resolve(
          mockJsonResponse({ data: { items: [], pagination: { page: 1, pageSize: 1, total: 1, totalPages: 1 } } })
        );
      }
      if (!firstListUsed) {
        firstListUsed = true;
        return new Promise((resolve) => {
          resolveFirstList = resolve;
        });
      }
      return Promise.resolve(
        mockJsonResponse({
          data: {
            items: [SAMPLE_ITEMS[1]],
            pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
          },
        })
      );
    });

    const user = userEvent.setup();
    render(
      <StaffFeedbackListPage
        token="jwt-token"
        user={MGMT_USER}
        onSelectFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    // Trigger newer query while first query is still pending
    const statusPills = screen.getByRole("group", { name: "Filter by status" });
    await user.click(within(statusPills).getByRole("button", { name: "Reviewed" }));
    await screen.findAllByText("PFB-20261216-BBB222");

    // Now resolve the stale first query — must be ignored
    await act(async () => {
      resolveFirstList(
        mockJsonResponse({
          data: {
            items: [SAMPLE_ITEMS[0]],
            pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
          },
        })
      );
    });

    expect(screen.queryByRole("button", { name: /PFB-20261216-AAA111/ })).not.toBeInTheDocument();
    expect(screen.getAllByText("PFB-20261216-BBB222").length).toBeGreaterThanOrEqual(1);

    // Browser Back/Forward popstate switches embedded detail
    await act(async () => {
      window.history.pushState({}, "", "/feedback?selected=fb-1");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(await screen.findByText("Compliment — Food")).toBeInTheDocument();
  });

  it("uses deliberate list-to-detail transition with Back button on compact (<1280px) viewports while preserving filters", async () => {
    mockMatchMedia(false);
    vi.spyOn(globalThis, "fetch").mockImplementation(makeFeedbackMock());

    const user = userEvent.setup();
    render(
      <StaffFeedbackListPage
        token="jwt-token"
        user={MGMT_USER}
        onSelectFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(window.matchMedia).toHaveBeenCalledWith("(min-width: 1280px)");

    // Starts in list view — detail pane not rendered yet
    expect(await screen.findByText("PFB-20261216-AAA111")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back to Feedback List" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open full feedback view" })).not.toBeInTheDocument();

    // Apply a filter
    const statusPills = screen.getByRole("group", { name: "Filter by status" });
    await user.click(within(statusPills).getByRole("button", { name: "New" }));
    await screen.findByText("Status: New");

    // Select row -> switches to detail pane
    await user.click(screen.getByText("PFB-20261216-AAA111"));
    expect(await screen.findByRole("button", { name: "Back to Feedback List" })).toBeInTheDocument();
    expect(await screen.findByText("Compliment — Food")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Filter feedback" })).not.toBeInTheDocument();

    // Return to list -> active filter preserved
    await user.click(screen.getByRole("button", { name: "Back to Feedback List" }));
    expect(await screen.findByRole("region", { name: "Filter feedback" })).toBeInTheDocument();
    expect(screen.getByText("Status: New")).toBeInTheDocument();
  });

  it("applies 380px xl and 440px 2xl split-pane grid classes at >=1280px", async () => {
    mockMatchMedia(true);
    vi.spyOn(globalThis, "fetch").mockImplementation(makeFeedbackMock());

    render(
      <StaffFeedbackListPage
        token="jwt-token"
        user={MGMT_USER}
        onSelectFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(window.matchMedia).toHaveBeenCalledWith("(min-width: 1280px)");
    await screen.findByText("PFB-20261216-AAA111");
    const section = screen.getByRole("region", { name: "Guest Feedback" });
    const splitGrid = section.firstElementChild;
    expect(splitGrid.className).toContain("xl:grid-cols-[minmax(0,1fr)_380px]");
    expect(splitGrid.className).toContain("2xl:grid-cols-[minmax(0,1fr)_440px]");
    expect(splitGrid.className).toContain("xl:items-start");
  });

  it("Phase 3F: renders accessible feedback heading, filter region with active chips, and pagination landmark", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(makeFeedbackMock());

    render(
      <StaffFeedbackListPage
        token="mgmt-jwt"
        user={{ id: "u1", role: "MANAGEMENT", displayName: "Peniel Management" }}
        onSelectFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findAllByText("PFB-20261216-AAA111");
    expect(screen.getByRole("heading", { name: "Guest Feedback" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Filter feedback" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Feedback pagination" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Filters/i }));
    await user.selectOptions(screen.getByLabelText("Filter by kind"), "COMPLIMENT");
    expect(await screen.findByText("Type: Compliment")).toBeInTheDocument();
  });
});

describe("Task 5E-2 — Staff Portal Navigation, Deep-Link & Session Verification", () => {
  let store;

  beforeEach(() => {
    vi.restoreAllMocks();
    mockMatchMedia(true);
    store = new Map();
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
    window.history.pushState({}, "", "/");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.pushState({}, "", "/");
  });

  it("shows Verifying session without flashing login on /feedback deep-link, selects row in split pane, opens Full /feedback/:id, and navigates between tabs", async () => {
    window.localStorage?.setItem?.("peniel_staff_token", "stored-jwt");
    window.history.pushState({}, "", "/feedback");

    let resolveMe;
    const mePromise = new Promise((resolve) => {
      resolveMe = resolve;
    });

    const fbMock = makeFeedbackMock();
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      if (url.includes("/api/v1/complaints/categories")) {
        return Promise.resolve(mockJsonResponse({ data: [] }));
      }
      if (url.includes("/api/v1/auth/me")) {
        return mePromise;
      }
      if (url.includes("/api/v1/staff/feedback")) {
        return fbMock(url);
      }
      if (url.includes("/api/v1/staff/complaints")) {
        return Promise.resolve(mockJsonResponse({ data: [] }));
      }
      return Promise.resolve(mockJsonResponse({ data: [] }));
    });

    render(<App />);

    // Shows verifying state instead of flashing login form
    expect(screen.getByText(/Verifying session/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign In" })).not.toBeInTheDocument();

    resolveMe(mockJsonResponse({ data: MGMT_USER }));

    await screen.findAllByText("PFB-20261216-AAA111");
    expect(window.location.pathname).toBe("/feedback");

    const user = userEvent.setup();

    // Selecting row updates ?selected= in master-detail split pane
    await user.click(screen.getByText("PFB-20261216-BBB222"));
    expect(window.location.pathname).toBe("/feedback");
    expect(window.location.search).toBe("?selected=fb-2");
    expect(await screen.findByText("Suggestion — Security")).toBeInTheDocument();

    // Clicking Full ↗ navigates to standalone /feedback/:id
    await user.click(screen.getByRole("button", { name: "Open full feedback view" }));
    expect(window.location.pathname).toBe("/feedback/fb-2");
    expect(screen.getByRole("button", { name: /Back to Feedback/i })).toBeInTheDocument();

    // Back to Feedback returns to list
    await user.click(screen.getByRole("button", { name: /Back to Feedback/i }));
    expect(window.location.pathname).toBe("/feedback");
    await screen.findAllByText("PFB-20261216-AAA111");

    // Switch to Complaints tab preserves auth and loads Complaints Queue (/complaints)
    await user.click(screen.getByRole("button", { name: "Complaints" }));
    expect(window.location.pathname).toBe("/complaints");
    expect(await screen.findByRole("heading", { name: "Complaints" })).toBeInTheDocument();

    // Switch back to Feedback tab
    await user.click(
      within(screen.getByRole("navigation", { name: "Staff portal navigation" })).getByRole(
        "button",
        { name: "Feedback" }
      )
    );
    expect(window.location.pathname).toBe("/feedback");
    await screen.findAllByText("PFB-20261216-AAA111");
  });

  it("clears invalid stored session and renders login page when /auth/me fails", async () => {
    window.localStorage?.setItem?.("peniel_staff_token", "expired-jwt");
    window.history.pushState({}, "", "/feedback");

    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      if (url.includes("/api/v1/complaints/categories")) {
        return Promise.resolve(mockJsonResponse({ data: [] }));
      }
      if (url.includes("/api/v1/auth/me")) {
        return Promise.resolve(mockJsonResponse({ message: "Invalid or expired session." }, 401));
      }
      return Promise.resolve(mockJsonResponse({ data: [] }));
    });

    render(<App />);

    expect(await screen.findByRole("button", { name: "Sign In" })).toBeInTheDocument();
    expect(window.localStorage?.getItem?.("peniel_staff_token")).toBeNull();
  });

  it("loads direct /feedback/:id deep-link as standalone detail with single h1 and returns to D5 workspace", async () => {
    window.localStorage?.setItem?.("peniel_staff_token", "stored-jwt");
    window.history.pushState({}, "", "/feedback/fb-2");

    const fbMock = makeFeedbackMock();
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      if (url.includes("/api/v1/complaints/categories")) {
        return Promise.resolve(mockJsonResponse({ data: [] }));
      }
      if (url.includes("/api/v1/auth/me")) {
        return Promise.resolve(mockJsonResponse({ data: MGMT_USER }));
      }
      if (url.includes("/api/v1/staff/feedback")) {
        return fbMock(url);
      }
      return Promise.resolve(mockJsonResponse({ data: [] }));
    });

    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByRole("heading", { level: 1, name: /Suggestion/i })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Back to Feedback/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Back to Feedback/i }));
    expect(window.location.pathname).toBe("/feedback");
    await screen.findAllByText("PFB-20261216-AAA111");
    expect(screen.getByRole("heading", { level: 1, name: "Guest Feedback" })).toBeInTheDocument();
  });
});
