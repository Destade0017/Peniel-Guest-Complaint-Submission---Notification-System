import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Drawer,
  EmptyState,
  Input,
  Modal,
  Select,
  TableSkeleton,
  Textarea,
  Toast,
} from "../components/ui/index.js";

describe("Phase 9A — Peniel Design System UI Primitives", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders Button variants, disables and marks aria-busy when loading", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    const { rerender } = render(
      <Button variant="amber" onClick={onClick}>
        Submit Complaint
      </Button>
    );
    const btn = screen.getByRole("button", { name: "Submit Complaint" });
    expect(btn).not.toBeDisabled();
    await user.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button variant="amber" loading onClick={onClick}>
        Submitting...
      </Button>
    );
    const loadingBtn = screen.getByRole("button", { name: "Submitting..." });
    expect(loadingBtn).toBeDisabled();
    expect(loadingBtn).toHaveAttribute("aria-busy", "true");
  });

  it("wires Input, Textarea, and Select labels, helper hints, and accessible error states", () => {
    render(
      <div>
        <Input label="Guest Name" required error="Full name is required." />
        <Textarea label="Description" hint="Include room details if relevant." />
        <Select label="Block" required defaultValue="ELIM">
          <option value="ELIM">Elim</option>
          <option value="BETHANY">Bethany</option>
        </Select>
      </div>
    );

    const nameInput = screen.getByLabelText(/Guest Name/i);
    expect(nameInput).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Full name is required.");

    const desc = screen.getByLabelText("Description");
    expect(desc).not.toHaveAttribute("aria-invalid");
    expect(screen.getByText("Include room details if relevant.")).toBeInTheDocument();

    const blockSelect = screen.getByLabelText(/Block/i);
    expect(blockSelect).toHaveValue("ELIM");
  });

  it("renders Card compound structure, semantic Badges, and accessible Alerts", () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Complaint Summary</CardTitle>
          <CardDescription>Verified hospitality record</CardDescription>
        </CardHeader>
        <CardContent>
          <Badge tone="success">Closed</Badge>
          <Alert tone="error" title="Action blocked">
            Unable to complete request.
          </Alert>
          <Alert tone="info">Saved automatically.</Alert>
        </CardContent>
        <CardFooter>Footer</CardFooter>
      </Card>
    );

    expect(screen.getByRole("heading", { name: "Complaint Summary" })).toBeInTheDocument();
    expect(screen.getByText("Closed")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Unable to complete request.");
    expect(screen.getByRole("status")).toHaveTextContent("Saved automatically.");
  });

  it("handles Modal, ConfirmDialog, and Drawer accessibility, Escape close, and confirm flow", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onConfirm = vi.fn();

    const { rerender } = render(
      <ConfirmDialog
        open
        onClose={onClose}
        onConfirm={onConfirm}
        title="Anonymise Guest PII"
        description="This action is permanent and irreversible."
        confirmLabel="Anonymise"
        confirmVariant="danger"
      />
    );

    expect(screen.getByRole("dialog", { name: "Anonymise Guest PII" })).toHaveAttribute(
      "aria-modal",
      "true"
    );
    await user.click(screen.getByRole("button", { name: "Anonymise" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    const onDrawerClose = vi.fn();
    rerender(
      <Drawer open onClose={onDrawerClose} title="Notification Details">
        <p>Sanitized error summary</p>
      </Drawer>
    );
    expect(screen.getByRole("dialog", { name: "Notification Details" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close drawer" }));
    expect(onDrawerClose).toHaveBeenCalledTimes(1);

    rerender(<Modal open={false} title="Hidden" />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders TableSkeleton, EmptyState, and dismissible Toast", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();

    render(
      <div>
        <TableSkeleton rows={3} columns={3} />
        <EmptyState
          title="No complaints found"
          description="Try adjusting your active filters."
          action={<Button variant="secondary">Clear filters</Button>}
        />
        <Toast message="Complaint assigned to Facility." tone="success" onDismiss={onDismiss} />
      </div>
    );

    expect(screen.getByLabelText("Loading records")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("No complaints found")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Complaint assigned to Facility.");

    await user.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
