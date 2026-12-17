import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  ApiError,
  addStaffFeedbackNote,
  archiveStaffFeedback,
  fetchStaffFeedback,
  fetchStaffFeedbackDetail,
  reopenStaffFeedback,
  updateStaffFeedbackStatus,
} from "../api/staffFeedback.js";
import {
  FEEDBACK_KINDS,
  FEEDBACK_STATUSES,
  FEEDBACK_STATUS_LABELS,
  FEEDBACK_TOPICS,
  getAllowedFeedbackActions,
} from "../utils/feedbackConfig.js";
import { FeedbackStatusBadge } from "../components/FeedbackStatusBadge.jsx";

describe("Task 5E-1 — Feedback Configuration & Action Helpers", () => {
  it("matches authoritative backend kinds, topics, and statuses", () => {
    expect(FEEDBACK_KINDS).toEqual(["GENERAL", "SUGGESTION", "COMPLIMENT"]);
    expect(FEEDBACK_TOPICS).toEqual([
      "Facilities",
      "Accommodation",
      "Food",
      "Staff",
      "Services",
      "Security",
      "Overall Experience",
      "Other",
    ]);
    expect(FEEDBACK_STATUSES).toEqual([
      "NEW",
      "REVIEWED",
      "ACTION_REQUIRED",
      "COMPLETED",
      "ARCHIVED",
    ]);
  });

  it("computes exact allowed actions for MANAGEMENT across all statuses", () => {
    expect(getAllowedFeedbackActions("MANAGEMENT", "NEW")).toEqual({
      nextStatus: "REVIEWED",
      nextStatusLabel: "Reviewed",
      canArchive: true,
      canReopen: false,
      canManageStatus: true,
    });
    expect(getAllowedFeedbackActions("MANAGEMENT", "REVIEWED")).toEqual({
      nextStatus: "ACTION_REQUIRED",
      nextStatusLabel: "Action Required",
      canArchive: true,
      canReopen: false,
      canManageStatus: true,
    });
    expect(getAllowedFeedbackActions("MANAGEMENT", "ACTION_REQUIRED")).toEqual({
      nextStatus: "COMPLETED",
      nextStatusLabel: "Completed",
      canArchive: true,
      canReopen: false,
      canManageStatus: true,
    });
    expect(getAllowedFeedbackActions("MANAGEMENT", "COMPLETED")).toEqual({
      nextStatus: null,
      nextStatusLabel: null,
      canArchive: true,
      canReopen: false,
      canManageStatus: true,
    });
    expect(getAllowedFeedbackActions("MANAGEMENT", "ARCHIVED")).toEqual({
      nextStatus: null,
      nextStatusLabel: null,
      canArchive: false,
      canReopen: true,
      canManageStatus: true,
    });
  });

  it("computes exact allowed actions for FRONT_DESK across all statuses", () => {
    expect(getAllowedFeedbackActions("FRONT_DESK", "NEW")).toEqual({
      nextStatus: "REVIEWED",
      nextStatusLabel: "Reviewed",
      canArchive: false,
      canReopen: false,
      canManageStatus: true,
    });
    expect(getAllowedFeedbackActions("FRONT_DESK", "REVIEWED")).toEqual({
      nextStatus: "ACTION_REQUIRED",
      nextStatusLabel: "Action Required",
      canArchive: true,
      canReopen: false,
      canManageStatus: true,
    });
    expect(getAllowedFeedbackActions("FRONT_DESK", "ACTION_REQUIRED")).toEqual({
      nextStatus: "COMPLETED",
      nextStatusLabel: "Completed",
      canArchive: false,
      canReopen: false,
      canManageStatus: true,
    });
    expect(getAllowedFeedbackActions("FRONT_DESK", "COMPLETED")).toEqual({
      nextStatus: null,
      nextStatusLabel: null,
      canArchive: true,
      canReopen: false,
      canManageStatus: true,
    });
    expect(getAllowedFeedbackActions("FRONT_DESK", "ARCHIVED")).toEqual({
      nextStatus: null,
      nextStatusLabel: null,
      canArchive: false,
      canReopen: false,
      canManageStatus: false,
    });
  });

  it("returns no status actions for DEPARTMENT, unknown roles, or invalid statuses", () => {
    const none = {
      nextStatus: null,
      nextStatusLabel: null,
      canArchive: false,
      canReopen: false,
      canManageStatus: false,
    };
    for (const status of FEEDBACK_STATUSES) {
      expect(getAllowedFeedbackActions("DEPARTMENT", status)).toEqual(none);
      expect(getAllowedFeedbackActions("GUEST", status)).toEqual(none);
      expect(getAllowedFeedbackActions(null, status)).toEqual(none);
    }
    expect(getAllowedFeedbackActions("MANAGEMENT", "INVALID_STATUS")).toEqual(none);
  });
});

