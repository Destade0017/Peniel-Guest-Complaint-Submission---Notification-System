import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GuestCareApp from "../GuestCareApp.jsx";
import { resolvePortalLinks } from "../config/portalLinks.js";

const PROD_LINKS = resolvePortalLinks({ PROD: true });

describe("Phase 3 — Peniel Guest Care Landing Page", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders all seven approved sections with Phase 1B copy and zero prohibited claims", () => {
    render(<GuestCareApp links={PROD_LINKS} />);

    // 1. Navigation header
    const banner = screen.getByRole("banner");
    expect(within(banner).getByRole("link", { name: /Submit a Complaint/i })).toBeInTheDocument();

    // 2. Cinematic Hero with locally hosted media
    const heroSection = document.getElementById("hero");
    expect(heroSection).not.toBeNull();
    expect(
      screen.getByRole("heading", { level: 1, name: "Every stay deserves quiet attention." })
    ).toBeInTheDocument();
    expect(
      within(heroSection).getByRole("link", { name: "Submit a Complaint" })
    ).toHaveAttribute("href", "https://peniel-guest-care.vercel.app/");
    expect(
      within(heroSection).getByRole("link", { name: "Track a Complaint" })
    ).toHaveAttribute("href", "https://peniel-guest-care.vercel.app/track");

    // 3. Guest Care Actions
    expect(screen.getByRole("heading", { level: 2, name: "How Can We Assist You?" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Submit a Complaint" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Track an Existing Complaint" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Share Guest Feedback" })).toBeInTheDocument();

    // 4. Hospitality Introduction with Elim, Bethany, Ebenezer
    const hospitalitySection = document.getElementById("hospitality");
    expect(hospitalitySection).not.toBeNull();
    expect(within(hospitalitySection).getByText(/Elim · Bethany · Ebenezer/)).toBeInTheDocument();

    // 5. Guest Care Commitments
    expect(screen.getByRole("heading", { level: 3, name: "Attentive Listening" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Structured Assistance" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Continuous Improvement" })).toBeInTheDocument();

    // 6. Additional Assistance
    expect(screen.getByRole("heading", { level: 2, name: /In-Stay & Online Support/i })).toBeInTheDocument();
    expect(screen.getByText(/Peniel Front Desk directly/i)).toBeInTheDocument();

    // 7. Footer with official motto
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText("We make a home for you.")).toBeInTheDocument();

    // Prohibited / corrected phrases absent
    const fullText = document.body.textContent || "";
    expect(fullText).not.toMatch(/permanent record/i);
    expect(fullText).not.toMatch(/approves every/i);
    expect(fullText).not.toMatch(/within \d+ (minute|hour)/i);
    expect(fullText).not.toMatch(/tel:|mailto:/i);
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
    const trackLinks = screen.getAllByRole("link", { name: /Track (an existing complaint|Complaint Status|Your Complaint|a Complaint)/i });
    const feedbackLinks = screen.getAllByRole("link", { name: /Share Feedback/i });

    expect(submitLinks.length).toBeGreaterThanOrEqual(4);
    expect(trackLinks.length).toBeGreaterThanOrEqual(4);
    expect(feedbackLinks.length).toBeGreaterThanOrEqual(3);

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

  it("supports accessible mobile navigation disclosure with Escape dismissal and focus return", async () => {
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
    expect(within(panel).queryByRole("link", { name: "Submit a Complaint" })).not.toBeInTheDocument();
    expect(within(panel).queryByRole("link", { name: "Track a Complaint" })).not.toBeInTheDocument();
    expect(within(panel).queryByRole("link", { name: "Share Feedback" })).not.toBeInTheDocument();
    const mobileLinks = within(panel).getAllByRole("link");
    expect(mobileLinks).toHaveLength(3);
    expect(mobileLinks[0]).toHaveAccessibleName("Guest Care");
    expect(mobileLinks[0]).toHaveAttribute("href", "#care-actions");
    expect(mobileLinks[1]).toHaveAccessibleName("Our Approach");
    expect(mobileLinks[1]).toHaveAttribute("href", "#commitments");
    expect(mobileLinks[2]).toHaveAccessibleName("Assistance");
    expect(mobileLinks[2]).toHaveAttribute("href", "#assistance");

    // Press Escape -> closes and restores focus to toggle button
    await user.keyboard("{Escape}");
    expect(document.getElementById("mobile-guest-care-nav")).toBeNull();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();

    // Re-open -> backdrop tap dismisses, constrains dynamic viewport height, and restores focus
    await user.click(toggle);
    const reopenedPanel = document.getElementById("mobile-guest-care-nav");
    expect(reopenedPanel).not.toBeNull();
    expect(reopenedPanel.className).toContain("max-h-[calc(100dvh-3.5rem)]");
    expect(reopenedPanel.className).toContain("overflow-y-auto");
    const backdrop = screen.getByTestId("mobile-nav-backdrop");
    expect(backdrop).toBeInTheDocument();
    await user.click(backdrop);
    expect(document.getElementById("mobile-guest-care-nav")).toBeNull();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
  });

  it("declares prefers-reduced-motion support and uses solid alabaster header without glass-nav", () => {
    render(<GuestCareApp links={PROD_LINKS} />);
    const banner = screen.getByRole("banner");
    expect(banner.className).toContain("bg-[var(--bg-guest-canvas)]");
    expect(banner.className).not.toContain("glass-nav");

    const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain("scroll-behavior: auto");
  });

  it("uses deliberate narrow-screen header identity without truncation and keeps footer touch targets >= 44px through tablet breakpoints", () => {
    render(<GuestCareApp links={PROD_LINKS} />);

    const banner = screen.getByRole("banner");
    const brandLink = within(banner).getByRole("link", { name: /Peniel Serviced Apartments/i });
    expect(within(brandLink).getByRole("img", { name: "Peniel Serviced Apartments" })).toBeInTheDocument();

    const fullName = within(brandLink).getByText("Peniel Serviced Apartments");
    expect(fullName.className).toContain("hidden");
    expect(fullName.className).toContain("sm:block");
    expect(fullName.className).toContain("whitespace-nowrap");
    expect(fullName.className).not.toContain("truncate");

    const careLabel = within(brandLink).getByText("Guest Care");
    expect(careLabel.className).toContain("whitespace-nowrap");
    expect(careLabel.className).not.toContain("truncate");

    const footer = screen.getByRole("contentinfo");
    const footerLinks = within(footer).getAllByRole("link");
    expect(footerLinks.length).toBe(8);
    for (const link of footerLinks) {
      expect(link.className).toContain("min-h-11");
      expect(link.className).not.toContain("md:min-h-9");
      expect(link.className).not.toContain("sm:min-h-8");
    }
  });

  it("renders the local WebP hero with JPEG fallback, eager loading, and differentiated Guest Care Actions", () => {
    render(<GuestCareApp links={PROD_LINKS} />);

    const heroSection = document.getElementById("hero");
    const picture = heroSection.querySelector("picture");
    expect(picture).not.toBeNull();

    const webpSource = picture.querySelector('source[type="image/webp"]');
    expect(webpSource).not.toBeNull();
    const webpSrc = webpSource.getAttribute("srcset") || "";
    expect(webpSrc).not.toMatch(/^https?:\/\//i);
    expect(webpSrc).toMatch(/\.webp(\?.*)?$|data:image\/webp/i);

    const img = picture.querySelector("img");
    expect(img).not.toBeNull();
    const imgSrc = img.getAttribute("src") || "";
    expect(imgSrc).not.toMatch(/^https?:\/\//i);
    expect(imgSrc).toMatch(/\.jpe?g(\?.*)?$|data:image\/jpeg/i);
    expect(img).toHaveAttribute("loading", "eager");
    expect(img.getAttribute("alt")).toBeTruthy();
    expect(img.getAttribute("alt")).not.toMatch(/peniel/i);
    expect(
      within(heroSection).queryByText(/Not a photograph of Peniel Serviced Apartments/i)
    ).not.toBeInTheDocument();

    // Guest Care Actions hierarchy and touch targets
    const actionsSection = document.getElementById("care-actions");
    const primaryCard = within(actionsSection)
      .getByRole("heading", { level: 3, name: "Submit a Complaint" })
      .closest("article");
    const trackCard = within(actionsSection)
      .getByRole("heading", { level: 3, name: "Track an Existing Complaint" })
      .closest("article");
    const feedbackCard = within(actionsSection)
      .getByRole("heading", { level: 3, name: "Share Guest Feedback" })
      .closest("article");

    expect(primaryCard.className).toContain("bg-[var(--brand-pine)]");
    expect(trackCard.className).toContain("bg-[var(--bg-elevated)]");
    expect(feedbackCard.className).toContain("bg-[var(--bg-subtle)]");

    expect(within(primaryCard).getByRole("link", { name: "Submit a Complaint" }).className).toContain(
      "min-h-12"
    );
    const primaryList = primaryCard.querySelector("ul");
    expect(primaryList).not.toBeNull();
    expect(primaryList.textContent).not.toContain("·");
    expect(within(primaryList).getAllByRole("listitem")).toHaveLength(3);

    const trackLink = within(trackCard).getByRole("link", { name: "Track Complaint Status" });
    expect(trackLink.className).toContain("min-h-11");
    expect(trackLink.className).toContain("w-full");
    expect(trackLink.className).toContain("sm:w-auto");

    const feedbackLink = within(feedbackCard).getByRole("link", { name: "Share Feedback" });
    expect(feedbackLink.className).toContain("min-h-11");
    expect(feedbackLink.className).toContain("w-full");
    expect(feedbackLink.className).toContain("sm:w-auto");
  });

  it("renders local WebP/JPEG bedroom and lounge images with lazy loading and separated residence blocks", () => {
    render(<GuestCareApp links={PROD_LINKS} />);

    // Hospitality showcase bedroom
    const hospitality = document.getElementById("hospitality");
    const hFigure = hospitality.querySelector("figure");
    expect(hFigure).not.toBeNull();
    const hWebp = hFigure.querySelector('source[type="image/webp"]');
    expect(hWebp).not.toBeNull();
    expect(hWebp.getAttribute("srcset") || "").not.toMatch(/^https?:\/\//i);
    expect(hWebp.getAttribute("srcset") || "").toMatch(/\.webp(\?.*)?$|data:image\/webp/i);
    const hImg = hFigure.querySelector("img");
    expect(hImg).toHaveAttribute("loading", "lazy");
    expect(hImg.getAttribute("src") || "").not.toMatch(/^https?:\/\//i);
    expect(hImg.getAttribute("alt")).toBeTruthy();
    expect(hImg.getAttribute("alt")).not.toMatch(/peniel/i);
    expect(
      within(hFigure).queryByText(/Not a photograph of Peniel Serviced Apartments/i)
    ).not.toBeInTheDocument();
    // Residence blocks remain outside <figure> so the photo is not implied to depict them
    expect(within(hFigure).queryByText(/Elim · Bethany · Ebenezer/)).not.toBeInTheDocument();
    expect(within(hospitality).getByText(/Elim · Bethany · Ebenezer/)).toBeInTheDocument();

    // Commitments editorial numbered list
    const commitments = document.getElementById("commitments");
    const principleList = commitments.querySelector("ol");
    expect(principleList).not.toBeNull();
    expect(within(principleList).getAllByRole("listitem")).toHaveLength(3);

    // Assistance dark Pine lounge showcase
    const assistance = document.getElementById("assistance");
    expect(assistance.className).toContain("bg-[var(--brand-pine-active)]");
    const aFigure = assistance.querySelector("figure");
    expect(aFigure).not.toBeNull();
    const aWebp = aFigure.querySelector('source[type="image/webp"]');
    expect(aWebp).not.toBeNull();
    expect(aWebp.getAttribute("srcset") || "").not.toMatch(/^https?:\/\//i);
    expect(aWebp.getAttribute("srcset") || "").toMatch(/\.webp(\?.*)?$|data:image\/webp/i);
    const aImg = aFigure.querySelector("img");
    expect(aImg).toHaveAttribute("loading", "lazy");
    expect(aImg.getAttribute("src") || "").not.toMatch(/^https?:\/\//i);
    expect(aImg.getAttribute("alt")).toBeTruthy();
    expect(aImg.getAttribute("alt")).not.toMatch(/peniel/i);
    expect(
      within(aFigure).queryByText(/Not a photograph of Peniel Serviced Apartments/i)
    ).not.toBeInTheDocument();
    expect(within(assistance).getByText(/Peniel Front Desk directly/i)).toBeInTheDocument();
    expect(within(assistance).getByText(/Peniel Guest Care Portal/i)).toBeInTheDocument();
    const asstLinks = within(assistance).getAllByRole("link");
    expect(asstLinks).toHaveLength(3);
    for (const link of asstLinks) {
      expect(link.className).toContain("w-full");
      expect(link.className).toContain("min-h-[56px]");
    }

    // Footer keeps all 8 links at min-h-11 across all breakpoints
    const footer = screen.getByRole("contentinfo");
    const footerLinks = within(footer).getAllByRole("link");
    expect(footerLinks).toHaveLength(8);
    for (const link of footerLinks) {
      expect(link.className).toContain("min-h-11");
      expect(link.className).not.toContain("xl:min-h-9");
    }
  });
});
