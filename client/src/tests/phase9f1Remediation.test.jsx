import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  ApiError,
  fetchComplaintCategories,
  fetchStaffComplaintDetail,
  fetchStaffComplaints,
  fetchStaffMe,
  requestJson,
} from "../api/complaints.js";
import { fetchStaffAccountDetail } from "../api/staffAccounts.js";
import { fetchStaffNotificationDetail } from "../api/staffNotifications.js";
import { fetchStaffFeedbackDetail } from "../api/feedback.js";
import { ComplaintForm } from "../components/ComplaintForm.jsx";

function hexToRelativeLuminance(hex) {
  const clean = hex.replace("#", "").trim();
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const channel = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function wcagContrastRatio(hexA, hexB) {
  const l1 = hexToRelativeLuminance(hexA);
  const l2 = hexToRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("Phase 9F-1 — F-1 Authenticated requestJson() cache: 'no-store'", () => {
  let originalFetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("passes cache: 'no-store' across all authenticated API helpers while preserving headers, method, body, credentials, and signal", async () => {
    const calls = [];
    globalThis.fetch = vi.fn(async (url, init) => {
      calls.push({ url, init });
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { id: "ok" } }),
      };
    });

    await fetchStaffMe("jwt-mgmt");
    await fetchStaffComplaints("jwt-mgmt", { status: "SUBMITTED" });
    await fetchStaffComplaintDetail("jwt-mgmt", "cmp-123");
    await fetchStaffAccountDetail("jwt-mgmt", "acc-123");
    await fetchStaffNotificationDetail("jwt-mgmt", "ntf-123");
    await fetchStaffFeedbackDetail("jwt-mgmt", "fbk-123");

    expect(calls).toHaveLength(6);
    for (const call of calls) {
      expect(call.init.cache).toBe("no-store");
      expect(call.init.headers.Authorization).toBe("Bearer jwt-mgmt");
      expect(call.init.headers.Accept).toBe("application/json");
    }

    const controller = new AbortController();
    await requestJson("/api/v1/staff/complaints/cmp-123/updates", {
      method: "POST",
      credentials: "same-origin",
      signal: controller.signal,
      headers: {
        authorization: "Bearer jwt-lowercase",
        "X-Custom-Header": "peniel-test",
      },
      body: JSON.stringify({ message: "Checked room" }),
    });

    const lastCall = calls[calls.length - 1];
    expect(lastCall.init.method).toBe("POST");
    expect(lastCall.init.credentials).toBe("same-origin");
    expect(lastCall.init.signal).toBe(controller.signal);
    expect(lastCall.init.cache).toBe("no-store");
    expect(lastCall.init.headers.Accept).toBe("application/json");
    expect(lastCall.init.headers["Content-Type"]).toBe("application/json");
    expect(lastCall.init.headers.authorization).toBe("Bearer jwt-lowercase");
    expect(lastCall.init.headers["X-Custom-Header"]).toBe("peniel-test");
    expect(lastCall.init.body).toBe(JSON.stringify({ message: "Checked room" }));
  });

  it("cannot be overridden by a caller passing a weaker cache mode on an authenticated request", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: { ok: true } }),
    }));
    globalThis.fetch = fetchMock;

    await requestJson("/api/v1/auth/me", {
      method: "GET",
      cache: "force-cache",
      headers: { Authorization: "Bearer jwt-token" },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].cache).toBe("no-store");
  });

  it("preserves ApiError normalization on authenticated failures and leaves public requests unforced", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: [{ key: "HOUSEKEEPING", label: "Housekeeping" }] }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({ message: "Forbidden for this role", errors: { role: ["denied"] } }),
      });
    globalThis.fetch = fetchMock;

    const categories = await fetchComplaintCategories();
    expect(categories).toHaveLength(1);
    expect(fetchMock.mock.calls[0][1].cache).toBeUndefined();

    await expect(
      fetchStaffComplaintDetail("jwt-dept", "cmp-denied")
    ).rejects.toMatchObject({
      name: "ApiError",
      status: 403,
      message: "Forbidden for this role",
      errors: { role: ["denied"] },
    });
    expect(fetchMock.mock.calls[1][1].cache).toBe("no-store");
  });

  it("prevents stale URL-keyed cache or 304 reuse during a same-URL role switch", async () => {
    // Simulates a browser HTTP cache keyed strictly by URL (without Vary: Authorization).
    // Any request NOT using cache: "no-store" would hit the URL cache and return either the
    // previous role's cached response or an unparseable 304 response.
    const urlCache = new Map();

    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const auth = init.headers?.Authorization || init.headers?.authorization || "";
      const bypassCache = init.cache === "no-store";

      if (!bypassCache && urlCache.has(url)) {
        // Stale cache / 304 collision bug path
        return {
          ok: false,
          status: 304,
          json: async () => {
            throw new SyntaxError("Unexpected end of JSON input");
          },
        };
      }

      let response;
      if (auth === "Bearer token-it") {
        response = {
          ok: false,
          status: 404,
          json: async () => ({ message: "Complaint not found." }),
        };
      } else if (auth === "Bearer token-housekeeping") {
        response = {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              id: "cmp-001",
              reference: "PNL-QA-001",
              departmentKey: "HOUSEKEEPING",
              status: "ASSIGNED",
            },
          }),
        };
      } else {
        response = {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              id: "cmp-001",
              reference: "PNL-QA-001",
              email: "guest@example.invalid",
              status: "ASSIGNED",
            },
          }),
        };
      }

      if (!bypassCache) {
        urlCache.set(url, response);
      }
      return response;
    });

    // 1. IT Dept requests complaint assigned to Housekeeping -> 404
    await expect(fetchStaffComplaintDetail("token-it", "cmp-001")).rejects.toBeInstanceOf(
      ApiError
    );

    // 2. Housekeeping Dept requests the exact same complaint URL -> must bypass cache and get fresh 200
    const hkDetail = await fetchStaffComplaintDetail("token-housekeeping", "cmp-001");
    expect(hkDetail.reference).toBe("PNL-QA-001");
    expect(hkDetail.departmentKey).toBe("HOUSEKEEPING");
    expect(hkDetail.email).toBeUndefined();

    // 3. Even if another process pre-populated the URL cache for this URL, authenticated fetch bypasses it
    urlCache.set("http://localhost:5004/api/v1/staff/complaints/cmp-001", { stale: true });
    const hkDetailAgain = await fetchStaffComplaintDetail("token-housekeeping", "cmp-001");
    expect(hkDetailAgain.reference).toBe("PNL-QA-001");
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
    for (const [, init] of globalThis.fetch.mock.calls) {
      expect(init.cache).toBe("no-store");
    }
  });
});

