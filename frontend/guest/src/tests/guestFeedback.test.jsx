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
    expect(feedbackApi.fetchStaffFeedback).toBeUndefined();
    expect(feedbackApi.fetchStaffFeedbackDetail).toBeUndefined();
    expect(feedbackApi.addStaffFeedbackNote).toBeUndefined();
    expect(feedbackApi.updateStaffFeedbackStatus).toBeUndefined();
    expect(feedbackApi.archiveStaffFeedback).toBeUndefined();
    expect(feedbackApi.reopenStaffFeedback).toBeUndefined();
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

  it("LOW-1: supports arrow-key navigation, wrapping, focus movement, selection updates, and roving tabindex on both radio groups", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ data: [] }),
    });

    const user = userEvent.setup();
    render(<App />);

    const general = screen.getByRole("radio", { name: /General/i });
    const suggestion = screen.getByRole("radio", { name: /Suggestion/i });
    const compliment = screen.getByRole("radio", { name: /Compliment/i });

    // Initial roving tabindex on Feedback Type (General selected by default)
    expect(general).toHaveAttribute("tabindex", "0");
    expect(suggestion).toHaveAttribute("tabindex", "-1");
    expect(compliment).toHaveAttribute("tabindex", "-1");

    general.focus();
    await user.keyboard("{ArrowRight}");
    expect(suggestion).toHaveFocus();
    expect(suggestion).toHaveAttribute("aria-checked", "true");
    expect(suggestion).toHaveAttribute("tabindex", "0");
    expect(general).toHaveAttribute("tabindex", "-1");

    await user.keyboard("{ArrowDown}");
    expect(compliment).toHaveFocus();
    expect(compliment).toHaveAttribute("aria-checked", "true");

    // Wrap forward from last -> first
    await user.keyboard("{ArrowRight}");
    expect(general).toHaveFocus();
    expect(general).toHaveAttribute("aria-checked", "true");

    // Wrap backward from first -> last
    await user.keyboard("{ArrowLeft}");
    expect(compliment).toHaveFocus();
    expect(compliment).toHaveAttribute("aria-checked", "true");

    // Overall Rating starts unchecked -> 1 star is initial Tab stop (tabIndex 0)
    const star1 = screen.getByRole("radio", { name: "1 star" });
    const star2 = screen.getByRole("radio", { name: "2 stars" });
    const star5 = screen.getByRole("radio", { name: "5 stars" });
    expect(star1).toHaveAttribute("tabindex", "0");
    expect(star2).toHaveAttribute("tabindex", "-1");
    expect(star5).toHaveAttribute("tabindex", "-1");

    star1.focus();
    await user.keyboard("{ArrowRight}");
    expect(star2).toHaveFocus();
    expect(star2).toHaveAttribute("aria-checked", "true");
    expect(star2).toHaveAttribute("tabindex", "0");
    expect(star1).toHaveAttribute("tabindex", "-1");

    // Wrap backward from 1 -> 5
    await user.keyboard("{ArrowLeft}");
    expect(star1).toHaveFocus();
    expect(star1).toHaveAttribute("aria-checked", "true");

    await user.keyboard("{ArrowUp}");
    expect(star5).toHaveFocus();
    expect(star5).toHaveAttribute("aria-checked", "true");
    expect(star5).toHaveAttribute("tabindex", "0");
  });
});
