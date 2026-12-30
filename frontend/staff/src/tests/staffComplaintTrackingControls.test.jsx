import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render as rtlRender, screen, waitFor, within } from "@testing-library/react";
import { ToastProvider } from "../components/toast/index.js";

const render = (ui, options) => rtlRender(ui, { wrapper: ToastProvider, ...options });
import userEvent from "@testing-library/user-event";
import { StaffComplaintDetailPage } from "../pages/StaffComplaintDetailPage.jsx";

const MGMT_USER = {
  id: "u-mgmt",
  email: "management@peniel.example",
  role: "MANAGEMENT",
  departmentKey: null,
  displayName: "Management Desk",
};

const FRONT_DESK_USER = {
  id: "u-fd",
  email: "frontdesk@peniel.example",
  role: "FRONT_DESK",
  departmentKey: null,
  displayName: "Front Desk",
};

const DEPT_USER = {
  id: "u-dept",
  email: "facility@peniel.example",
  role: "DEPARTMENT",
  departmentKey: "FACILITY",
  displayName: "Facility Department",
};

function buildComplaint(overrides = {}) {
  return {
    id: "cmp-1",
    reference: "PNL-20261216-TRK001",
    guestName: "Yemi Ogunleye",
    roomNumber: "E-105",
    block: "ELIM",
    phone: "+2348099911122",
    email: "yemi@example.com",
    category: "MAINTENANCE_FACILITIES",
    categoryLabel: "Maintenance & Facilities",
    departmentKey: "FACILITY",
    subject: "Keycard reader unresponsive",
    description: "Room keycard takes multiple attempts to unlock.",
    status: "IN_PROGRESS",
    awaitingGuestCommunication: false,
    anonymisedAt: null,
    version: 2,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T09:00:00.000Z",
    updates: [],
    resolutions: [],
    statusHistory: [],
    assignments: [],
    communications: [],
    ...overrides,
  };
}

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

