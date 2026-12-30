import { PORTAL_LINKS } from "./config/portalLinks.js";
import { GuestCareHeader } from "./components/GuestCareHeader.jsx";
import { HeroSection } from "./components/HeroSection.jsx";
import { GuestCareActionsSection } from "./components/GuestCareActionsSection.jsx";
import { AssistanceStrip, GuestCareFooter } from "./components/GuestCareFooter.jsx";

export default function GuestCareApp({ links = PORTAL_LINKS }) {
  return (
    <div id="top" className="min-h-screen bg-[var(--bg-guest-canvas)] text-[var(--text-primary)]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <GuestCareHeader links={links} />

      <main id="main-content">
        <HeroSection />
        <GuestCareActionsSection links={links} />
        <AssistanceStrip />
      </main>

      <GuestCareFooter links={links} />
    </div>
  );
}
