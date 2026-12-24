import { useState } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
} from "@shared/components/ui/index.js";

describe("Phase 9A & 9A-FIX — Peniel Design System UI Primitives", () => {
  afterEach(() => {
    cleanup();
    document.body.style.overflow = "";
  });

  it("renders Button variants, respects reduced-motion on spinner, prevents accidental form submit, and blocks clicks while loading", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((e) => e.preventDefault());
    const onClick = vi.fn();

    const { rerender } = render(
      <form onSubmit={onSubmit}>
        <Button variant="amber" onClick={onClick}>
          Secondary Action
        </Button>
      </form>
    );

    const btn = screen.getByRole("button", { name: "Secondary Action" });
    expect(btn).toHaveAttribute("type", "button");
    await user.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();

    rerender(
      <form onSubmit={onSubmit}>
        <Button variant="amber" loading onClick={onClick}>
          Submitting...
        </Button>
      </form>
    );
    const loadingBtn = screen.getByRole("button", { name: "Submitting..." });
    expect(loadingBtn).toBeDisabled();
    expect(loadingBtn).toHaveAttribute("aria-busy", "true");
    const spinner = loadingBtn.querySelector("span[aria-hidden='true']");
    expect(spinner.className).toContain("motion-reduce:animate-none");
  });

  it("wires Input, Textarea, and Select with simultaneous hint + error in aria-describedby and distinct readOnly vs disabled states", async () => {
    const user = userEvent.setup();

    render(
      <div>
        <Input
          label="Guest Name"
          required
          hint="Enter your full legal name."
          error="Full name is required."
        />
        <Input label="Reference" readOnly defaultValue="PEN-20261216-ABC123" />
        <Input label="Locked Email" disabled defaultValue="locked@example.com" />
        <Textarea label="Description" hint="Include room details if relevant." />
        <Select label="Block" required defaultValue="ELIM">
          <option value="ELIM">Elim</option>
          <option value="BETHANY">Bethany</option>
        </Select>
      </div>
    );

    // Simultaneous error + hint both rendered and referenced in aria-describedby
    const nameInput = screen.getByLabelText(/Guest Name/i);
    expect(nameInput).toHaveAttribute("aria-invalid", "true");
    const errorEl = screen.getByRole("alert");
    const hintEl = screen.getByText("Enter your full legal name.");
    expect(errorEl).toHaveTextContent("Full name is required.");
    expect(hintEl).toBeInTheDocument();
    expect(nameInput.getAttribute("aria-describedby")).toBe(`${errorEl.id} ${hintEl.id}`);

    // Read-only is focusable, visually distinct, and blocks typing without being disabled
    const readOnlyInput = screen.getByLabelText("Reference");
    expect(readOnlyInput).toHaveAttribute("readonly");
    expect(readOnlyInput).not.toBeDisabled();
    expect(readOnlyInput.className).toContain("read-only:");
    await user.type(readOnlyInput, "XYZ");
    expect(readOnlyInput).toHaveValue("PEN-20261216-ABC123");

    // Disabled input is disabled separately from readOnly
    const disabledInput = screen.getByLabelText("Locked Email");
    expect(disabledInput).toBeDisabled();
    expect(disabledInput.className).toContain("disabled:cursor-not-allowed");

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

  it("traps Tab and Shift+Tab focus inside Modal and Drawer, restores focus to the trigger, and renders via document.body portal", async () => {
    const user = userEvent.setup();

    function ModalHarness() {
      const [open, setOpen] = useState(false);
      return (
        <div data-testid="app-container">
          <button type="button">Background Before</button>
          <Button onClick={() => setOpen(true)}>Open Modal</Button>
          <Modal
            open={open}
            onClose={() => setOpen(false)}
            title="Test Focus Trap"
            footer={
              <>
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary">Save</Button>
              </>
            }
          >
            <Input label="Note" />
          </Modal>
        </div>
      );
    }

    render(<ModalHarness />);
    const trigger = screen.getByRole("button", { name: "Open Modal" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Test Focus Trap" });
    // Portaled to document.body outside app-container
    expect(screen.getByTestId("app-container").contains(dialog)).toBe(false);
    expect(document.body.contains(dialog)).toBe(true);
    expect(document.activeElement).toBe(dialog);

    // Tab forward through Close -> Note -> Cancel -> Save -> wraps back to Close
    const closeBtn = screen.getByRole("button", { name: "Close dialog" });
    const noteInput = screen.getByLabelText("Note");
    const cancelBtn = screen.getByRole("button", { name: "Cancel" });
    const saveBtn = screen.getByRole("button", { name: "Save" });

    saveBtn.focus();
    await user.tab();
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab from first focusable wraps back to Save (never escapes to Background Before)
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(saveBtn);

    // Focus stays inside on normal tab from Note
    noteInput.focus();
    await user.tab();
    expect(document.activeElement).toBe(cancelBtn);

    // Escape closes and restores focus to exact triggering button
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });

  it("traps Tab and Shift+Tab focus inside Drawer and restores focus on close", async () => {
    const user = userEvent.setup();

    function DrawerHarness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <Button onClick={() => setOpen(true)}>Open Drawer</Button>
          <Drawer
            open={open}
            onClose={() => setOpen(false)}
            title="Details Drawer"
            footer={<Button variant="primary">Done</Button>}
          >
            <p>Details body</p>
          </Drawer>
        </div>
      );
    }

    render(<DrawerHarness />);
    const trigger = screen.getByRole("button", { name: "Open Drawer" });
    await user.click(trigger);

    const closeBtn = screen.getByRole("button", { name: "Close drawer" });
    const doneBtn = screen.getByRole("button", { name: "Done" });

    doneBtn.focus();
    await user.tab();
    expect(document.activeElement).toBe(closeBtn);

    await user.tab({ shift: true });
    expect(document.activeElement).toBe(doneBtn);

    await user.click(closeBtn);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });

  it("does not steal focus when typing into an input inside a Modal with an inline onClose callback", async () => {
    const user = userEvent.setup();

    function InlineCallbackModal() {
      const [open, setOpen] = useState(true);
      const [text, setText] = useState("");
      return (
        <Modal open={open} onClose={() => setOpen(false)} title="Compose Message">
          <Input
            label="Subject"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Modal>
      );
    }

    render(<InlineCallbackModal />);
    const subjectInput = screen.getByLabelText("Subject");
    await user.click(subjectInput);
    await user.type(subjectInput, "Hello Guest");

    expect(subjectInput).toHaveValue("Hello Guest");
    expect(document.activeElement).toBe(subjectInput);
  });

  it("supports backdrop dismissal, ignores clicks inside the panel, and blocks ConfirmDialog dismissal while loading", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    const { rerender } = render(
      <Modal open onClose={onClose} title="Backdrop Check">
        <p>Inside content</p>
      </Modal>
    );

    const dialog = screen.getByRole("dialog", { name: "Backdrop Check" });
    // Clicking inside dialog panel does NOT close
    fireEvent.mouseDown(screen.getByText("Inside content"));
    expect(onClose).not.toHaveBeenCalled();

    // Clicking backdrop scrim DOES close
    fireEvent.mouseDown(dialog.parentElement);
    expect(onClose).toHaveBeenCalledTimes(1);

    // ConfirmDialog while loading ignores backdrop click AND Escape
    const onLoadingClose = vi.fn();
    const onConfirm = vi.fn();
    rerender(
      <ConfirmDialog
        open
        loading
        onClose={onLoadingClose}
        onConfirm={onConfirm}
        title="Anonymise PII"
        confirmLabel="Anonymising..."
      />
    );

    const loadingDialog = screen.getByRole("dialog", { name: "Anonymise PII" });
    fireEvent.mouseDown(loadingDialog.parentElement);
    await user.keyboard("{Escape}");
    expect(onLoadingClose).not.toHaveBeenCalled();
  });

  it("locks body scroll across multiple overlays, restores previous overflow cleanly, and closes only the topmost nested overlay on Escape", async () => {
    const user = userEvent.setup();
    document.body.style.overflow = "auto";

    function NestedOverlays() {
      const [drawerOpen, setDrawerOpen] = useState(true);
      const [confirmOpen, setConfirmOpen] = useState(true);
      return (
        <div>
          <Drawer
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            title="Parent Drawer"
          >
            <p>Parent content</p>
          </Drawer>
          <ConfirmDialog
            open={confirmOpen}
            onClose={() => setConfirmOpen(false)}
            onConfirm={() => setConfirmOpen(false)}
            title="Nested Confirm"
          />
        </div>
      );
    }

    render(<NestedOverlays />);
    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByRole("dialog", { name: "Parent Drawer" })).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Nested Confirm" })).toBeInTheDocument();

    // First Escape closes ONLY Nested Confirm; Parent Drawer stays open and body stays locked
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Nested Confirm" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Parent Drawer" })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");

    // Second Escape closes Parent Drawer and restores exact previous body overflow ("auto")
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Parent Drawer" })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("auto");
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

  it("renders opaque surfaces, solid unblurred scrims, opaque footers, and responsive tall-modal scrolling for Modal, ConfirmDialog, and Drawer", () => {
    const { rerender } = render(
      <Modal
        open
        onClose={vi.fn()}
        title="Opaque Modal"
        description="Scrollable body check"
        footer={<Button variant="primary">Save</Button>}
      >
        <p>Modal body content</p>
      </Modal>
    );

    const modalDialog = screen.getByRole("dialog", { name: "Opaque Modal" });
    const modalBackdrop = modalDialog.parentElement;
    const modalBody = screen.getByText("Modal body content").parentElement;
    const modalFooter = screen.getByRole("button", { name: "Save" }).parentElement;
    const modalHeader = screen.getByRole("heading", { name: "Opaque Modal" }).parentElement.parentElement;

    expect(modalBackdrop).toHaveClass("bg-[rgba(27,33,30,0.42)]", "z-50");
    expect(modalBackdrop).not.toHaveClass("glass-scrim");
    expect(modalDialog).toHaveClass(
      "bg-[var(--bg-elevated)]",
      "border",
      "border-[var(--border-hairline)]",
      "shadow-[var(--shadow-lg)]",
      "rounded-[20px]",
      "flex",
      "flex-col",
      "max-h-[calc(100vh-2rem)]",
      "supports-[height:100dvh]:max-h-[calc(100dvh-2rem)]"
    );
    expect(modalDialog).not.toHaveClass("glass-surface");
    expect(modalHeader).toHaveClass("shrink-0");
    expect(modalBody).toHaveClass("min-h-0", "flex-1", "overflow-y-auto", "overscroll-contain");
    expect(modalFooter).toHaveClass("shrink-0", "bg-[var(--bg-subtle)]");
    expect(modalFooter.className).not.toContain("bg-[var(--bg-subtle)]/75");

    rerender(
      <ConfirmDialog
        open
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        title="Opaque Confirm"
      />
    );
    const confirmDialog = screen.getByRole("dialog", { name: "Opaque Confirm" });
    expect(confirmDialog).toHaveClass("bg-[var(--bg-elevated)]", "border", "shadow-[var(--shadow-lg)]");
    expect(confirmDialog).not.toHaveClass("glass-surface");
    expect(confirmDialog.parentElement).toHaveClass("bg-[rgba(27,33,30,0.42)]");
    expect(confirmDialog.parentElement).not.toHaveClass("glass-scrim");

    rerender(
      <Drawer
        open
        onClose={vi.fn()}
        title="Opaque Drawer"
        footer={<Button variant="secondary">Close</Button>}
      >
        <p>Drawer body content</p>
      </Drawer>
    );
    const drawerDialog = screen.getByRole("dialog", { name: "Opaque Drawer" });
    const drawerBackdrop = drawerDialog.parentElement;
    const drawerBody = screen.getByText("Drawer body content").parentElement;
    const drawerFooter = screen.getByRole("button", { name: "Close" }).parentElement;

    expect(drawerBackdrop).toHaveClass("bg-[rgba(27,33,30,0.42)]", "z-50");
    expect(drawerBackdrop).not.toHaveClass("glass-scrim");
    expect(drawerDialog).toHaveClass(
      "bg-[var(--bg-elevated)]",
      "border-l",
      "border-[var(--border-hairline)]",
      "shadow-[var(--shadow-lg)]",
      "rounded-l-[20px]",
      "flex",
      "flex-col"
    );
    expect(drawerDialog).not.toHaveClass("glass-surface");
    expect(drawerBody).toHaveClass("min-h-0", "flex-1", "overflow-y-auto", "overscroll-contain");
    expect(drawerFooter).toHaveClass("shrink-0", "bg-[var(--bg-subtle)]");
    expect(drawerFooter.className).not.toContain("bg-[var(--bg-subtle)]/75");
  });
});
