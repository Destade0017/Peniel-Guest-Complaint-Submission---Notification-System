import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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
    createdAt: "2026-12-16T09:30:00.000Z",
    updatedAt: "2026-12-16T09:30:00.000Z",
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
    createdAt: "2026-12-15T14:00:00.000Z",
    updatedAt: "2026-12-15T14:00:00.000Z",
  },
];

function mockJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe("Task 5E-2 — StaffFeedbackListPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders feedback items, optional ratings, anonymous label, and guest contact info for MANAGEMENT", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: {
          items: SAMPLE_ITEMS,
          pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
        },
      })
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
    expect(await screen.findByText("PFB-20261216-AAA111")).toBeInTheDocument();
    expect(screen.getByText("Rating: 5/5")).toBeInTheDocument();
    expect(screen.getByText(/Adaeze Nwosu/)).toBeInTheDocument();
    expect(screen.getByText(/adaeze@example\.com/)).toBeInTheDocument();
    expect(screen.getByText(/\+2348099911122/)).toBeInTheDocument();
    expect(screen.getByText("PFB-20261216-BBB222")).toBeInTheDocument();
    expect(screen.getByText("Anonymous guest")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 1 (2 total)")).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByText("PFB-20261216-AAA111"));
    expect(onSelectFeedback).toHaveBeenCalledWith("fb-1");
  });

  it("never renders guest email or phone for DEPARTMENT users while keeping name, room, and block", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJsonResponse({
        data: {
          items: SAMPLE_ITEMS,
          pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
        },
      })
    );

    render(
      <StaffFeedbackListPage
        token="jwt-dept"
        user={DEPT_USER}
        onSelectFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("PFB-20261216-AAA111")).toBeInTheDocument();
    expect(screen.getByText(/Adaeze Nwosu/)).toBeInTheDocument();
    expect(screen.getByText(/Room E-204/)).toBeInTheDocument();
    expect(screen.getByText(/Ebenezer Block/)).toBeInTheDocument();
    expect(screen.queryByText(/adaeze@example\.com/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\+2348099911122/)).not.toBeInTheDocument();
  });

  it("applies all filters, resets pagination to page 1 on filter change, and clears filters", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const parsed = new URL(url);
      const page = Number(parsed.searchParams.get("page") || 1);
      return mockJsonResponse({
        data: {
          items: SAMPLE_ITEMS,
          pagination: { page, pageSize: 2, total: 4, totalPages: 2 },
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

    await screen.findByText("PFB-20261216-AAA111");

    // Advance to page 2
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(screen.getByText("Page 2 of 2 (4 total)")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

    // Changing status filter resets page back to 1
    await user.selectOptions(screen.getByLabelText("Filter by status"), "REVIEWED");
    await user.selectOptions(screen.getByLabelText("Filter by topic"), "Food");
    await user.selectOptions(screen.getByLabelText("Filter by kind"), "COMPLIMENT");
    await user.type(screen.getByLabelText("From Date"), "2026-12-01");
    await user.type(screen.getByLabelText("To Date"), "2026-12-16");
    await user.type(screen.getByLabelText("Search by reference"), "PFB-2026");
    await user.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => {
      const lastUrl = fetchSpy.mock.calls[fetchSpy.mock.calls.length - 1][0];
      expect(lastUrl).toContain("page=1");
      expect(lastUrl).toContain("status=REVIEWED");
      expect(lastUrl).toContain("topic=Food");
      expect(lastUrl).toContain("kind=COMPLIMENT");
      expect(lastUrl).toContain("from=2026-12-01");
      expect(lastUrl).toContain("to=2026-12-16");
      expect(lastUrl).toContain("reference=PFB-2026");
    });

    // Clear filters removes query filter params
    await user.click(screen.getByRole("button", { name: "Clear Filters" }));
    await waitFor(() => {
      const lastUrl = fetchSpy.mock.calls[fetchSpy.mock.calls.length - 1][0];
      expect(lastUrl).toContain("page=1");
      expect(lastUrl).not.toContain("status=");
      expect(lastUrl).not.toContain("reference=");
    });
  });

  it("distinguishes empty vs filtered-empty states, supports retry on error, and logs out on 401", async () => {
    const onLogout = vi.fn();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        mockJsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } },
        })
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } },
        })
      )
      .mockResolvedValueOnce(mockJsonResponse({ message: "Database temporarily unavailable." }, 500))
      .mockResolvedValueOnce(
        mockJsonResponse({
          data: {
            items: [SAMPLE_ITEMS[0]],
            pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
          },
        })
      )
      .mockResolvedValueOnce(mockJsonResponse({ message: "Invalid or expired session." }, 401));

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

    // Filtered empty state
    await user.selectOptions(screen.getByLabelText("Filter by status"), "ARCHIVED");
    expect(await screen.findByText(/No feedback matches the selected filters/i)).toBeInTheDocument();

    // API error + Retry recovery
    await user.selectOptions(screen.getByLabelText("Filter by status"), "NEW");
    expect(await screen.findByText(/Database temporarily unavailable/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("PFB-20261216-AAA111")).toBeInTheDocument();

    // 401 triggers onLogout
    await user.selectOptions(screen.getByLabelText("Filter by status"), "COMPLETED");
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
    expect(fetchSpy).toHaveBeenCalledTimes(5);
  });
});

