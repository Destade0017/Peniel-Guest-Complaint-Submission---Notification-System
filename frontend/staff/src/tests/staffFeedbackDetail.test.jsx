import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render as rtlRender, screen, waitFor, within } from "@testing-library/react";
import { ToastProvider } from "../components/toast/index.js";

const render = (ui, options) => rtlRender(ui, { wrapper: ToastProvider, ...options });
import userEvent from "@testing-library/user-event";
import { StaffFeedbackDetailPage } from "../pages/StaffFeedbackDetailPage.jsx";
import { FeedbackDetailWorkspace } from "../components/feedback/FeedbackDetailWorkspace.jsx";

const MGMT_USER = {
  id: "u-mgmt",
  email: "management@peniel.example",
  role: "MANAGEMENT",
  displayName: "Management",
  isActive: true,
};

const FRONT_DESK_USER = {
  id: "u-fd",
  email: "frontdesk@peniel.example",
  role: "FRONT_DESK",
  displayName: "Front Desk",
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

function makeFeedback(overrides = {}) {
  return {
    id: "fb-101",
    reference: "PFB-20261216-XYZ999",
    kind: "SUGGESTION",
    topic: "Services",
    message: "Please extend pool opening hours until 9pm on weekends.",
    rating: 4,
    guestName: "Adaeze Nwosu",
    email: "adaeze-secret@example.com",
    phone: "+2348099911122",
    roomNumber: "E-204",
    block: "EBENEZER",
    status: "NEW",
    createdAt: "2026-12-16T09:00:00.000Z",
    updatedAt: "2026-12-16T09:00:00.000Z",
    activities: [
      {
        id: "act-1",
        actorRole: "GUEST",
        actorLabel: "Adaeze Nwosu",
        action: "FEEDBACK_SUBMITTED",
        fromStatus: null,
        toStatus: "NEW",
        note: null,
        createdAt: "2026-12-16T09:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

function mockJson(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe("Task 5E-3 — StaffFeedbackDetailPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("1. Detail rendering, role-based privacy & activity history", () => {
    it("renders full details, contact info, and chronological activities for MANAGEMENT", async () => {
      const fb = makeFeedback({
        status: "REVIEWED",
        activities: [
          {
            id: "act-1",
            actorRole: "GUEST",
            actorLabel: "Adaeze Nwosu",
            action: "FEEDBACK_SUBMITTED",
            fromStatus: null,
            toStatus: "NEW",
            note: null,
            createdAt: "2026-12-16T09:00:00.000Z",
          },
          {
            id: "act-2",
            actorRole: "MANAGEMENT",
            actorLabel: "Management",
            action: "STATUS_CHANGED",
            fromStatus: "NEW",
            toStatus: "REVIEWED",
            note: "Discussed with pool supervisor.",
            createdAt: "2026-12-16T10:00:00.000Z",
          },
          {
            id: "act-3",
            actorRole: "DEPARTMENT",
            actorLabel: "Facility Department",
            action: "NOTE_ADDED",
            fromStatus: null,
            toStatus: null,
            note: "Lifeguard schedule checked.",
            createdAt: "2026-12-16T11:00:00.000Z",
          },
        ],
      });

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJson({ data: fb }));

      render(
        <StaffFeedbackDetailPage
          token="jwt-mgmt"
          user={MGMT_USER}
          feedbackId={fb.id}
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      expect(await screen.findByText("PFB-20261216-XYZ999")).toBeInTheDocument();
      expect(screen.getByText(/Please extend pool opening hours/)).toBeInTheDocument();
      expect(screen.getByText("Rating: 4/5")).toBeInTheDocument();
      expect(screen.getByText("Adaeze Nwosu")).toBeInTheDocument();
      expect(screen.getByText("E-204")).toBeInTheDocument();
      expect(screen.getByText("Ebenezer")).toBeInTheDocument();
      expect(screen.getByText("adaeze-secret@example.com")).toBeInTheDocument();
      expect(screen.getByText("+2348099911122")).toBeInTheDocument();

      expect(screen.getByText("Feedback Submitted")).toBeInTheDocument();
      expect(screen.getByText("Status Updated")).toBeInTheDocument();
      expect(screen.getByText("Internal Note Added")).toBeInTheDocument();
      expect(screen.getByText("Discussed with pool supervisor.")).toBeInTheDocument();
      expect(screen.getByText("Lifeguard schedule checked.")).toBeInTheDocument();
    });

    it("handles anonymous feedback without rating and omits email/phone for DEPARTMENT", async () => {
      const anonFb = makeFeedback({
        rating: null,
        guestName: null,
        email: null,
        phone: null,
        roomNumber: null,
        block: null,
      });

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJson({ data: anonFb }));

      const { unmount } = render(
        <StaffFeedbackDetailPage
          token="jwt-fd"
          user={FRONT_DESK_USER}
          feedbackId={anonFb.id}
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      expect(await screen.findByText(/Anonymous guest/i)).toBeInTheDocument();
      expect(screen.queryByText(/Rating:/i)).not.toBeInTheDocument();
      unmount();

      // Department view never renders email or phone even if present in mock payload
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJson({ data: makeFeedback() }));
      render(
        <StaffFeedbackDetailPage
          token="jwt-dept"
          user={DEPT_USER}
          feedbackId="fb-101"
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      expect(await screen.findByText("Adaeze Nwosu")).toBeInTheDocument();
      expect(screen.getByText("E-204")).toBeInTheDocument();
      expect(screen.queryByText("adaeze-secret@example.com")).not.toBeInTheDocument();
      expect(screen.queryByText("+2348099911122")).not.toBeInTheDocument();
      expect(screen.queryByText("Status Management")).not.toBeInTheDocument();
    });
  });

  describe("2. Internal notes (all roles, ARCHIVED support, validation & duplicate prevention)", () => {
    it("allows DEPARTMENT to add internal notes on ARCHIVED feedback, validates length, prevents duplicate submit, and preserves ARCHIVED status", async () => {
      const archivedFb = makeFeedback({ status: "ARCHIVED" });
      const updatedArchivedFb = makeFeedback({
        status: "ARCHIVED",
        activities: [
          ...archivedFb.activities,
          {
            id: "act-note-1",
            actorRole: "DEPARTMENT",
            actorLabel: "Facility Department",
            action: "NOTE_ADDED",
            fromStatus: null,
            toStatus: null,
            note: "Follow-up note on archived feedback.",
            createdAt: "2026-12-16T12:00:00.000Z",
          },
        ],
      });

      let resolvePost;
      const postPromise = new Promise((resolve) => {
        resolvePost = resolve;
      });

      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(mockJson({ data: archivedFb }))
        .mockReturnValueOnce(postPromise)
        .mockResolvedValueOnce(mockJson({ data: updatedArchivedFb }));

      const user = userEvent.setup();
      render(
        <StaffFeedbackDetailPage
          token="jwt-dept"
          user={DEPT_USER}
          feedbackId={archivedFb.id}
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      expect(await screen.findByText("Archived")).toBeInTheDocument();
      expect(screen.queryByText("Status Management")).not.toBeInTheDocument();

      const noteInput = screen.getByLabelText("Internal Note");
      const submitBtn = screen.getByRole("button", { name: "Add Internal Note" });

      // Validation: < 3 trimmed chars
      await user.type(noteInput, "  hi  ");
      await user.click(submitBtn);
      expect(screen.getByText(/at least 3 characters/i)).toBeInTheDocument();
      expect(fetchSpy).toHaveBeenCalledTimes(1); // Only initial GET

      // Validation: > 1500 chars
      await user.clear(noteInput);
      await user.click(noteInput);
      await user.paste("a".repeat(1501));
      await user.click(submitBtn);
      expect(screen.getByText(/1500 characters or fewer/i)).toBeInTheDocument();
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Valid submission disables button while pending
      await user.clear(noteInput);
      await user.type(noteInput, "Follow-up note on archived feedback.");
      await user.click(submitBtn);
      expect(screen.getByRole("button", { name: /Saving note/i })).toBeDisabled();

      resolvePost(mockJson({ data: { id: "act-note-1" } }, 201));

      expect(await screen.findByText("Follow-up note on archived feedback.")).toBeInTheDocument();
      expect(screen.getByText("Archived")).toBeInTheDocument(); // Status unchanged
      expect(noteInput).toHaveValue("");
    });
  });

  describe("3. Status management, role restrictions & inline archive/reopen confirmations", () => {
    it("enforces Front Desk role restrictions (no Archive on NEW, Archive allowed on REVIEWED, never Reopen)", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJson({ data: makeFeedback({ status: "NEW" }) }));
      const { unmount } = render(
        <StaffFeedbackDetailPage
          token="jwt-fd"
          user={FRONT_DESK_USER}
          feedbackId="fb-101"
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );
      expect(await screen.findByRole("button", { name: "Mark as Reviewed" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Archive Feedback" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Reopen to New" })).not.toBeInTheDocument();
      unmount();

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        mockJson({ data: makeFeedback({ status: "REVIEWED" }) })
      );
      const { unmount: unmount2 } = render(
        <StaffFeedbackDetailPage
          token="jwt-fd"
          user={FRONT_DESK_USER}
          feedbackId="fb-101"
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );
      expect(await screen.findByRole("button", { name: "Mark as Action Required" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Archive Feedback" })).toBeInTheDocument();
      unmount2();

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        mockJson({ data: makeFeedback({ status: "ARCHIVED" }) })
      );
      render(
        <StaffFeedbackDetailPage
          token="jwt-fd"
          user={FRONT_DESK_USER}
          feedbackId="fb-101"
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );
      expect(await screen.findByText("Archived")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Reopen to New" })).not.toBeInTheDocument();
    });

    it("supports Management normal advance, Archive confirmation + cancel, and Reopen confirmation", async () => {
      const initial = makeFeedback({ status: "NEW" });
      const reviewed = makeFeedback({ status: "REVIEWED" });
      const archived = makeFeedback({ status: "ARCHIVED" });
      const reopened = makeFeedback({ status: "NEW" });

      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(mockJson({ data: initial }))
        .mockResolvedValueOnce(mockJson({ data: reviewed }))
        .mockResolvedValueOnce(mockJson({ data: archived }))
        .mockResolvedValueOnce(mockJson({ data: reopened }));

      const user = userEvent.setup();
      render(
        <StaffFeedbackDetailPage
          token="jwt-mgmt"
          user={MGMT_USER}
          feedbackId="fb-101"
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      // Step 1: Normal progression NEW -> REVIEWED with optional note
      await screen.findByRole("button", { name: "Mark as Reviewed" });
      await user.type(screen.getByLabelText("Optional Transition Note"), "Reviewed in standup.");
      await user.click(screen.getByRole("button", { name: "Mark as Reviewed" }));
      expect(await screen.findByText(/Status updated to Reviewed/i)).toBeInTheDocument();
      expect(fetchSpy.mock.calls[1][1].method).toBe("PATCH");
      expect(JSON.parse(fetchSpy.mock.calls[1][1].body)).toEqual({
        status: "REVIEWED",
        note: "Reviewed in standup.",
      });

      // Step 2: Archive confirmation -> Cancel leaves feedback unchanged
      await user.click(screen.getByRole("button", { name: "Archive Feedback" }));
      expect(screen.getByRole("button", { name: "Confirm Archive" })).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("button", { name: "Confirm Archive" })).not.toBeInTheDocument();
      expect(fetchSpy).toHaveBeenCalledTimes(2);

      // Step 3: Confirm Archive -> POST /archive
      await user.click(screen.getByRole("button", { name: "Archive Feedback" }));
      await user.click(screen.getByRole("button", { name: "Confirm Archive" }));
      expect(await screen.findByText(/Feedback has been archived/i)).toBeInTheDocument();
      expect(fetchSpy.mock.calls[2][0]).toMatch(/\/archive$/);

      // Step 4: Reopen confirmation -> POST /reopen
      await user.click(screen.getByRole("button", { name: "Reopen to New" }));
      await user.click(screen.getByRole("button", { name: "Confirm Reopen" }));
      expect(await screen.findByText(/Feedback has been reopened to New/i)).toBeInTheDocument();
      expect(fetchSpy.mock.calls[3][0]).toMatch(/\/reopen$/);
    });
  });

  describe("4. Error and conflict handling (400, 401, 403, 404, 409, retry)", () => {
    it("handles 409 conflict by syncing latest feedback detail and clearing confirmation", async () => {
      const stale = makeFeedback({ status: "REVIEWED" });
      const latest = makeFeedback({ status: "COMPLETED" });

      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(mockJson({ data: stale }))
        .mockResolvedValueOnce(mockJson({ message: "Conflict" }, 409))
        .mockResolvedValueOnce(mockJson({ data: latest }));

      const user = userEvent.setup();
      render(
        <StaffFeedbackDetailPage
          token="jwt-mgmt"
          user={MGMT_USER}
          feedbackId="fb-101"
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      await screen.findByRole("button", { name: "Archive Feedback" });
      await user.click(screen.getByRole("button", { name: "Archive Feedback" }));
      await user.click(screen.getByRole("button", { name: "Confirm Archive" }));

      expect(
        await screen.findByText(/synchronised with the latest version/i)
      ).toBeInTheDocument();
      await waitFor(() => expect(screen.getByText("Completed")).toBeInTheDocument());
      expect(screen.queryByRole("button", { name: "Confirm Archive" })).not.toBeInTheDocument();
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });

    it("handles 404 not-found state with back link and recoverable fetch error with retry", async () => {
      const onBack = vi.fn();
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJson({ message: "Not found" }, 404));

      const user = userEvent.setup();
      const { unmount } = render(
        <StaffFeedbackDetailPage
          token="jwt-mgmt"
          user={MGMT_USER}
          feedbackId="missing-id"
          onBack={onBack}
          onLogout={vi.fn()}
        />
      );

      expect(await screen.findByText(/Feedback record not found/i)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Back to Feedback/i }));
      expect(onBack).toHaveBeenCalledTimes(1);
      unmount();

      // Recoverable 500 -> Retry loads detail
      vi.spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(mockJson({ message: "Temporary server error" }, 500))
        .mockResolvedValueOnce(mockJson({ data: makeFeedback() }));

      render(
        <StaffFeedbackDetailPage
          token="jwt-mgmt"
          user={MGMT_USER}
          feedbackId="fb-101"
          onBack={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      expect(await screen.findByText(/Temporary server error/i)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Retry" }));
      expect(await screen.findByText("PFB-20261216-XYZ999")).toBeInTheDocument();
    });

    it("handles 400 validation error, 403 permission error, and 401 logout", async () => {
      const onLogout = vi.fn();
      vi.spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(mockJson({ data: makeFeedback({ status: "NEW" }) }))
        .mockResolvedValueOnce(
          mockJson({ message: "Validation failed", errors: { note: "Invalid transition note." } }, 400)
        )
        .mockResolvedValueOnce(mockJson({ message: "Forbidden action." }, 403))
        .mockResolvedValueOnce(mockJson({ message: "Session expired." }, 401));

      const user = userEvent.setup();
      render(
        <StaffFeedbackDetailPage
          token="jwt-mgmt"
          user={MGMT_USER}
          feedbackId="fb-101"
          onBack={vi.fn()}
          onLogout={onLogout}
        />
      );

      await screen.findByRole("button", { name: "Mark as Reviewed" });

      // 400
      await user.click(screen.getByRole("button", { name: "Mark as Reviewed" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Invalid transition note.");

      // 403
      await user.click(screen.getByRole("button", { name: "Mark as Reviewed" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Forbidden action.");

      // 401
      await user.click(screen.getByRole("button", { name: "Mark as Reviewed" }));
      await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
    });
  });
});

describe("Phase 6B — FeedbackDetailWorkspace Extraction & Race Hardening", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("supports embedded mode with headerActions and notifies onFeedbackUpdated after status mutations", async () => {
    const user = userEvent.setup();
    const initial = makeFeedback({ id: "fb-emb", status: "NEW" });
    const reviewed = makeFeedback({ id: "fb-emb", status: "REVIEWED" });
    const onFeedbackUpdated = vi.fn();

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockJson({ data: initial }))
      .mockResolvedValueOnce(mockJson({ data: reviewed }));

    render(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-emb"
        embedded
        headerActions={<button type="button">Open Full View</button>}
        onFeedbackUpdated={onFeedbackUpdated}
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("PFB-20261216-XYZ999")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open Full View" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Back to Feedback/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Mark as Reviewed" }));
    expect(await screen.findByText(/Status updated to Reviewed/i)).toBeInTheDocument();
    expect(onFeedbackUpdated).toHaveBeenCalledWith(reviewed);
  });

  it("prevents stale detail fetches, stale errors, and stale finally handlers from overwriting active feedback B", async () => {
    let resolveA;
    let rejectAError;
    let callNum = 0;

    const fbB = makeFeedback({
      id: "fb-B",
      reference: "PFB-20261216-BBBBBB",
      message: "Active feedback B message.",
    });
    const fbA = makeFeedback({
      id: "fb-A",
      reference: "PFB-20261216-AAAAAA",
      message: "Stale feedback A message.",
    });

    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      callNum += 1;
      const target = String(url);
      if (target.endsWith("/fb-A")) {
        if (callNum === 1) {
          return new Promise((resolve) => {
            resolveA = resolve;
          });
        }
        return new Promise((_, reject) => {
          rejectAError = reject;
        });
      }
      if (target.endsWith("/fb-B")) {
        return Promise.resolve(mockJson({ data: fbB }));
      }
      return Promise.resolve(mockJson({ data: fbB }));
    });

    const { rerender } = render(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-A"
        onLogout={vi.fn()}
      />
    );

    expect(screen.getByText(/Loading feedback details/i)).toBeInTheDocument();

    // Switch to B before A resolves; B resolves first
    rerender(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-B"
        onLogout={vi.fn()}
      />
    );
    expect(await screen.findByText("PFB-20261216-BBBBBB")).toBeInTheDocument();
    expect(screen.getByText("Active feedback B message.")).toBeInTheDocument();

    // Resolve stale A -> B must stay visible
    resolveA(mockJson({ data: fbA }));
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("PFB-20261216-BBBBBB")).toBeInTheDocument();
    expect(screen.getByText("Active feedback B message.")).toBeInTheDocument();
    expect(screen.queryByText("PFB-20261216-AAAAAA")).not.toBeInTheDocument();
    expect(screen.queryByText("Stale feedback A message.")).not.toBeInTheDocument();

    // Also verify a stale error from A never replaces B with an error screen
    rerender(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-A"
        onLogout={vi.fn()}
      />
    );
    rerender(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-B"
        onLogout={vi.fn()}
      />
    );
    expect(await screen.findByText("PFB-20261216-BBBBBB")).toBeInTheDocument();

    rejectAError({ status: 500, message: "Stale A error should be ignored." });
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("PFB-20261216-BBBBBB")).toBeInTheDocument();
    expect(screen.queryByText(/Stale A error should be ignored/i)).not.toBeInTheDocument();
  });

  it("prevents a stale Internal Note POST on feedback A from overwriting feedback B or clearing B's draft", async () => {
    const user = userEvent.setup();
    let resolveNoteA;
    const fbA = makeFeedback({ id: "fb-A", reference: "PFB-NOTE-AAA" });
    const fbB = makeFeedback({ id: "fb-B", reference: "PFB-NOTE-BBB" });
    const onFeedbackUpdated = vi.fn();

    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const target = String(url);
      if (target.endsWith("/fb-A/notes") && init?.method === "POST") {
        return new Promise((resolve) => {
          resolveNoteA = resolve;
        });
      }
      if (target.endsWith("/fb-A")) return Promise.resolve(mockJson({ data: fbA }));
      if (target.endsWith("/fb-B")) return Promise.resolve(mockJson({ data: fbB }));
      return Promise.resolve(mockJson({ data: fbB }));
    });

    const { rerender } = render(
      <FeedbackDetailWorkspace
        token="jwt-dept"
        user={DEPT_USER}
        feedbackId="fb-A"
        onFeedbackUpdated={onFeedbackUpdated}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("PFB-NOTE-AAA");
    await user.type(screen.getByLabelText("Internal Note"), "Draft note for feedback A");
    await user.click(screen.getByRole("button", { name: "Add Internal Note" }));
    await waitFor(() => expect(typeof resolveNoteA).toBe("function"));

    // Switch to B and type an unsaved draft on B
    rerender(
      <FeedbackDetailWorkspace
        token="jwt-dept"
        user={DEPT_USER}
        feedbackId="fb-B"
        onFeedbackUpdated={onFeedbackUpdated}
        onLogout={vi.fn()}
      />
    );
    await screen.findByText("PFB-NOTE-BBB");
    const draftInputB = screen.getByLabelText("Internal Note");
    await user.type(draftInputB, "Unsaved draft belonging to B");

    // Resolve stale note POST from A -> B's view, draft, and button must be completely untouched
    resolveNoteA(mockJson({ data: { id: "act-stale-A" } }, 201));
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("PFB-NOTE-BBB")).toBeInTheDocument();
    expect(draftInputB).toHaveValue("Unsaved draft belonging to B");
    expect(screen.queryByText("Internal note added.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Internal Note" })).not.toBeDisabled();
    expect(onFeedbackUpdated).not.toHaveBeenCalled();
  });

  it("prevents stale status mutation and 409 silent refresh from feedback A from affecting feedback B", async () => {
    const user = userEvent.setup();
    let resolveStatusA;
    let resolveRefreshA;
    const fbA = makeFeedback({ id: "fb-A", reference: "PFB-STAT-AAA", status: "NEW" });
    const fbB = makeFeedback({ id: "fb-B", reference: "PFB-STAT-BBB", status: "REVIEWED" });
    const onFeedbackUpdated = vi.fn();

    let fbAGets = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const target = String(url);
      if (target.endsWith("/fb-A/status") && init?.method === "PATCH") {
        return new Promise((resolve) => {
          resolveStatusA = resolve;
        });
      }
      if (target.endsWith("/fb-A")) {
        fbAGets += 1;
        if (fbAGets === 1) return Promise.resolve(mockJson({ data: fbA }));
        return new Promise((resolve) => {
          resolveRefreshA = resolve;
        });
      }
      if (target.endsWith("/fb-B")) return Promise.resolve(mockJson({ data: fbB }));
      return Promise.resolve(mockJson({ data: fbB }));
    });

    const { rerender } = render(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-A"
        onFeedbackUpdated={onFeedbackUpdated}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("PFB-STAT-AAA");
    await user.click(screen.getByRole("button", { name: "Mark as Reviewed" }));
    await waitFor(() => expect(typeof resolveStatusA).toBe("function"));

    // Switch to B while A's status PATCH is still in-flight
    rerender(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-B"
        onFeedbackUpdated={onFeedbackUpdated}
        onLogout={vi.fn()}
      />
    );
    expect(await screen.findByText("PFB-STAT-BBB")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark as Action Required" })).toBeInTheDocument();

    // Resolve stale A PATCH with 200 -> must NOT overwrite B or call onFeedbackUpdated
    resolveStatusA(mockJson({ data: { ...fbA, status: "REVIEWED" } }));
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("PFB-STAT-BBB")).toBeInTheDocument();
    expect(screen.queryByText(/Status updated to Reviewed/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark as Action Required" })).toBeInTheDocument();
    expect(onFeedbackUpdated).not.toHaveBeenCalled();

    // Also guard stale 409 silent refresh from A when switching to B
    rerender(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-A"
        onFeedbackUpdated={onFeedbackUpdated}
        onLogout={vi.fn()}
      />
    );
    await waitFor(() => expect(typeof resolveRefreshA).toBe("function"));
    rerender(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-B"
        onFeedbackUpdated={onFeedbackUpdated}
        onLogout={vi.fn()}
      />
    );
    expect(await screen.findByText("PFB-STAT-BBB")).toBeInTheDocument();
    resolveRefreshA(mockJson({ data: { ...fbA, status: "COMPLETED" } }));
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("PFB-STAT-BBB")).toBeInTheDocument();
    expect(screen.queryByText("PFB-STAT-AAA")).not.toBeInTheDocument();
    expect(onFeedbackUpdated).not.toHaveBeenCalled();
  });

  it("renders Warm Amber staff-only internal notes styling, keeps Guest Remark distinct, and hides contaminated PII for DEPARTMENT", async () => {
    const contaminated = makeFeedback({
      id: "fb-contam",
      status: "ARCHIVED",
      email: "leaked-dept-email@example.com",
      phone: "+2349990001111",
      activities: [
        {
          id: "act-note",
          actorRole: "DEPARTMENT",
          actorLabel: "Facility Department",
          action: "NOTE_ADDED",
          fromStatus: null,
          toStatus: null,
          note: "Staff-only inspection follow-up.",
          createdAt: "2026-12-16T11:00:00.000Z",
        },
      ],
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJson({ data: contaminated }));

    render(
      <FeedbackDetailWorkspace
        token="jwt-dept"
        user={DEPT_USER}
        feedbackId="fb-contam"
        onLogout={vi.fn()}
      />
    );

    expect(await screen.findByText("PFB-20261216-XYZ999")).toBeInTheDocument();
    expect(screen.queryByText("leaked-dept-email@example.com")).not.toBeInTheDocument();
    expect(screen.queryByText("+2349990001111")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Status Management" })).not.toBeInTheDocument();

    const guestRemark = screen.getByRole("region", { name: "Feedback Message" });
    expect(guestRemark.innerHTML).not.toContain("--staff-internal-");

    const noteRegion = screen.getByRole("region", { name: "Add Internal Note" });
    expect(noteRegion.innerHTML).toContain("--staff-internal-");
    expect(noteRegion).toHaveTextContent(/INTERNAL NOTE · STAFF ONLY/i);
    expect(screen.getByText("Staff-only inspection follow-up.").closest("li").innerHTML).toContain(
      "--staff-internal-"
    );
  });

  it("prevents stale Archive mutation (200 and 409) from feedback A from affecting feedback B's record, confirmation panel, or draft", async () => {
    const user = userEvent.setup();
    let resolveArchiveA1;
    let rejectArchiveA2;
    let archivePostCount = 0;
    let fbAGets = 0;

    const fbA = makeFeedback({ id: "fb-A", reference: "PFB-ARCH-AAA", status: "REVIEWED" });
    const fbB = makeFeedback({ id: "fb-B", reference: "PFB-ARCH-BBB", status: "COMPLETED" });
    const onFeedbackUpdated = vi.fn();

    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const target = String(url);
      if (target.endsWith("/fb-A/archive") && init?.method === "POST") {
        archivePostCount += 1;
        if (archivePostCount === 1) {
          return new Promise((resolve) => {
            resolveArchiveA1 = resolve;
          });
        }
        return new Promise((_, reject) => {
          rejectArchiveA2 = reject;
        });
      }
      if (target.endsWith("/fb-A")) {
        fbAGets += 1;
        return Promise.resolve(mockJson({ data: fbA }));
      }
      if (target.endsWith("/fb-B")) {
        return Promise.resolve(mockJson({ data: fbB }));
      }
      return Promise.resolve(mockJson({ data: fbB }));
    });

    const { rerender } = render(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-A"
        onFeedbackUpdated={onFeedbackUpdated}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("PFB-ARCH-AAA");
    await user.click(screen.getByRole("button", { name: "Archive Feedback" }));
    const confirmBtnA1 = screen.getByRole("button", { name: "Confirm Archive" });
    await user.click(confirmBtnA1);
    await user.click(confirmBtnA1); // duplicate click blocked while pending
    expect(archivePostCount).toBe(1);
    await waitFor(() => expect(typeof resolveArchiveA1).toBe("function"));

    // Switch to B, open B's own archive confirmation panel, and enter a draft transition note
    rerender(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-B"
        onFeedbackUpdated={onFeedbackUpdated}
        onLogout={vi.fn()}
      />
    );
    await screen.findByText("PFB-ARCH-BBB");
    await user.type(screen.getByLabelText("Optional Transition Note"), "Draft note for B");
    await user.click(screen.getByRole("button", { name: "Archive Feedback" }));
    expect(screen.getByRole("region", { name: "Confirm archive feedback" })).toBeInTheDocument();

    // Resolve stale A archive 200 -> B's record, open confirmation, and draft remain unaffected
    resolveArchiveA1(mockJson({ data: { ...fbA, status: "ARCHIVED" } }));
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("PFB-ARCH-BBB")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Confirm archive feedback" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm Archive" })).not.toBeDisabled();
    expect(screen.getByLabelText("Optional Transition Note")).toHaveValue("Draft note for B");
    expect(screen.queryByText(/Feedback has been archived/i)).not.toBeInTheDocument();
    expect(onFeedbackUpdated).not.toHaveBeenCalled();

    // Start second archive on A, switch to B, then reject A with 409 -> no conflict alert or refresh on B
    rerender(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-A"
        onFeedbackUpdated={onFeedbackUpdated}
        onLogout={vi.fn()}
      />
    );
    await screen.findByText("PFB-ARCH-AAA");
    await user.click(screen.getByRole("button", { name: "Archive Feedback" }));
    await user.click(screen.getByRole("button", { name: "Confirm Archive" }));
    await waitFor(() => expect(typeof rejectArchiveA2).toBe("function"));

    rerender(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-B"
        onFeedbackUpdated={onFeedbackUpdated}
        onLogout={vi.fn()}
      />
    );
    await screen.findByText("PFB-ARCH-BBB");
    await user.type(screen.getByLabelText("Optional Transition Note"), "Draft survives 409");
    await user.click(screen.getByRole("button", { name: "Archive Feedback" }));
    const aGetsBefore409 = fbAGets;

    rejectArchiveA2({ status: 409, message: "Conflict on A" });
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("PFB-ARCH-BBB")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Confirm archive feedback" })).toBeInTheDocument();
    expect(screen.getByLabelText("Optional Transition Note")).toHaveValue("Draft survives 409");
    expect(screen.queryByText(/synchronised with the latest version/i)).not.toBeInTheDocument();
    expect(fbAGets).toBe(aGetsBefore409);
    expect(onFeedbackUpdated).not.toHaveBeenCalled();
  });

  it("prevents stale Reopen mutation from feedback A from affecting feedback B's record, confirmation panel, or draft", async () => {
    const user = userEvent.setup();
    let resolveReopenA;
    let reopenPostCount = 0;

    const fbA = makeFeedback({ id: "fb-A", reference: "PFB-REOP-AAA", status: "ARCHIVED" });
    const fbB = makeFeedback({ id: "fb-B", reference: "PFB-REOP-BBB", status: "ARCHIVED" });
    const onFeedbackUpdated = vi.fn();

    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const target = String(url);
      if (target.endsWith("/fb-A/reopen") && init?.method === "POST") {
        reopenPostCount += 1;
        return new Promise((resolve) => {
          resolveReopenA = resolve;
        });
      }
      if (target.endsWith("/fb-A")) return Promise.resolve(mockJson({ data: fbA }));
      if (target.endsWith("/fb-B")) return Promise.resolve(mockJson({ data: fbB }));
      return Promise.resolve(mockJson({ data: fbB }));
    });

    const { rerender } = render(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-A"
        onFeedbackUpdated={onFeedbackUpdated}
        onLogout={vi.fn()}
      />
    );

    await screen.findByText("PFB-REOP-AAA");
    await user.click(screen.getByRole("button", { name: "Reopen to New" }));
    const confirmBtnA = screen.getByRole("button", { name: "Confirm Reopen" });
    await user.click(confirmBtnA);
    await user.click(confirmBtnA); // duplicate click blocked while pending
    expect(reopenPostCount).toBe(1);
    await waitFor(() => expect(typeof resolveReopenA).toBe("function"));

    // Switch to archived B, open B's own reopen confirmation panel, and enter a draft note
    rerender(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-B"
        onFeedbackUpdated={onFeedbackUpdated}
        onLogout={vi.fn()}
      />
    );
    await screen.findByText("PFB-REOP-BBB");
    await user.type(screen.getByLabelText("Optional Transition Note"), "Reopen reason for B");
    await user.click(screen.getByRole("button", { name: "Reopen to New" }));
    expect(screen.getByRole("region", { name: "Confirm reopen feedback" })).toBeInTheDocument();

    // Resolve stale A reopen 200 -> B remains Archived with confirmation and draft intact
    resolveReopenA(mockJson({ data: { ...fbA, status: "NEW" } }));
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText("PFB-REOP-BBB")).toBeInTheDocument();
    expect(screen.getByText("Archived")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Confirm reopen feedback" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm Reopen" })).not.toBeDisabled();
    expect(screen.getByLabelText("Optional Transition Note")).toHaveValue("Reopen reason for B");
    expect(screen.queryByText(/Feedback has been reopened to New/i)).not.toBeInTheDocument();
    expect(onFeedbackUpdated).not.toHaveBeenCalled();
  });

  it("avoids duplicating actor role suffixes in activity history while handling missing display names safely", async () => {
    const feedback = makeFeedback({
      id: "fb-actors",
      activities: [
        {
          id: "act-dup-suffix",
          actorLabel: "Peniel Management (MANAGEMENT)",
          actorRole: "MANAGEMENT",
          action: "NOTE_ADDED",
          fromStatus: null,
          toStatus: null,
          note: "Logged for quarterly hospitality review.",
          createdAt: "2026-12-16T10:00:00.000Z",
        },
        {
          id: "act-no-suffix",
          actorLabel: "Front Desk",
          actorRole: "FRONT_DESK",
          action: "STATUS_CHANGED",
          fromStatus: "NEW",
          toStatus: "REVIEWED",
          note: null,
          createdAt: "2026-12-16T10:05:00.000Z",
        },
        {
          id: "act-missing-label",
          actorLabel: null,
          actorRole: "DEPARTMENT",
          action: "NOTE_ADDED",
          fromStatus: null,
          toStatus: null,
          note: "Checked room lighting.",
          createdAt: "2026-12-16T10:10:00.000Z",
        },
        {
          id: "act-no-role",
          actorLabel: "Guest Portal",
          actorRole: null,
          action: "FEEDBACK_SUBMITTED",
          fromStatus: null,
          toStatus: "NEW",
          note: null,
          createdAt: "2026-12-16T09:30:00.000Z",
        },
      ],
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockJson({ data: feedback }));

    render(
      <FeedbackDetailWorkspace
        token="jwt-mgmt"
        user={MGMT_USER}
        feedbackId="fb-actors"
        onLogout={vi.fn()}
      />
    );

    const history = await screen.findByRole("region", { name: "Activity History" });
    expect(within(history).getByText("By Peniel Management (MANAGEMENT)")).toBeInTheDocument();
    expect(
      within(history).queryByText("By Peniel Management (MANAGEMENT) (MANAGEMENT)")
    ).not.toBeInTheDocument();
    expect(within(history).getByText("By Front Desk (FRONT_DESK)")).toBeInTheDocument();
    expect(within(history).getByText("By Staff (DEPARTMENT)")).toBeInTheDocument();
    expect(within(history).getByText("By Guest Portal")).toBeInTheDocument();
  });
});
