import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App.jsx";

const MOCK_CATEGORIES = [
  { key: "MAINTENANCE_ELECTRICAL", label: "Maintenance / Electrical" },
  { key: "HOUSEKEEPING_CLEANING", label: "Housekeeping / Cleaning" },
  { key: "PLUMBING_WATER", label: "Plumbing / Water Supply" },
  { key: "RESERVATIONS_BOOKING", label: "Reservations / Booking" },
  { key: "PAYMENT_BILLING", label: "Payment / Billing" },
  { key: "STAFF_CONDUCT", label: "Staff Conduct / Customer Service" },
  { key: "SECURITY_SAFETY", label: "Security / Safety" },
  { key: "FACILITIES_AMENITIES", label: "Facilities / Amenities" },
  { key: "GENERAL_OTHER", label: "General Complaint / Other" },
];

describe("Peniel Guest Complaint Frontend", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads categories from the API and displays all 7 required labelled fields (without urgency)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: MOCK_CATEGORIES }),
    });

    render(<App />);

    expect(await screen.findByRole("option", { name: "Maintenance / Electrical" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Full Name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Apartment \/ Room Number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Phone Number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Complaint Category/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Subject/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Complaint Description/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/urgency/i)).not.toBeInTheDocument();
  });

  it("shows helpful validation errors when submitted empty and does not call POST", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: MOCK_CATEGORIES }),
    });

    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole("option", { name: "Maintenance / Electrical" });
    const submitBtns = screen.getAllByRole("button", { name: /Submit Complaint/i });
    await user.click(submitBtns[submitBtns.length - 1]);

    expect(await screen.findByText(/Full name must be at least 2 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/Enter a valid email address/i)).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1); // Only GET categories
  });

  it("disables submit while pending and displays website-only confirmation with reference on success", async () => {
    let resolvePost;
    const postPromise = new Promise((resolve) => {
      resolvePost = resolve;
    });

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: MOCK_CATEGORIES }),
      })
      .mockReturnValueOnce(postPromise);

    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole("option", { name: "Maintenance / Electrical" });

    await user.type(screen.getByLabelText(/Full Name/i), "Jane Doe");
    await user.type(screen.getByLabelText(/Apartment \/ Room Number/i), "A-12");
    await user.type(screen.getByLabelText(/Phone Number/i), "+2348012345678");
    await user.type(screen.getByLabelText(/Email Address/i), "jane@example.com");
    await user.selectOptions(screen.getByLabelText(/Complaint Category/i), "MAINTENANCE_ELECTRICAL");
    await user.type(screen.getByLabelText(/Subject/i), "AC not cooling");
    await user.type(
      screen.getByLabelText(/Complaint Description/i),
      "The bedroom air conditioner turns on but blows warm air."
    );

    const submitBtns = screen.getAllByRole("button", { name: /Submit Complaint/i });
    await user.click(submitBtns[submitBtns.length - 1]);

    expect(screen.getByRole("button", { name: /Submitting complaint/i })).toBeDisabled();

    resolvePost({
      ok: true,
      status: 201,
      json: async () => ({
        message: "Your complaint has been received.",
        data: { reference: "PEN-20261210-ABC123" },
      }),
    });

    expect(await screen.findByTestId("complaint-reference")).toHaveTextContent(
      "PEN-20261210-ABC123"
    );
    expect(screen.getByText(/Complaint Received/i)).toBeInTheDocument();
    expect(screen.queryByText(/sent you an email/i)).not.toBeInTheDocument();
  });

  it("shows error state without false confirmation and preserves user inputs on server failure", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: MOCK_CATEGORIES }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ message: "Something went wrong. Please try again." }),
      });

    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole("option", { name: "Maintenance / Electrical" });

    await user.type(screen.getByLabelText(/Full Name/i), "Jane Doe");
    await user.type(screen.getByLabelText(/Apartment \/ Room Number/i), "A-12");
    await user.type(screen.getByLabelText(/Phone Number/i), "+2348012345678");
    await user.type(screen.getByLabelText(/Email Address/i), "jane@example.com");
    await user.selectOptions(screen.getByLabelText(/Complaint Category/i), "MAINTENANCE_ELECTRICAL");
    await user.type(screen.getByLabelText(/Subject/i), "AC not cooling");
    await user.type(
      screen.getByLabelText(/Complaint Description/i),
      "The bedroom air conditioner turns on but blows warm air."
    );

    const submitBtns = screen.getAllByRole("button", { name: /Submit Complaint/i });
    await user.click(submitBtns[submitBtns.length - 1]);

    expect(await screen.findByText(/Something went wrong. Please try again./i)).toBeInTheDocument();
    expect(screen.queryByTestId("complaint-reference")).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByLabelText(/Full Name/i)).toHaveValue("Jane Doe");
    });
  });
});
