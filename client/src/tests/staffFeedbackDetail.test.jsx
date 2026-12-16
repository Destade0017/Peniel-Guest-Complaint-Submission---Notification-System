import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StaffFeedbackDetailPage } from "../pages/StaffFeedbackDetailPage.jsx";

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
