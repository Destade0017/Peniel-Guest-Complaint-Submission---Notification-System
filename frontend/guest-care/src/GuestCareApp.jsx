import { PORTAL_LINKS } from "./config/portalLinks.js";
import { GuestCareHeader } from "./components/GuestCareHeader.jsx";
import { HeroSection } from "./components/HeroSection.jsx";
import { GuestCareActionsSection } from "./components/GuestCareActionsSection.jsx";
import { HospitalityStorySection } from "./components/HospitalityStorySection.jsx";
import { CommitmentsSection } from "./components/CommitmentsSection.jsx";
import { AssistanceSection } from "./components/AssistanceSection.jsx";
import { GuestCareFooter } from "./components/GuestCareFooter.jsx";

export default function GuestCareApp({ links = PORTAL_LINKS }) {
  return (
    <div id="top" className="min-h-screen bg-[var(--bg-guest-canvas)] text-[var(--text-primary)]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <GuestCareHeader links={links} />

      <main id="main-content">
        <HeroSection links={links} />
        <GuestCareActionsSection links={links} />
        <HospitalityStorySection />
        <CommitmentsSection />
        <AssistanceSection links={links} />
      </main>

      <GuestCareFooter links={links} />
    </div>
  );
}

