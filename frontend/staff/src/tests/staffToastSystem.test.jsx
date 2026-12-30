import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StaffApp from "../StaffApp.jsx";
import {
  MAX_VISIBLE_TOASTS,
  TOAST_DEDUPE_WINDOW_MS,
  TOAST_DEFAULT_DURATIONS,
  ToastProvider,
  useToast,
} from "../components/toast/index.js";

function ToastTriggerHarness() {
  const toast = useToast();
  return (
    <div>
      <button type="button" onClick={() => toast.success("Changes saved.")}>
        Trigger Success
      </button>
      <button
        type="button"
        onClick={() => toast.error("Action failed.", { title: "Server Error" })}
      >
        Trigger Error
      </button>
      <button type="button" onClick={() => toast.warning("Check record state.")}>
        Trigger Warning
      </button>
      <button type="button" onClick={() => toast.info("Already recorded.")}>
        Trigger Info
      </button>
      <button
        type="button"
        onClick={() => toast.success("Custom timer.", { duration: 1200 })}
      >
        Trigger Custom
      </button>
      <button
        type="button"
        onClick={() => {
          toast.info("Notice 1");
          toast.info("Notice 2");
          toast.info("Notice 3");
          toast.info("Notice 4");
          toast.info("Notice 5");
        }}
      >
        Trigger Five
      </button>
      <button type="button" onClick={() => toast.clearAll()}>
        Clear All
      </button>
    </div>
  );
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
  };
  Object.defineProperty(window, "localStorage", {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
  return memoryStorage;
}

describe("Staff Portal Toast Notification System", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    installMemoryLocalStorage();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders success, error, warning, and info variants with accessible live-region roles", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ToastTriggerHarness />
      </ToastProvider>
    );

    const region = screen.getByRole("region", { name: "Status notifications" });
    expect(region).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Trigger Success" }));
    const successToast = screen.getByText("Changes saved.").closest("[data-toast-variant]");
    expect(successToast).toHaveAttribute("data-toast-variant", "success");
    expect(successToast).toHaveAttribute("role", "status");
    expect(successToast).toHaveAttribute("aria-live", "polite");
    expect(successToast).toHaveAttribute("aria-atomic", "true");

    await user.click(screen.getByRole("button", { name: "Trigger Error" }));
    const errorToast = screen.getByText("Action failed.").closest("[data-toast-variant]");
    expect(errorToast).toHaveAttribute("data-toast-variant", "error");
    expect(errorToast).toHaveAttribute("role", "alert");
    expect(errorToast).toHaveAttribute("aria-live", "assertive");
    expect(within(errorToast).getByText("Server Error")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Trigger Warning" }));
    const warningToast = screen.getByText("Check record state.").closest("[data-toast-variant]");
    expect(warningToast).toHaveAttribute("data-toast-variant", "warning");
    expect(warningToast).toHaveAttribute("role", "alert");
    expect(warningToast).toHaveAttribute("aria-live", "assertive");

    await user.click(screen.getByRole("button", { name: "Trigger Info" }));
    const infoToast = screen.getByText("Already recorded.").closest("[data-toast-variant]");
    expect(infoToast).toHaveAttribute("data-toast-variant", "info");
    expect(infoToast).toHaveAttribute("role", "status");
    expect(infoToast).toHaveAttribute("aria-live", "polite");
  });

  it("auto-dismisses routine notifications after default and custom durations", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <ToastTriggerHarness />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Trigger Success" }));
    fireEvent.click(screen.getByRole("button", { name: "Trigger Error" }));
    fireEvent.click(screen.getByRole("button", { name: "Trigger Custom" }));

    expect(screen.getByText("Custom timer.")).toBeInTheDocument();
    expect(screen.getByText("Changes saved.")).toBeInTheDocument();
    expect(screen.getByText("Action failed.")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(screen.queryByText("Custom timer.")).not.toBeInTheDocument();
    expect(screen.getByText("Changes saved.")).toBeInTheDocument();
    expect(screen.getByText("Action failed.")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(TOAST_DEFAULT_DURATIONS.success - 1200);
    });
    expect(screen.queryByText("Changes saved.")).not.toBeInTheDocument();
    expect(screen.getByText("Action failed.")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(TOAST_DEFAULT_DURATIONS.error - TOAST_DEFAULT_DURATIONS.success);
    });
    expect(screen.queryByText("Action failed.")).not.toBeInTheDocument();
  });

  it("pauses auto-dismiss on hover and focus, and resumes on leave and blur", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <ToastTriggerHarness />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Trigger Success" }));
    const toastEl = screen.getByText("Changes saved.").closest("[data-toast-variant]");

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    fireEvent.mouseEnter(toastEl);

    // Advance well past default duration while hovered
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(screen.getByText("Changes saved.")).toBeInTheDocument();

    // Focus keeps it paused even after mouse leaves
    const dismissBtn = within(toastEl).getByRole("button", { name: "Dismiss notification" });
    fireEvent.focus(dismissBtn);
    fireEvent.mouseLeave(toastEl);

    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(screen.getByText("Changes saved.")).toBeInTheDocument();

    // Blur resumes remaining timer (~2500ms)
    fireEvent.blur(dismissBtn, { relatedTarget: null });
    act(() => {
      vi.advanceTimersByTime(2400);
    });
    expect(screen.getByText("Changes saved.")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.queryByText("Changes saved.")).not.toBeInTheDocument();
  });

  it("supports manual dismissal via dismiss button and Escape key", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ToastTriggerHarness />
      </ToastProvider>
    );

    await user.click(screen.getByRole("button", { name: "Trigger Success" }));
    const toast1 = screen.getByText("Changes saved.").closest("[data-toast-variant]");
    await user.click(within(toast1).getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByText("Changes saved.")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Trigger Info" }));
    const toast2 = screen.getByText("Already recorded.").closest("[data-toast-variant]");
    const dismissBtn = within(toast2).getByRole("button", { name: "Dismiss notification" });
    dismissBtn.focus();
    await user.keyboard("{Escape}");
    expect(screen.queryByText("Already recorded.")).not.toBeInTheDocument();
  });

  it("caps visible stacked notifications at MAX_VISIBLE_TOASTS by evicting the oldest", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <ToastTriggerHarness />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Trigger Five" }));
    const region = screen.getByRole("region", { name: "Status notifications" });
    const items = region.querySelectorAll("[data-toast-variant]");
    expect(items).toHaveLength(MAX_VISIBLE_TOASTS);
    expect(screen.queryByText("Notice 1")).not.toBeInTheDocument();
    expect(screen.getByText("Notice 2")).toBeInTheDocument();
    expect(screen.getByText("Notice 5")).toBeInTheDocument();
  });

  it("deduplicates identical notifications fired within the dedupe window", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <ToastTriggerHarness />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Trigger Success" }));
    fireEvent.click(screen.getByRole("button", { name: "Trigger Success" }));
    expect(screen.getAllByText("Changes saved.")).toHaveLength(1);

    // After dedupe window expires, a new identical toast can appear if previous was dismissed or refreshed
    act(() => {
      vi.advanceTimersByTime(TOAST_DEDUPE_WINDOW_MS + 100);
    });
    expect(screen.getAllByText("Changes saved.")).toHaveLength(1);
  });

  it("returns safe no-op methods when useToast is called outside ToastProvider", async () => {
    const user = userEvent.setup();
    render(<ToastTriggerHarness />);

    await user.click(screen.getByRole("button", { name: "Trigger Success" }));
    await user.click(screen.getByRole("button", { name: "Trigger Error" }));
    await user.click(screen.getByRole("button", { name: "Clear All" }));
    expect(screen.queryByRole("region", { name: "Status notifications" })).not.toBeInTheDocument();
  });

  it("emits no toasts on passive load/navigation, avoids success on failure, and clears active toasts on logout", async () => {
    const user = userEvent.setup();
    const mgmtUser = {
      id: "acc-mgmt-1",
      email: "mgmt@peniel.example",
      displayName: "Management Desk",
      role: "MANAGEMENT",
      mustChangePassword: false,
    };

    window.localStorage.setItem("peniel_staff_token", "valid-jwt");
    window.history.replaceState({}, "", "/complaints/cmp-1");

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/api/v1/auth/me")) {
        return Promise.resolve(mockJsonResponse({ data: mgmtUser }));
      }
      if (url.endsWith("/api/v1/staff/complaints/cmp-1/assign") && init?.method === "POST") {
        return Promise.resolve(mockJsonResponse({ message: "Database temporarily unavailable." }, 500));
      }
      if (url.includes("/api/v1/staff/complaints/cmp-1")) {
        return Promise.resolve(
          mockJsonResponse({
            data: {
              id: "cmp-1",
              reference: "PNL-20261230-TST001",
              subject: "AC unit rattling",
              description: "Noise inside bedroom.",
              status: "SUBMITTED",
              departmentKey: null,
              suggestedDepartmentKey: "FACILITY",
              guestName: "Ada Obi",
              email: "ada@example.com",
              phone: "08012345678",
              roomNumber: "101",
              block: "ELIM",
              createdAt: "2026-12-30T09:00:00.000Z",
              updatedAt: "2026-12-30T09:00:00.000Z",
              assignments: [],
              resolutions: [],
              updates: [],
              communications: [],
              statusHistory: [],
            },
          })
        );
      }
      return Promise.resolve(mockJsonResponse({ data: [] }));
    });

    render(<StaffApp />);

    expect(await screen.findByText("PNL-20261230-TST001")).toBeInTheDocument();
    const region = screen.getByRole("region", { name: "Status notifications" });
    expect(region.querySelectorAll("[data-toast-variant]")).toHaveLength(0);

    // Failed action triggers error toast and NEVER shows success toast
    await user.click(screen.getByRole("button", { name: "Approve Complaint" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Approve & Assign" }));

    expect(await within(region).findByText("Database temporarily unavailable.")).toBeInTheDocument();
    expect(within(region).queryByText("Complaint assigned to department.")).not.toBeInTheDocument();

    // Signing out clears all active toasts so nothing lingers on /login
    const menuBtn = screen.getAllByRole("button", { name: /Management Desk|Account menu/i })[0];
    await user.click(menuBtn);
    await user.click(await screen.findByRole("menuitem", { name: /Sign Out/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Sign in to Staff Portal/i })).toBeInTheDocument();
    });
    expect(region.querySelectorAll("[data-toast-variant]")).toHaveLength(0);
  });
});
