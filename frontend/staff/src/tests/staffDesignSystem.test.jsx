import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Alert, Badge, Button, Input } from "@shared/components/ui/index.js";

describe("Phase 1 — Staff Portal Design System Foundation", () => {
  it("declares the approved Staff-scoped colour palette and opaque glass-surface override in staff/src/index.css", () => {
    const staffCss = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8").toLowerCase();

    expect(staffCss).toContain("--brand-pine: #162b49;");
    expect(staffCss).toContain("--brand-brass: #9a6e1c;");
    expect(staffCss).toContain("--brand-brass-ink: #7a5612;");
    expect(staffCss).toContain("--bg-staff-canvas: #f8f8f7;");
    expect(staffCss).toContain("--bg-elevated: #ffffff;");
    expect(staffCss).toContain("--border-hairline: #e5e7eb;");
    expect(staffCss).toContain("--staff-internal-bg: #fffbeb;");
    expect(staffCss).toContain("--staff-internal-border: #fde68a;");
    expect(staffCss).toContain("--staff-internal-text: #92400e;");
    expect(staffCss).toContain("--staff-internal-action: #92400e;");
    expect(staffCss).toContain("--staff-external-bg: #eff6ff;");
    expect(staffCss).toContain("--staff-external-border: #bfdbfe;");
    expect(staffCss).toContain("--staff-external-text: #1e40af;");
    expect(staffCss).toContain("backdrop-filter: none;");
    expect(staffCss).toContain(".staff-card-gold-top");
    expect(staffCss).toContain(".staff-internal-surface");
    expect(staffCss).toContain(".staff-external-surface");
  });

  it("keeps shared tokens.css, Guest Portal, and Guest Care completely isolated from Staff overrides", () => {
    const sharedTokens = readFileSync(
      resolve(process.cwd(), "../shared/src/styles/tokens.css"),
      "utf8"
    ).toLowerCase();
    const guestCss = readFileSync(
      resolve(process.cwd(), "../guest/src/index.css"),
      "utf8"
    ).toLowerCase();
    const guestCareCss = readFileSync(
      resolve(process.cwd(), "../guest-care/src/index.css"),
      "utf8"
    ).toLowerCase();

    expect(sharedTokens).toContain("--brand-pine: #1f3a32;");
    expect(sharedTokens).toContain("--bg-guest-canvas: #f9f8f4;");
    expect(sharedTokens).not.toContain("#162b49");
    expect(sharedTokens).not.toContain("--staff-internal-bg");

    expect(guestCss).not.toContain("#162b49");
    expect(guestCss).not.toContain("--staff-internal-bg");
    expect(guestCareCss).not.toContain("#162b49");
    expect(guestCareCss).not.toContain("--staff-internal-bg");
  });

  it("supports backward-compatible internal and external variants on Button, Badge, and Alert", () => {
    render(
      <div>
        <Button variant="internal">Post Internal Note</Button>
        <Badge tone="internal">Staff Only</Badge>
        <Badge tone="external">Guest Email</Badge>
        <Alert tone="internal" title="Staff only">
          Never shown to guests.
        </Alert>
        <Alert tone="external" title="Guest visible">
          Sent directly to guest email.
        </Alert>
      </div>
    );

    const internalBtn = screen.getByRole("button", { name: "Post Internal Note" });
    expect(internalBtn.className).toContain("var(--staff-internal-action");

    const staffBadge = screen.getByText("Staff Only");
    expect(staffBadge.className).toContain("var(--staff-internal-bg");

    const guestBadge = screen.getByText("Guest Email");
    expect(guestBadge.className).toContain("var(--staff-external-bg");

    const statuses = screen.getAllByRole("status");
    expect(statuses).toHaveLength(2);
    expect(statuses[0].className).toContain("var(--staff-internal-bg");
    expect(statuses[1].className).toContain("var(--staff-external-bg");
  });

  it("supports optional startAdornment and endAdornment on Input without altering default DOM when omitted", () => {
    render(
      <div>
        <Input label="Plain Field" />
        <Input
          label="Password"
          type="password"
          endAdornment={<button type="button">Show</button>}
        />
        <Input
          label="Search"
          startAdornment={<span data-testid="search-icon">Q</span>}
        />
      </div>
    );

    const plain = screen.getByLabelText("Plain Field");
    expect(plain.parentElement.tagName).toBe("DIV");
    expect(plain.parentElement.className).toContain("space-y-1.5");
    expect(plain.className).not.toContain("pl-9");
    expect(plain.className).not.toContain("pr-14");

    const password = screen.getByLabelText("Password");
    expect(password.className).toContain("pr-14");
    expect(screen.getByRole("button", { name: "Show" })).toBeInTheDocument();

    const search = screen.getByLabelText("Search");
    expect(search.className).toContain("pl-9");
    expect(screen.getByTestId("search-icon")).toBeInTheDocument();
  });
});