describe("Phase 9C-4C-3A — Guest Tracking Token Controls", () => {
  let memoryStorage;

  beforeEach(() => {
    vi.restoreAllMocks();
    memoryStorage = installMemoryLocalStorage();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/complaints/cmp-1");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  it("allows Management only to regenerate and revoke tokens with confirmation, refreshes detail, copies URL, and never persists raw URLs", async () => {
    const user = userEvent.setup();
    const writeTextSpy = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    const initial = buildComplaint();
    const rawToken = "secret-one-time-token-999";
    const regeneratedUrl = `https://peniel.example/track?token=${rawToken}`;

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJsonResponse({ data: initial }))
      .mockResolvedValueOnce(
        mockJsonResponse({
          data: {
            complaintId: "cmp-1",
            reference: initial.reference,
            trackingToken: rawToken,
            trackingUrl: regeneratedUrl,
            trackingTokenExpiresAt: null,
          },
        })
      )
      .mockResolvedValueOnce(mockJsonResponse({ data: initial }))
      .mockResolvedValueOnce(
        mockJsonResponse({
          data: {
            complaintId: "cmp-1",
            reference: initial.reference,
            trackingTokenRevokedAt: "2026-12-16T12:00:00.000Z",
          },
        })
      )
      .mockResolvedValueOnce(mockJsonResponse({ data: initial }));

    const { unmount } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const section = await screen.findByRole("region", { name: "Guest Tracking Token Controls" });

    // Compact by default: action buttons hidden until explicit disclosure with visible secondary styling
    const manageBtn = within(section).getByRole("button", { name: "Manage Access" });
    expect(manageBtn).toHaveAttribute("aria-expanded", "false");
    expect(manageBtn).toHaveClass("border-[var(--border-control)]");
    expect(
      within(section).queryByRole("button", { name: "Regenerate Tracking Link" })
    ).not.toBeInTheDocument();
    expect(
      within(section).queryByRole("button", { name: "Revoke Tracking Link" })
    ).not.toBeInTheDocument();

    // Expand controls via disclosure toggle
    await user.click(manageBtn);
    expect(within(section).getByRole("button", { name: "Hide Controls" })).toHaveAttribute(
      "aria-expanded",
      "true"
    );

    // 1. Regenerate with confirmation
    await user.click(within(section).getByRole("button", { name: "Regenerate Tracking Link" }));
    const regenDialog = await screen.findByRole("dialog");
    await user.click(within(regenDialog).getByRole("button", { name: "Confirm Regeneration" }));

    expect(await screen.findByText("New guest tracking link generated.")).toBeInTheDocument();
    expect(within(section).getByText(regeneratedUrl)).toBeInTheDocument();

    // Verify endpoint, method, no request body, and follow-up detail refresh
    const [regenUrl, regenInit] = fetchSpy.mock.calls[1];
    expect(String(regenUrl)).toContain("/api/v1/staff/complaints/cmp-1/tracking-token/regenerate");
    expect(regenInit.method).toBe("POST");
    expect(regenInit.body).toBeUndefined();
    expect(String(fetchSpy.mock.calls[2][0])).toContain("/api/v1/staff/complaints/cmp-1");

    // Collapsing controls keeps the one-time regenerated tracking link box visible
    await user.click(within(section).getByRole("button", { name: "Hide Controls" }));
    expect(within(section).getByText(regeneratedUrl)).toBeInTheDocument();
    await user.click(within(section).getByRole("button", { name: "Manage Access" }));

    // Copy link works
    await user.click(within(section).getByRole("button", { name: "Copy Tracking Link" }));
    expect(writeTextSpy).toHaveBeenCalledWith(regeneratedUrl);
    expect(await screen.findByText("Tracking link copied to clipboard.")).toBeInTheDocument();

    // Raw URL/token must NEVER appear in storage, URL, history state, or console logs
    expect(JSON.stringify(memoryStorage._snapshot())).not.toContain(rawToken);
    expect(JSON.stringify(window.sessionStorage ?? {}) || "").not.toContain(rawToken);
    expect(window.location.href).not.toContain(rawToken);
    expect(JSON.stringify(window.history.state ?? {}) || "").not.toContain(rawToken);
    expect(logSpy).not.toHaveBeenCalled();
    expect(infoSpy).not.toHaveBeenCalled();

    // 2. Revoke with confirmation clears displayed regenerated URL and does not imply deletion
    await user.click(within(section).getByRole("button", { name: "Revoke Tracking Link" }));
    const revokeDialog = await screen.findByRole("dialog");
    expect(revokeDialog).toHaveTextContent(
      /does not delete the complaint or its historical records/i
    );
    await user.click(within(revokeDialog).getByRole("button", { name: "Confirm Revocation" }));

    expect(await screen.findByText("Guest tracking link revoked.")).toBeInTheDocument();
    expect(within(section).queryByText(regeneratedUrl)).not.toBeInTheDocument();
    expect(within(section).getByText("Guest tracking access revoked")).toBeInTheDocument();

    // Collapsing controls keeps the revoked warning visible
    await user.click(within(section).getByRole("button", { name: "Hide Controls" }));
    expect(within(section).getByText("Guest tracking access revoked")).toBeInTheDocument();

    const [revokeUrl, revokeInit] = fetchSpy.mock.calls[3];
    expect(String(revokeUrl)).toContain("/api/v1/staff/complaints/cmp-1/tracking-token/revoke");
    expect(revokeInit.method).toBe("POST");
    expect(revokeInit.body).toBeUndefined();

    unmount();
  });

  it("never renders tracking controls for FRONT_DESK or DEPARTMENT users even with unexpected tracking fields injected", async () => {
    const contaminated = buildComplaint({
      trackingTokenRevokedAt: "2026-12-16T09:00:00.000Z",
      trackingTokenExpiresAt: "2027-01-15T09:00:00.000Z",
    });

    for (const restrictedUser of [FRONT_DESK_USER, DEPT_USER]) {
      vi.restoreAllMocks();
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        mockJsonResponse({ data: contaminated })
      );

      const { unmount } = render(
        <StaffComplaintDetailPage
          token="restricted-jwt"
          user={restrictedUser}
          complaintId="cmp-1"
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      await screen.findByText("PNL-20261216-TRK001");
      expect(
        screen.queryByRole("region", { name: "Guest Tracking Token Controls" })
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Revoke Tracking Link/i })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Regenerate Tracking Link/i })
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(/New one-time guest tracking link generated/i)
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      unmount();
    }
  });

  it("shows terminal 30-day policy notice on CLOSED complaints when expanded and disables controls on anonymised complaints", async () => {
    const user = userEvent.setup();
    const closed = buildComplaint({ status: "CLOSED" });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: closed }));

    const { unmount } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    const closedSection = await screen.findByRole("region", {
      name: "Guest Tracking Token Controls",
    });
    expect(screen.queryByText("Terminal complaint tracking policy")).not.toBeInTheDocument();
    await user.click(within(closedSection).getByRole("button", { name: "Manage Access" }));
    expect(await screen.findByText("Terminal complaint tracking policy")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Regenerate Tracking Link" })).toBeInTheDocument();

    unmount();

    // Anonymised complaint: disclosure toggle and both controls hidden
    vi.restoreAllMocks();
    const anonymised = buildComplaint({
      status: "CLOSED",
      anonymisedAt: "2026-12-01T00:00:00.000Z",
      guestName: null,
      email: null,
      phone: null,
      roomNumber: null,
      block: null,
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJsonResponse({ data: anonymised }));

    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("Tracking controls unavailable")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Manage Access" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revoke Tracking Link" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Regenerate Tracking Link" })
    ).not.toBeInTheDocument();
  });

  it("prevents duplicate submissions and handles 409 conflict, 403, 404, and 401 logout", async () => {
    const user = userEvent.setup();
    const initial = buildComplaint();
    const onLogout = vi.fn();

    let resolvePending;
    let revokeCount = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/tracking-token/revoke") && init?.method === "POST") {
        revokeCount += 1;
        if (revokeCount === 1) {
          return new Promise((resolve) => {
            resolvePending = resolve;
          });
        }
        if (revokeCount === 2) {
          return Promise.resolve(mockJsonResponse({ message: "Forbidden." }, 403));
        }
        if (revokeCount === 3) {
          return Promise.resolve(mockJsonResponse({ message: "Complaint not found." }, 404));
        }
        return Promise.resolve(mockJsonResponse({ message: "Session expired." }, 401));
      }
      return Promise.resolve(mockJsonResponse({ data: initial }));
    });

    render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-1"
        onBack={vi.fn()}
        onLogout={onLogout}
      />
    );

    // Expand tracking controls first
    await user.click(await screen.findByRole("button", { name: "Manage Access" }));

    // 1. Duplicate confirm clicks prevented while pending; resolves with 409 conflict
    await user.click(await screen.findByRole("button", { name: "Revoke Tracking Link" }));
    const dialog1 = await screen.findByRole("dialog");
    const confirmBtn1 = within(dialog1).getByRole("button", { name: "Confirm Revocation" });
    await user.click(confirmBtn1);
    await user.click(confirmBtn1);
    expect(revokeCount).toBe(1);

    resolvePending(mockJsonResponse({ message: "Already anonymised." }, 409));
    expect(await screen.findByText("Already anonymised.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh Complaint" })).toBeInTheDocument();

    // 2. 403 inline without logout
    await user.click(screen.getByRole("button", { name: "Revoke Tracking Link" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Revocation" })
    );
    expect(await screen.findByText("Forbidden.")).toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();

    // 3. 404 inline without logout
    await user.click(screen.getByRole("button", { name: "Revoke Tracking Link" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Revocation" })
    );
    expect(await screen.findByText("Complaint not found.")).toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();

    // 4. 401 invokes centralized logout
    await user.click(screen.getByRole("button", { name: "Revoke Tracking Link" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Revocation" })
    );
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
  });

  it("clears regenerated tracking URL and blocks stale token responses when switching complaints", async () => {
    const user = userEvent.setup();
    const complaintA = buildComplaint({ id: "cmp-A", subject: "Complaint A" });
    const complaintB = buildComplaint({ id: "cmp-B", subject: "Complaint B" });
    const urlA = "https://peniel.example/track?token=token-for-A";

    let resolveRegenA;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/cmp-A/tracking-token/regenerate") && init?.method === "POST") {
        return new Promise((resolve) => {
          resolveRegenA = resolve;
        });
      }
      if (url.endsWith("/cmp-A")) return Promise.resolve(mockJsonResponse({ data: complaintA }));
      if (url.endsWith("/cmp-B")) return Promise.resolve(mockJsonResponse({ data: complaintB }));
      return Promise.resolve(mockJsonResponse({ data: {} }));
    });

    const { rerender } = render(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-A"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("Complaint A");
    await user.click(screen.getByRole("button", { name: "Manage Access" }));
    await user.click(screen.getByRole("button", { name: "Regenerate Tracking Link" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm Regeneration" })
    );

    await waitFor(() => expect(typeof resolveRegenA).toBe("function"));

    // Switch to complaint B while A's regeneration is still pending
    rerender(
      <StaffComplaintDetailPage
        token="mgmt-jwt"
        user={MGMT_USER}
        complaintId="cmp-B"
        onBack={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("Complaint B")).toBeInTheDocument();

    // Resolve A's stale regeneration -> must NOT display A's URL or success banner on B
    resolveRegenA(
      mockJsonResponse({
        data: {
          complaintId: "cmp-A",
          reference: complaintA.reference,
          trackingToken: "token-for-A",
          trackingUrl: urlA,
          trackingTokenExpiresAt: null,
        },
      })
    );
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("Complaint B")).toBeInTheDocument();
    expect(screen.queryByText(urlA)).not.toBeInTheDocument();
    expect(screen.queryByText("New guest tracking link generated.")).not.toBeInTheDocument();
  });
});