describe("Task 5E-1 — FeedbackStatusBadge", () => {
  it("renders readable labels for all five feedback statuses and handles unexpected values safely", () => {
    for (const status of FEEDBACK_STATUSES) {
      const { unmount } = render(<FeedbackStatusBadge status={status} />);
      expect(screen.getByText(FEEDBACK_STATUS_LABELS[status])).toBeInTheDocument();
      unmount();
    }

    const { unmount } = render(<FeedbackStatusBadge status="CUSTOM_STATE" />);
    expect(screen.getByText("CUSTOM_STATE")).toBeInTheDocument();
    unmount();

    render(<FeedbackStatusBadge status={null} />);
    expect(screen.getByText("Unknown")).toBeInTheDocument();
  });
});

describe("Task 5E-1 — Staff Feedback API Client", () => {
  const token = "staff-jwt-token";

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("encodes allowed query parameters and ignores empty or unapproved filter keys in fetchStaffFeedback", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: { items: [], pagination: { page: 2, pageSize: 10, total: 0, totalPages: 0 } },
      }),
    });

    const result = await fetchStaffFeedback(token, {
      page: 2,
      pageSize: 10,
      status: "REVIEWED",
      topic: "Overall Experience",
      kind: "COMPLIMENT",
      from: "2026-12-01",
      to: "2026-12-16",
      reference: "PFB-20261216",
      email: "should-not-be-sent@example.com",
      phone: "+2348011122233",
    });

    expect(result.pagination.page).toBe(2);
    const [url, options] = fetchSpy.mock.calls[0];
    expect(options.method).toBe("GET");
    expect(options.headers.Authorization).toBe(`Bearer ${token}`);
    expect(url).toContain("/api/v1/staff/feedback?");
    expect(url).toContain("page=2");
    expect(url).toContain("pageSize=10");
    expect(url).toContain("status=REVIEWED");
    expect(url).toContain("topic=Overall+Experience");
    expect(url).toContain("kind=COMPLIMENT");
    expect(url).toContain("from=2026-12-01");
    expect(url).toContain("to=2026-12-16");
    expect(url).toContain("reference=PFB-20261216");
    expect(url).not.toContain("should-not-be-sent");
    expect(url).not.toContain("2348011122233");
  });

  it("calls detail, notes, status, archive, and reopen endpoints with exact methods and bodies", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue({ ok: true, json: async () => ({ data: { id: "fb-1" } }) });

    await fetchStaffFeedbackDetail(token, "fb-1");
    expect(fetchSpy.mock.calls[0][0]).toMatch(/\/api\/v1\/staff\/feedback\/fb-1$/);
    expect(fetchSpy.mock.calls[0][1].method).toBe("GET");

    await addStaffFeedbackNote(token, "fb-1", "Internal follow-up note.");
    expect(fetchSpy.mock.calls[1][0]).toMatch(/\/api\/v1\/staff\/feedback\/fb-1\/notes$/);
    expect(fetchSpy.mock.calls[1][1].method).toBe("POST");
    expect(JSON.parse(fetchSpy.mock.calls[1][1].body)).toEqual({
      note: "Internal follow-up note.",
    });

    await updateStaffFeedbackStatus(token, "fb-1", { status: "REVIEWED", note: "Checked." });
    expect(fetchSpy.mock.calls[2][0]).toMatch(/\/api\/v1\/staff\/feedback\/fb-1\/status$/);
    expect(fetchSpy.mock.calls[2][1].method).toBe("PATCH");
    expect(JSON.parse(fetchSpy.mock.calls[2][1].body)).toEqual({
      status: "REVIEWED",
      note: "Checked.",
    });

    await archiveStaffFeedback(token, "fb-1", { note: "Done." });
    expect(fetchSpy.mock.calls[3][0]).toMatch(/\/api\/v1\/staff\/feedback\/fb-1\/archive$/);
    expect(fetchSpy.mock.calls[3][1].method).toBe("POST");
    expect(JSON.parse(fetchSpy.mock.calls[3][1].body)).toEqual({ note: "Done." });

    await reopenStaffFeedback(token, "fb-1");
    expect(fetchSpy.mock.calls[4][0]).toMatch(/\/api\/v1\/staff\/feedback\/fb-1\/reopen$/);
    expect(fetchSpy.mock.calls[4][1].method).toBe("POST");
    expect(JSON.parse(fetchSpy.mock.calls[4][1].body)).toEqual({});
  });

  it("preserves ApiError HTTP status and field validation errors on failure", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({
        message: "Please correct the highlighted fields.",
        errors: { note: "Note must be at least 3 characters when provided." },
      }),
    });

    let caught = null;
    try {
      await addStaffFeedbackNote(token, "fb-1", "Hi");
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect(caught.status).toBe(400);
    expect(caught.message).toBe("Please correct the highlighted fields.");
    expect(caught.errors).toEqual({ note: "Note must be at least 3 characters when provided." });
  });
});
