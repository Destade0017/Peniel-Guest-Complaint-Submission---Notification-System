import { useCallback, useEffect, useState } from "react";
import { fetchComplaintCategories } from "./api/guestComplaints.js";
import { ComplaintForm } from "./components/ComplaintForm.jsx";
import { ConfirmationCard } from "./components/ConfirmationCard.jsx";
import { GuestPortalHeader } from "./components/GuestPortalHeader.jsx";
import { GuestFeedbackPage } from "./pages/GuestFeedbackPage.jsx";
import { GuestTrackingPage } from "./pages/GuestTrackingPage.jsx";

function getRouteFromLocation() {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  return { path, tokenParam: params.get("token") || "" };
}

export default function GuestApp() {
  const [route, setRoute] = useState(getRouteFromLocation);
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState("");
  const [submissionResult, setSubmissionResult] = useState(null);
  // In-memory-only tracking token handoff: never written to URL, history state, or Web Storage
  const [inMemoryTrackingToken, setInMemoryTrackingToken] = useState("");

  const navigate = useCallback((path, search = "") => {
    const nextUrl = `${path}${search}`;
    window.history.pushState({}, "", nextUrl);
    setRoute(getRouteFromLocation());
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = getRouteFromLocation();
      if (!next.path.startsWith("/track")) {
        setInMemoryTrackingToken("");
      }
      setSubmissionResult(null);
      setRoute(next);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const loadCategories = useCallback(async () => {
    setCategoriesLoading(true);
    setCategoriesError("");
    try {
      const data = await fetchComplaintCategories();
      setCategories(data);
    } catch {
      setCategoriesError("Unable to load complaint categories. Please try again.");
    } finally {
      setCategoriesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const isTrackingRoute = route.path === "/track" || route.path.startsWith("/track/");
  const isGuestFeedbackRoute = route.path === "/feedback" || route.path === "/feedback/";
  const guestActiveRoute = isTrackingRoute
    ? "track"
    : isGuestFeedbackRoute
      ? "feedback"
      : "submit";

  const handleNavigateGuestHome = () => {
    setSubmissionResult(null);
    setInMemoryTrackingToken("");
    navigate("/");
  };

  const handleNavigateGuestFeedback = () => {
    setSubmissionResult(null);
    setInMemoryTrackingToken("");
    navigate("/feedback");
  };

  const handleNavigateGuestTrack = () => {
    setSubmissionResult(null);
    setInMemoryTrackingToken("");
    navigate("/track");
  };

  return (
    <div className="min-h-screen bg-[var(--bg-guest-canvas)] text-[var(--text-primary)]">
      <GuestPortalHeader
        activeRoute={guestActiveRoute}
        onNavigateHome={handleNavigateGuestHome}
        onNavigateFeedback={handleNavigateGuestFeedback}
        onNavigateTrack={handleNavigateGuestTrack}
      />

      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mx-auto w-full max-w-2xl">
          <div className="mb-8 text-center sm:mb-10">
            <p className="text-[11px] font-semibold tracking-[0.16em] text-[var(--brand-brass-ink)] uppercase">
              Peniel Serviced Apartments
            </p>
            <h1 className="font-guest-display mt-2.5 text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[var(--text-primary)] sm:text-[36px]">
              {isTrackingRoute
                ? "Complaint Status & Tracking"
                : isGuestFeedbackRoute
                  ? "Guest Feedback"
                  : "Guest Complaint Submission"}
            </h1>
            {!isTrackingRoute && !isGuestFeedbackRoute && (
              <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-[var(--text-secondary)]">
                Let us know if anything during your stay needs attention. Every submission is
                recorded for Management review and directed to the appropriate team so your
                concern is handled with care.
              </p>
            )}
            {isTrackingRoute && (
              <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-[var(--text-secondary)]">
                Follow the progress of your complaint using your personal tracking link, or enter
                your complaint reference number and email address below.
              </p>
            )}
            {isGuestFeedbackRoute && (
              <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-[var(--text-secondary)]">
                Whether you would like to compliment our team, share a suggestion, or leave a note
                about your stay, your honest thoughts help us care for every guest.
              </p>
            )}
            <div
              aria-hidden="true"
              className="mx-auto mt-5 h-px w-14 bg-[var(--brand-brass)]/55"
            />
          </div>

          <main>
            {isTrackingRoute ? (
              <GuestTrackingPage initialToken={inMemoryTrackingToken || route.tokenParam} />
            ) : isGuestFeedbackRoute ? (
              <GuestFeedbackPage />
            ) : submissionResult ? (
              <ConfirmationCard
                reference={submissionResult.reference}
                trackingUrl={submissionResult.trackingUrl}
                canTrack={Boolean(submissionResult.trackingToken)}
                onTrackNow={() => {
                  const handoffToken = submissionResult.trackingToken || "";
                  setInMemoryTrackingToken(handoffToken);
                  setSubmissionResult(null);
                  navigate("/track");
                }}
                onSubmitAnother={() => {
                  setSubmissionResult(null);
                  setInMemoryTrackingToken("");
                }}
              />
            ) : (
              <ComplaintForm
                categories={categories}
                categoriesLoading={categoriesLoading}
                categoriesError={categoriesError}
                onRetryCategories={loadCategories}
                onSuccess={(result) => setSubmissionResult(result)}
              />
            )}
          </main>

          <footer className="mt-12 border-t border-[var(--border-hairline)] pt-6 text-center text-xs text-[var(--text-tertiary)]">
            &copy; {new Date().getFullYear()} Peniel Serviced Apartments
          </footer>
        </div>
      </div>
    </div>
  );
}
