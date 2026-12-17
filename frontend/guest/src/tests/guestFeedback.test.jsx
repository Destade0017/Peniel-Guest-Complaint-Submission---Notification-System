import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../GuestApp.jsx";
import * as feedbackApi from "../api/guestFeedback.js";
import { buildFeedbackPayload, validateFeedbackForm } from "../utils/validateFeedback.js";

const EXPECTED_TOPICS = [
  "Facilities",
  "Accommodation",
  "Food",
  "Staff",
  "Services",
  "Security",
  "Overall Experience",
  "Other",
];

describe("Phase 9B-4 — Public Guest Feedback Experience", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/feedback");
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/");
  });

  it("1, 2, 3, 4 & 19. renders /feedback route, activates Share Feedback nav, displays all 8 topics & 3 kinds, and preserves all staff feedback API exports", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ data: [] }),
    });

    render(<App />);

    expect(screen.getByRole("heading", { name: "Guest Feedback" })).toBeInTheDocument();
    const feedbackNav = screen.getByRole("button", { name: "Share Feedback" });
    expect(feedbackNav).toHaveAttribute("aria-current", "page");

    // All 3 feedback kinds available
    expect(screen.getByRole("radio", { name: /General/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Suggestion/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Compliment/i })).toBeInTheDocument();

    // All 8 approved topics available
    const topicSelect = screen.getByLabelText(/Topic/i);
    const topicOptions = Array.from(topicSelect.querySelectorAll("option"))
      .filter((o) => o.value !== "")
      .map((o) => o.value);
    expect(topicOptions).toEqual(EXPECTED_TOPICS);

    // Existing staff feedback API exports remain intact alongside submitGuestFeedback
    expect(typeof feedbackApi.submitGuestFeedback).toBe("function");
    expect(typeof feedbackApi.fetchStaffFeedback).toBe("function");
    expect(typeof feedbackApi.fetchStaffFeedbackDetail).toBe("function");
    expect(typeof feedbackApi.addStaffFeedbackNote).toBe("function");
    expect(typeof feedbackApi.updateStaffFeedbackStatus).toBe("function");
    expect(typeof feedbackApi.archiveStaffFeedback).toBe("function");
    expect(typeof feedbackApi.reopenStaffFeedback).toBe("function");
  });

  it("5, 7, 16, 17 & 18. submits anonymous feedback with rating: null, displays reference without unsupported tracking/email claims, and resets on Submit another", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (String(url).includes("/api/v1/feedback") && init?.method === "POST") {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            data: {
              reference: "FB-20261216-ANON01",
              status: "NEW",
              createdAt: "2026-12-16T12:00:00.000Z",
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ data: [] }) };
    });

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("radio", { name: /Suggestion/i }));
    await user.selectOptions(screen.getByLabelText(/Topic/i), "Facilities");
    await user.type(
      screen.getByLabelText(/Feedback Message/i),
      "Adding clearer signage near the courtyard elevator would help new guests."
    );

    await user.click(screen.getByRole("button", { name: "Submit Feedback" }));

    expect(await screen.findByTestId("feedback-reference")).toHaveTextContent("FB-20261216-ANON01");
    expect(screen.getByText(/Thank You for Your Feedback/i)).toBeInTheDocument();

    // No unsupported tracking or email notification promises
    const bodyText = document.body.textContent;
    expect(bodyText).not.toMatch(/track your feedback|sent.*email|email notification/i);

    // Verify exact payload: rating is null (never ""), optional contact fields are null
    const postCall = fetchSpy.mock.calls.find(
      ([url, init]) => String(url).includes("/api/v1/feedback") && init?.method === "POST"
    );
    expect(postCall).toBeTruthy();
    const sent = JSON.parse(postCall[1].body);
    expect(sent).toEqual({
      kind: "SUGGESTION",
      topic: "Facilities",
      message: "Adding clearer signage near the courtyard elevator would help new guests.",
      rating: null,
      guestName: null,
      email: null,
      phone: null,
      roomNumber: null,
      block: null,
    });

    // Submit another feedback resets cleanly to an empty form
    await user.click(screen.getByRole("button", { name: "Submit another feedback" }));
    expect(screen.getByLabelText(/Feedback Message/i)).toHaveValue("");
    expect(screen.getByLabelText(/Topic/i)).toHaveValue("");
  });

  it("6 & 8. submits identified feedback with valid 1-5 rating and optional stay details", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (String(url).includes("/api/v1/feedback") && init?.method === "POST") {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            data: {
              reference: "FB-20261216-ID0001",
              status: "NEW",
              createdAt: "2026-12-16T12:15:00.000Z",
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ data: [] }) };
    });

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("radio", { name: /Compliment/i }));
    await user.selectOptions(screen.getByLabelText(/Topic/i), "Staff");
    await user.type(
      screen.getByLabelText(/Feedback Message/i),
      "The Front Desk staff were warm, attentive, and quick during check-in."
    );
    await user.click(screen.getByRole("radio", { name: "5 stars" }));
    await user.type(screen.getByLabelText(/Full Name/i), "Ngozi Eze");
    await user.type(screen.getByLabelText(/Email Address/i), "Ngozi@Example.com");
    await user.type(screen.getByLabelText(/Phone Number/i), "+2348055566677");
    await user.type(screen.getByLabelText(/Apartment \/ Room Number/i), "B-108");
    await user.selectOptions(screen.getByLabelText(/Block/i), "BETHANY");

    await user.click(screen.getByRole("button", { name: "Submit Feedback" }));
    expect(await screen.findByTestId("feedback-reference")).toHaveTextContent("FB-20261216-ID0001");

    const postCall = fetchSpy.mock.calls.find(
      ([url, init]) => String(url).includes("/api/v1/feedback") && init?.method === "POST"
    );
    const sent = JSON.parse(postCall[1].body);
    expect(sent).toEqual({
      kind: "COMPLIMENT",
      topic: "Staff",
      message: "The Front Desk staff were warm, attentive, and quick during check-in.",
      rating: 5,
      guestName: "Ngozi Eze",
      email: "ngozi@example.com",
      phone: "+2348055566677",
      roomNumber: "B-108",
      block: "BETHANY",
    });
  });

  it("9 & 10. validates message length (5-3000) and rejects invalid topic, kind, or rating values", () => {
    expect(
      validateFeedbackForm({ kind: "INVALID", topic: "Unknown", message: "Hi", rating: 6 })
    ).toMatchObject({
      kind: expect.any(String),
      topic: expect.any(String),
      message: expect.any(String),
      rating: expect.any(String),
    });

    expect(
      validateFeedbackForm({
        kind: "GENERAL",
        topic: "Food",
        message: "a".repeat(3001),
        rating: 0,
      })
    ).toMatchObject({
      message: expect.stringMatching(/3000/),
      rating: expect.any(String),
    });

    expect(
      validateFeedbackForm({
        kind: "GENERAL",
        topic: "Food",
        message: "Breakfast buffet was fresh.",
        rating: null,
      })
    ).toEqual({});

    expect(
      buildFeedbackPayload({
        kind: "GENERAL",
        topic: "Food",
        message: "Breakfast buffet was fresh.",
        rating: "",
      }).rating
    ).toBeNull();
  });

  it("11, 12, 13, 14 & 15. handles server validation errors, 429 rate limits, network failure + retry, duplicate submit prevention, and preserves entered values", async () => {
    let resolvePending;
    const pendingPost = new Promise((resolve) => {
      resolvePending = resolve;
    });

    let postCount = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (String(url).includes("/api/v1/feedback") && init?.method === "POST") {
        postCount += 1;
        if (postCount === 1) {
          return {
            ok: false,
            status: 400,
            json: async () => ({
              message: "Please correct the highlighted fields.",
              errors: { message: "Server rejected message content." },
            }),
          };
        }
        if (postCount === 2) {
          return {
            ok: false,
            status: 429,
            json: async () => ({ message: "Too many submissions." }),
          };
        }
        if (postCount === 3) {
          throw new Error("Offline");
        }
        return pendingPost;
      }
      return { ok: true, json: async () => ({ data: [] }) };
    });

    const user = userEvent.setup();
    render(<App />);

    await user.selectOptions(screen.getByLabelText(/Topic/i), "Security");
    await user.type(
      screen.getByLabelText(/Feedback Message/i),
      "Gate security team was very courteous during late arrival."
    );
    await user.type(screen.getByLabelText(/Full Name/i), "Seyi Ade");

    // 1. Server 400 validation error -> accessible alert + preserved values
    await user.click(screen.getByRole("button", { name: "Submit Feedback" }));
    expect(await screen.findByText("Server rejected message content.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Full Name/i)).toHaveValue("Seyi Ade");

    // 2. 429 rate limit -> friendly warning with Retry
    await user.click(screen.getByRole("button", { name: "Submit Feedback" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/Too many feedback submissions/i);

    // 3. Retry hits network failure -> error alert with Retry + values preserved
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not reach the server/i);
    expect(screen.getByLabelText(/Feedback Message/i)).toHaveValue(
      "Gate security team was very courteous during late arrival."
    );

    // 4. Retry initiates pending POST -> duplicate click while pending does NOT fire another POST
    await user.click(screen.getByRole("button", { name: "Retry" }));
    const submittingBtn = screen.getByRole("button", { name: /Submitting feedback/i });
    expect(submittingBtn).toBeDisabled();
    await user.click(submittingBtn);
    expect(postCount).toBe(4);

    resolvePending({
      ok: true,
      status: 201,
      json: async () => ({
        data: {
          reference: "FB-20261216-RETRY1",
          status: "NEW",
          createdAt: "2026-12-16T12:30:00.000Z",
        },
      }),
    });

    expect(await screen.findByTestId("feedback-reference")).toHaveTextContent("FB-20261216-RETRY1");
  });
});