describe("Phase 9F-1 — F-2 Guest Complaint submit button contrast", () => {
  const sampleCategories = [
    { key: "HOUSEKEEPING", label: "Room Cleanliness & Housekeeping" },
  ];

  it("renders Submit Complaint with the high-contrast primary charcoal variant (>= 4.5:1 WCAG AA)", () => {
    render(
      <ComplaintForm
        categories={sampleCategories}
        categoriesLoading={false}
        onSuccess={vi.fn()}
      />
    );

    const submitButton = screen.getByRole("button", { name: "Submit Complaint" });
    expect(submitButton).toBeEnabled();
    expect(submitButton.className).toContain("bg-[var(--text-primary)]");
    expect(submitButton.className).toContain("text-white");
    expect(submitButton.className).not.toContain("bg-[var(--accent-amber-ink)]");

    // Verify the actual CSS token hex value meets WCAG AA (>= 4.5:1) against white text
    const cssText = readFileSync(
      resolve(process.cwd(), "../frontend/shared/src/styles/tokens.css"),
      "utf8"
    );
    const match = cssText.match(/--text-primary:\s*(#[0-9a-fA-F]{6})\s*;/);
    expect(match).not.toBeNull();
    const bgHex = match[1];
    const contrast = wcagContrastRatio("#ffffff", bgHex);
    expect(bgHex.toLowerCase()).toBe("#202321");
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    expect(contrast).toBeGreaterThan(15);
  });

  it("preserves disabled state when categories are loading or empty", () => {
    render(
      <ComplaintForm categories={[]} categoriesLoading={true} onSuccess={vi.fn()} />
    );

    const submitButton = screen.getByRole("button", { name: "Submit Complaint" });
    expect(submitButton).toBeDisabled();
    expect(submitButton.className).toContain("bg-[var(--text-primary)]");
  });
});