describe("Task 5E-2 — Staff Portal Navigation, Deep-Link & Session Verification", () => {
  let store;

  beforeEach(() => {
    vi.restoreAllMocks();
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

  it("shows Verifying session without flashing login on /feedback deep-link, then navigates between Complaints, Feedback, and /feedback/:id", async () => {
    window.localStorage?.setItem?.("peniel_staff_token", "stored-jwt");
    window.history.pushState({}, "", "/feedback");

    let resolveMe;
    const mePromise = new Promise((resolve) => {
      resolveMe = resolve;
    });

    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      if (url.includes("/api/v1/complaints/categories")) {
        return Promise.resolve(mockJsonResponse({ data: [] }));
      }
      if (url.includes("/api/v1/auth/me")) {
        return mePromise;
      }
      if (url.includes("/api/v1/staff/feedback")) {
        return Promise.resolve(
          mockJsonResponse({
            data: {
              items: SAMPLE_ITEMS,
              pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
            },
          })
        );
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

    expect(await screen.findByText("PFB-20261216-AAA111")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/feedback");

    const user = userEvent.setup();

    // Clicking a feedback row routes to /feedback/:id placeholder with back link
    await user.click(screen.getByText("PFB-20261216-AAA111"));
    expect(window.location.pathname).toBe("/feedback/fb-1");
    expect(screen.getByRole("button", { name: /Back to Feedback/i })).toBeInTheDocument();

    // Back to Feedback returns to list
    await user.click(screen.getByRole("button", { name: /Back to Feedback/i }));
    expect(window.location.pathname).toBe("/feedback");
    expect(await screen.findByText("PFB-20261216-AAA111")).toBeInTheDocument();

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
    expect(await screen.findByText("PFB-20261216-AAA111")).toBeInTheDocument();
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

  it("Phase 3F: renders accessible feedback heading, filter region with active chips, and pagination landmark", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(
        mockJsonResponse({
          data: {
            items: SAMPLE_ITEMS,
            pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
          },
        })
      )
    );

    render(
      <StaffFeedbackListPage
        token="mgmt-jwt"
        user={{ id: "u1", role: "MANAGEMENT", displayName: "Peniel Management" }}
        onSelectFeedback={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("PFB-20261216-AAA111")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Guest Feedback" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Filter feedback" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Feedback pagination" })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Filter by kind"), "COMPLIMENT");
    expect(await screen.findByText("Type: Compliment")).toBeInTheDocument();
  });
});
