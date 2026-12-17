import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../GuestApp.jsx";
import { validateComplaintForm } from "../utils/validateComplaint.js";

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

  it("loads categories from the API and displays all 8 required labelled fields including Block (without urgency)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: MOCK_CATEGORIES }),
    });

    render(<App />);

    expect(await screen.findByRole("option", { name: "Maintenance / Electrical" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Full Name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Apartment \/ Room Number/i)).toBeInTheDocument();
    const blockSelect = screen.getByLabelText(/Block/i);
    expect(blockSelect).toBeInTheDocument();
    const blockOptions = Array.from(blockSelect.querySelectorAll("option"))
      .filter((opt) => opt.value !== "")
      .map((opt) => ({ value: opt.value, label: opt.textContent }));
    expect(blockOptions).toEqual([
      { value: "ELIM", label: "Elim" },
      { value: "BETHANY", label: "Bethany" },
      { value: "EBENEZER", label: "Ebenezer" },
    ]);
    expect(screen.getByLabelText(/Phone Number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Complaint Category/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Subject/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Complaint Description/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/urgency/i)).not.toBeInTheDocument();
  });

  it("shows helpful validation errors including Block when submitted empty and does not call POST", async () => {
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
    expect(screen.getByText(/Select a block \(Elim, Bethany, or Ebenezer\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Enter a valid email address/i)).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1); // Only GET categories
  });

  it("disables submit while pending, includes block in payload, and displays confirmation with reference on success", async () => {
    let resolvePost;
    const postPromise = new Promise((resolve) => {
      resolvePost = resolve;
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch")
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
    await user.selectOptions(screen.getByLabelText(/Block/i), "ELIM");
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

    const postCall = fetchSpy.mock.calls[1];
    expect(postCall[1].method).toBe("POST");
    const submittedPayload = JSON.parse(postCall[1].body);
    expect(submittedPayload.block).toBe("ELIM");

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
    await user.selectOptions(screen.getByLabelText(/Block/i), "BETHANY");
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
      expect(screen.getByLabelText(/Block/i)).toHaveValue("BETHANY");
    });
  });

  it("rejects missing or invalid block values in client-side validation", () => {
    const base = {
      guestName: "Jane Doe",
      roomNumber: "A-12",
      block: "EBENEZER",
      phone: "+2348012345678",
      email: "jane@example.com",
      category: "MAINTENANCE_ELECTRICAL",
      subject: "AC not cooling",
      description: "The bedroom air conditioner turns on but blows warm air.",
    };

    expect(validateComplaintForm(base, ["MAINTENANCE_ELECTRICAL"])).toEqual({});

    const missingBlock = validateComplaintForm({ ...base, block: "" }, ["MAINTENANCE_ELECTRICAL"]);
    expect(missingBlock.block).toBeTruthy();

    const invalidBlock = validateComplaintForm({ ...base, block: "ZION" }, ["MAINTENANCE_ELECTRICAL"]);
    expect(invalidBlock.block).toBeTruthy();

    const lowercaseBlock = validateComplaintForm({ ...base, block: "elim" }, ["MAINTENANCE_ELECTRICAL"]);
    expect(lowercaseBlock.block).toBeTruthy();
  });
});
