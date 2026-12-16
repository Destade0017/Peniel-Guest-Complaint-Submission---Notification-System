import { useCallback, useEffect, useRef, useState } from "react";
import { fetchComplaintCategories, fetchStaffMe } from "./api/complaints.js";
import { ComplaintForm } from "./components/ComplaintForm.jsx";
import { ConfirmationCard } from "./components/ConfirmationCard.jsx";
import { GuestPortalHeader } from "./components/GuestPortalHeader.jsx";
import { GuestFeedbackPage } from "./pages/GuestFeedbackPage.jsx";
import { GuestTrackingPage } from "./pages/GuestTrackingPage.jsx";
import { StaffLoginPage } from "./pages/StaffLoginPage.jsx";
import { StaffDashboardPage } from "./pages/StaffDashboardPage.jsx";
import { StaffComplaintDetailPage } from "./pages/StaffComplaintDetailPage.jsx";
import { StaffFeedbackListPage } from "./pages/StaffFeedbackListPage.jsx";
import { StaffFeedbackDetailPage } from "./pages/StaffFeedbackDetailPage.jsx";

const STAFF_TOKEN_KEY = "peniel_staff_token";

function getStoredToken() {
  try {
    return window.localStorage?.getItem(STAFF_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

function setStoredToken(token) {
  try {
    if (token) {
      window.localStorage?.setItem(STAFF_TOKEN_KEY, token);
    } else {
      window.localStorage?.removeItem(STAFF_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function getRouteFromLocation() {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  return { path, tokenParam: params.get("token") || "" };
}

export default function App() {
  const [route, setRoute] = useState(getRouteFromLocation);
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState("");
  const [submissionResult, setSubmissionResult] = useState(null);
  // In-memory-only tracking token handoff: never written to URL, history state, or Web Storage
  const [inMemoryTrackingToken, setInMemoryTrackingToken] = useState("");

  const [staffToken, setStaffToken] = useState(getStoredToken);
  const [staffUser, setStaffUser] = useState(null);
  const [staffAuthLoading, setStaffAuthLoading] = useState(() => Boolean(getStoredToken()));
  const [selectedComplaintId, setSelectedComplaintId] = useState("");
  const verifiedTokenRef = useRef("");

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

  useEffect(() => {
    let cancelled = false;

    if (!staffToken) {
      verifiedTokenRef.current = "";
      setStaffUser(null);
      setStaffAuthLoading(false);
      return;
    }

    if (verifiedTokenRef.current === staffToken) {
      setStaffAuthLoading(false);
      return;
    }

    setStaffAuthLoading(true);
    fetchStaffMe(staffToken)
      .then((user) => {
        if (cancelled) return;
        verifiedTokenRef.current = staffToken;
        setStaffUser(user);
      })
      .catch(() => {
        if (cancelled) return;
        verifiedTokenRef.current = "";
        setStoredToken("");
        setStaffToken("");
        setStaffUser(null);
      })
      .finally(() => {
        if (!cancelled) setStaffAuthLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [staffToken]);

  function handleStaffLogin({ token, user }) {
    verifiedTokenRef.current = token;
    setStoredToken(token);
    setStaffToken(token);
    setStaffUser(user);
    setStaffAuthLoading(false);
    setSelectedComplaintId("");
    const preservePath =
      route.path.startsWith("/staff/feedback") ? route.path : "/staff";
    navigate(preservePath);
  }

  const handleStaffLogout = useCallback(() => {
    verifiedTokenRef.current = "";
    setStoredToken("");
    setStaffToken("");
    setStaffUser(null);
    setStaffAuthLoading(false);
    setSelectedComplaintId("");
    navigate("/staff/login");
  }, [navigate]);

  const isTrackingRoute = route.path.startsWith("/track");
  const isGuestFeedbackRoute = route.path === "/feedback" || route.path === "/feedback/";
  const isStaffRoute = route.path.startsWith("/staff");
  const feedbackDetailMatch = route.path.match(/^\/staff\/feedback\/([^/]+)\/?$/);
  const selectedFeedbackId = feedbackDetailMatch
    ? decodeURIComponent(feedbackDetailMatch[1])
    : "";
  const isStaffFeedbackListRoute =
    route.path === "/staff/feedback" || route.path === "/staff/feedback/";
  const isStaffFeedbackRoute = isStaffFeedbackListRoute || Boolean(selectedFeedbackId);

  const activeGuestRoute = isTrackingRoute
    ? "track"
    : isGuestFeedbackRoute
      ? "feedback"
      : "submit";

  function handleNavigateHome() {
    setSubmissionResult(null);
    setInMemoryTrackingToken("");
    navigate("/");
  }

  function handleNavigateFeedback() {
    setSubmissionResult(null);
    setInMemoryTrackingToken("");
    navigate("/feedback");
  }

  function handleNavigateTrack() {
    setInMemoryTrackingToken("");
    navigate("/track");
  }

  function handleNavigateStaff() {
    setInMemoryTrackingToken("");
    navigate(staffUser ? "/staff" : "/staff/login");
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {!isStaffRoute && (
        <GuestPortalHeader
          activeRoute={activeGuestRoute}
          hasStaffSession={Boolean(staffUser)}
          onNavigateHome={handleNavigateHome}
          onNavigateFeedback={handleNavigateFeedback}
          onNavigateTrack={handleNavigateTrack}
          onNavigateStaff={handleNavigateStaff}
        />
      )}

      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
        {isStaffRoute && (
          <nav className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 text-sm">
            <button
              type="button"
              onClick={handleNavigateHome}
              className="font-semibold text-slate-900"
            >
              Peniel Serviced Apartments
            </button>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={handleNavigateHome}
                className="font-medium text-slate-600 hover:text-slate-900"
              >
                Submit Complaint
              </button>
              <button
                type="button"
                onClick={handleNavigateTrack}
                className="font-medium text-slate-600 hover:text-slate-900"
              >
                Track Complaint
              </button>
              <button
                type="button"
                onClick={handleNavigateStaff}
                className="font-medium text-slate-900 underline"
              >
                Staff Portal
              </button>
            </div>
          </nav>
        )}

        <header className="mb-8 text-center">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[var(--accent-amber-ink)] uppercase">
            Peniel Serviced Apartments
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-[30px]">
            {isTrackingRoute
              ? "Complaint Status & Tracking"
              : isGuestFeedbackRoute
                ? "Guest Feedback"
                : isStaffFeedbackRoute
                  ? "Staff Feedback Management"
                  : isStaffRoute
                    ? "Staff Complaint Management"
                    : "Guest Complaint Submission"}
          </h1>
        </header>

        <main>
          {isTrackingRoute ? (
            <GuestTrackingPage initialToken={inMemoryTrackingToken || route.tokenParam} />
          ) : isGuestFeedbackRoute ? (
            <GuestFeedbackPage />
          ) : isStaffRoute ? (
            staffAuthLoading ? (
              <section
                aria-live="polite"
                className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600 shadow-sm"
              >
                Verifying session...
              </section>
            ) : staffUser ? (
              <div className="space-y-4">
                <nav
                  aria-label="Staff portal sections"
                  className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm"
                >
                  <button
                    type="button"
                    aria-current={!isStaffFeedbackRoute ? "page" : undefined}
                    onClick={() => {
                      setSelectedComplaintId("");
                      navigate("/staff");
                    }}
                    className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
                      !isStaffFeedbackRoute
                        ? "bg-slate-900 text-white"
                        : "text-slate-700 hover:bg-stone-100"
                    }`}
                  >
                    Complaints
                  </button>
                  <button
                    type="button"
                    aria-current={isStaffFeedbackRoute ? "page" : undefined}
                    onClick={() => {
                      setSelectedComplaintId("");
                      navigate("/staff/feedback");
                    }}
                    className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
                      isStaffFeedbackRoute
                        ? "bg-slate-900 text-white"
                        : "text-slate-700 hover:bg-stone-100"
                    }`}
                  >
                    Feedback
                  </button>
                </nav>

                {selectedFeedbackId ? (
                  <StaffFeedbackDetailPage
                    token={staffToken}
                    user={staffUser}
                    feedbackId={selectedFeedbackId}
                    onBack={() => navigate("/staff/feedback")}
                    onLogout={handleStaffLogout}
                  />
                ) : isStaffFeedbackListRoute ? (
                  <StaffFeedbackListPage
                    token={staffToken}
                    user={staffUser}
                    onSelectFeedback={(id) => navigate(`/staff/feedback/${encodeURIComponent(id)}`)}
                    onLogout={handleStaffLogout}
                  />
                ) : selectedComplaintId ? (
                  <StaffComplaintDetailPage
                    token={staffToken}
                    user={staffUser}
                    complaintId={selectedComplaintId}
                    onBack={() => setSelectedComplaintId("")}
                  />
                ) : (
                  <StaffDashboardPage
                    token={staffToken}
                    user={staffUser}
                    onSelectComplaint={(id) => setSelectedComplaintId(id)}
                    onLogout={handleStaffLogout}
                  />
                )}
              </div>
            ) : (
              <StaffLoginPage onLoginSuccess={handleStaffLogin} />
            )
          ) : submissionResult ? (
            <ConfirmationCard
              reference={submissionResult.reference}
              trackingUrl={submissionResult.trackingUrl}
              canTrack={Boolean(submissionResult.trackingToken)}
              onTrackNow={() => {
                setInMemoryTrackingToken(submissionResult.trackingToken || "");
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

        <footer className="mt-10 text-center text-xs text-[var(--text-muted)]">
          &copy; {new Date().getFullYear()} Peniel Serviced Apartments
        </footer>
      </div>
    </div>
  );
}
