import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GuestCareApp from "../GuestCareApp.jsx";
import { resolvePortalLinks } from "../config/portalLinks.js";

const PROD_LINKS = resolvePortalLinks({ PROD: true });

describe("Guest Care Landing Page — Concept A (Editorial Minimalism)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the four purposeful sections with approved copy and zero prohibited claims", () => {
    render(<GuestCareApp links={PROD_LINKS} />);

    // 1. Minimal header
    const banner = screen.getByRole("banner");
    expect(within(banner).getByRole("link", { name: /Submit a Complaint/i })).toBeInTheDocument();

    // 2. Full-width editorial photographic hero
    const heroSection = document.getElementById("hero");
    expect(heroSection).not.toBeNull();
    expect(within(heroSection).getByText("Peniel Guest Care")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "How may we assist you today?" })
    ).toBeInTheDocument();
    const heroPicture = heroSection.querySelector("picture");
    expect(heroPicture).not.toBeNull();
    const heroWebp = heroPicture.querySelector('source[type="image/webp"]');
    expect(heroWebp).not.toBeNull();
    expect(heroWebp.getAttribute("srcset") || "").not.toMatch(/^https?:\/\//i);
    expect(heroWebp.getAttribute("srcset") || "").toMatch(/\.webp(\?.*)?$|data:image\/webp/i);
    const heroImg = heroPicture.querySelector("img");
    expect(heroImg).not.toBeNull();
    expect(heroImg).toHaveAttribute("loading", "eager");
    expect(heroImg.getAttribute("src") || "").not.toMatch(/^https?:\/\//i);
    expect(heroImg.getAttribute("src") || "").toMatch(/\.jpe?g(\?.*)?$|data:image\/jpeg/i);
    expect(heroImg.getAttribute("alt")).toBeTruthy();
    expect(heroImg.getAttribute("alt")).not.toMatch(/peniel/i);

    // 3. Three primary guest actions
    const actionsSection = document.getElementById("care-actions");
    expect(actionsSection).not.toBeNull();
    expect(
      within(actionsSection).getByRole("heading", {
        level: 2,
        name: "Direct Pathways for Your Stay",
      })
    ).toBeInTheDocument();
    expect(
      within(actionsSection).getByRole("heading", { level: 3, name: "Submit a Complaint" })
    ).toBeInTheDocument();
    expect(
      within(actionsSection).getByRole("heading", { level: 3, name: "Track a Complaint" })
    ).toBeInTheDocument();
    expect(
      within(actionsSection).getByRole("heading", { level: 3, name: "Share Feedback" })
    ).toBeInTheDocument();

    // 4. Unified Warm Stone assistance strip + Editorial Dark Pine footer
    const main = screen.getByRole("main");
    const assistanceSection = document.getElementById("assistance");
    expect(assistanceSection).not.toBeNull();
    expect(main).toContainElement(assistanceSection);
    expect(
      within(assistanceSection).getByRole("heading", {
        level: 2,
        name: /In-Stay & Online Support/i,
      })
    ).toBeInTheDocument();
    expect(within(assistanceSection).getByText(/Peniel Front Desk directly/i)).toBeInTheDocument();
    expect(within(assistanceSection).getByText(/Peniel Guest Care Portal/i)).toBeInTheDocument();

    const footer = screen.getByRole("contentinfo");
    expect(footer.className).toContain("bg-[var(--brand-pine-active)]");
    expect(within(footer).getByText("We make a home for you.")).toBeInTheDocument();
    expect(
      within(footer).getByText(new RegExp(`©\\s*${new Date().getFullYear()}\\s*Peniel Apartments`))
    ).toBeInTheDocument();

    // Removed standalone sections absent
    expect(document.getElementById("hospitality")).toBeNull();
    expect(document.getElementById("commitments")).toBeNull();

    // Prohibited / obsolete phrases absent
    const fullText = document.body.textContent || "";
    expect(fullText).not.toMatch(/permanent record/i);
    expect(fullText).not.toMatch(/approves every/i);
    expect(fullText).not.toMatch(/within \d+ (minute|hour)/i);
    expect(fullText).not.toMatch(/tel:|mailto:/i);
    expect(fullText).not.toMatch(/\b(elim|bethany|ebenezer)\b/i);
    expect(fullText).not.toMatch(/our residence blocks/i);
    expect(fullText).not.toMatch(/Not a photograph of Peniel (Serviced )?Apartments/i);
  });

  it("enforces exactly one H1, semantic landmarks, and skip-to-content link", () => {
    render(<GuestCareApp links={PROD_LINKS} />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("contentinfo")).toHaveLength(1);

    const skipLink = screen.getByRole("link", { name: "Skip to main content" });
    expect(skipLink).toHaveAttribute("href", "#main-content");
    expect(document.getElementById("main-content")).toBe(screen.getByRole("main"));
  });

  it("routes all complaint, tracking, and feedback links to verified destinations in the same tab via native anchors", () => {
    render(<GuestCareApp links={PROD_LINKS} />);

    const submitLinks = screen.getAllByRole("link", { name: /Submit a Complaint/i });
    const trackLinks = screen.getAllByRole("link", { name: /Track a Complaint/i });
    const feedbackLinks = screen.getAllByRole("link", { name: /Share Feedback/i });

    expect(submitLinks).toHaveLength(3);
    expect(trackLinks).toHaveLength(2);
    expect(feedbackLinks).toHaveLength(2);

    for (const el of submitLinks) {
      expect(el.tagName).toBe("A");
      expect(el).toHaveAttribute("href", "https://peniel-guest-care.vercel.app/");
      expect(el).not.toHaveAttribute("target");
    }
    for (const el of trackLinks) {
      expect(el.tagName).toBe("A");
      expect(el).toHaveAttribute("href", "https://peniel-guest-care.vercel.app/track");
      expect(el).not.toHaveAttribute("target");
    }
    for (const el of feedbackLinks) {
      expect(el.tagName).toBe("A");
      expect(el).toHaveAttribute("href", "https://peniel-guest-care.vercel.app/feedback");
      expect(el).not.toHaveAttribute("target");
    }
  });

  it("places discreet Staff Login exclusively in the footer and nowhere in header or main", () => {
    render(<GuestCareApp links={PROD_LINKS} />);

    const banner = screen.getByRole("banner");
    const main = screen.getByRole("main");
    const footer = screen.getByRole("contentinfo");

    expect(within(banner).queryByText(/staff/i)).not.toBeInTheDocument();
    expect(within(main).queryByText(/staff login/i)).not.toBeInTheDocument();

    const staffLink = within(footer).getByRole("link", { name: "Staff Login" });
    expect(staffLink).toHaveAttribute("href", "https://peniel-staff-portal.vercel.app");
    expect(staffLink).toHaveAttribute("rel", "nofollow");
    expect(staffLink).not.toHaveAttribute("target");
  });

  it("makes zero fetch calls, renders zero forms, and emits zero inline style attributes", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { container } = render(<GuestCareApp links={PROD_LINKS} />);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(container.querySelector("form")).toBeNull();
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });

  it("supports accessible minimal mobile navigation disclosure with Escape and backdrop dismissal", async () => {
    const user = userEvent.setup();
    render(<GuestCareApp links={PROD_LINKS} />);

    const toggle = screen.getByRole("button", { name: "Open navigation menu" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-controls", "mobile-guest-care-nav");
    expect(document.getElementById("mobile-guest-care-nav")).toBeNull();

    // Open menu
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAccessibleName("Close navigation menu");
    const panel = document.getElementById("mobile-guest-care-nav");
    expect(panel).not.toBeNull();
    expect(within(panel).queryByText(/staff/i)).not.toBeInTheDocument();
    const mobileLinks = within(panel).getAllByRole("link");
    expect(mobileLinks).toHaveLength(2);
    expect(mobileLinks[0]).toHaveAccessibleName("Services");
    expect(mobileLinks[0]).toHaveAttribute("href", "#care-actions");
    expect(mobileLinks[1]).toHaveAccessibleName("Assistance");
    expect(mobileLinks[1]).toHaveAttribute("href", "#assistance");

    // Escape closes and restores focus to toggle
    await user.keyboard("{Escape}");
    expect(document.getElementById("mobile-guest-care-nav")).toBeNull();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();

    // Backdrop tap dismisses, keeps dynamic viewport height constraint, and restores focus
    await user.click(toggle);
    const reopenedPanel = document.getElementById("mobile-guest-care-nav");
    expect(reopenedPanel).not.toBeNull();
    expect(reopenedPanel.className).toContain("max-h-[calc(100dvh-3.5rem)]");
    expect(reopenedPanel.className).toContain("overflow-y-auto");
    await user.click(screen.getByTestId("mobile-nav-backdrop"));
    expect(document.getElementById("mobile-guest-care-nav")).toBeNull();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
  });

  it("uses Concept A tokens, reduced-motion support, and zero CSS gradients or glass-nav", () => {
    render(<GuestCareApp links={PROD_LINKS} />);
    const banner = screen.getByRole("banner");
    expect(banner.className).toContain("bg-[var(--bg-guest-canvas)]");
    expect(banner.className).not.toContain("glass-nav");

    const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
    expect(css).toContain("--bg-guest-canvas: #faf9f6;");
    expect(css).toContain("--brand-pine: #163a2e;");
    expect(css).toContain("--brand-pine-active: #122e24;");
    expect(css).toContain("--brand-brass: #8f5f1f;");
    expect(css).toContain("--bg-subtle: #f3f1ec;");
    expect(css).not.toMatch(/linear-gradient|radial-gradient/i);
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain("scroll-behavior: auto");
  });

  it("uses non-truncating header identity and maintains >=44px footer touch targets across breakpoints", () => {
    render(<GuestCareApp links={PROD_LINKS} />);

    const banner = screen.getByRole("banner");
    const brandLink = within(banner).getByRole("link", { name: /Peniel Apartments/i });
    expect(within(brandLink).getByRole("img", { name: "Peniel Apartments" })).toBeInTheDocument();

    const fullName = within(brandLink).getByText("Peniel Apartments");
    expect(fullName.className).toContain("hidden");
    expect(fullName.className).toContain("sm:block");
    expect(fullName.className).toContain("whitespace-nowrap");
    expect(fullName.className).not.toContain("truncate");

    const careLabel = within(brandLink).getByText("Guest Care");
    expect(careLabel.className).toContain("whitespace-nowrap");
    expect(careLabel.className).not.toContain("truncate");

    const footer = screen.getByRole("contentinfo");
    const footerLinks = within(footer).getAllByRole("link");
    expect(footerLinks).toHaveLength(7);
    for (const link of footerLinks) {
      expect(link.className).toContain("min-h-11");
      expect(link.className).not.toContain("md:min-h-9");
      expect(link.className).not.toContain("sm:min-h-8");
      expect(link.className).not.toContain("xl:min-h-9");
    }
  });

  it("styles Submit a Complaint as Deep Pine primary card and Track/Feedback as clean white secondary cards", () => {
    render(<GuestCareApp links={PROD_LINKS} />);

    const actionsSection = document.getElementById("care-actions");
    const primaryCard = within(actionsSection)
      .getByRole("heading", { level: 3, name: "Submit a Complaint" })
      .closest("article");
    const trackCard = within(actionsSection)
      .getByRole("heading", { level: 3, name: "Track a Complaint" })
      .closest("article");
    const feedbackCard = within(actionsSection)
      .getByRole("heading", { level: 3, name: "Share Feedback" })
      .closest("article");

    expect(primaryCard.className).toContain("bg-[var(--brand-pine)]");
    expect(trackCard.className).toContain("bg-[var(--bg-elevated)]");
    expect(feedbackCard.className).toContain("bg-[var(--bg-elevated)]");

    expect(within(primaryCard).getByRole("link", { name: "Submit a Complaint" }).className).toContain(
      "min-h-12"
    );
    const primaryList = primaryCard.querySelector("ul");
    expect(primaryList).not.toBeNull();
    expect(within(primaryList).getAllByRole("listitem")).toHaveLength(3);

    const trackLink = within(trackCard).getByRole("link", { name: "Track a Complaint" });
    expect(trackLink.className).toContain("min-h-11");
    expect(trackLink.className).toContain("w-full");
    expect(trackLink.className).toContain("sm:w-auto");

    const feedbackLink = within(feedbackCard).getByRole("link", { name: "Share Feedback" });
    expect(feedbackLink.className).toContain("min-h-11");
    expect(feedbackLink.className).toContain("w-full");
    expect(feedbackLink.className).toContain("sm:w-auto");
  });

  it("renders only local brand logos and the single temporary hero photograph with zero external images", () => {
    render(<GuestCareApp links={PROD_LINKS} />);

    const allImages = Array.from(document.querySelectorAll("img"));
    expect(allImages).toHaveLength(3);
    for (const img of allImages) {
      expect(img.getAttribute("src") || "").not.toMatch(/^https?:\/\//i);
    }

    const logoImages = allImages.filter((img) => img.getAttribute("alt") === "Peniel Apartments");
    expect(logoImages).toHaveLength(2);

    const heroImages = allImages.filter((img) => img.getAttribute("alt") !== "Peniel Apartments");
    expect(heroImages).toHaveLength(1);
    expect(heroImages[0].getAttribute("alt")).not.toMatch(/peniel/i);
  });
});
