import { useCallback, useEffect, useRef, useState } from "react";
import { fetchComplaintCategories, fetchStaffMe, staffLogin } from "./api/complaints.js";
import { ComplaintForm } from "./components/ComplaintForm.jsx";
import { ConfirmationCard } from "./components/ConfirmationCard.jsx";
import { GuestPortalHeader } from "./components/GuestPortalHeader.jsx";
import { StaffPortalHeader } from "./components/StaffPortalHeader.jsx";
import { GuestFeedbackPage } from "./pages/GuestFeedbackPage.jsx";
import { GuestTrackingPage } from "./pages/GuestTrackingPage.jsx";
import { StaffLoginPage } from "./pages/StaffLoginPage.jsx";
import { StaffChangePasswordPage } from "./pages/StaffChangePasswordPage.jsx";
import { StaffDashboardPage } from "./pages/StaffDashboardPage.jsx";
import { StaffComplaintDetailPage } from "./pages/StaffComplaintDetailPage.jsx";
import { StaffFeedbackListPage } from "./pages/StaffFeedbackListPage.jsx";
import { StaffFeedbackDetailPage } from "./pages/StaffFeedbackDetailPage.jsx";
import { StaffAccountsPage } from "./pages/StaffAccountsPage.jsx";
import { StaffNotificationsPage } from "./pages/StaffNotificationsPage.jsx";
import { Card, CardContent, Skeleton } from "@shared/components/ui/index.js";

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

function safeDecodePathSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function isSafeStaffDestination(path) {
  return (
    typeof path === "string" &&
    path.startsWith("/staff") &&
    path !== "/staff/login" &&
    path !== "/staff/change-password"
  );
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
  const [staffLoginNotice, setStaffLoginNotice] = useState("");

  const verifiedTokenRef = useRef("");
  const logoutInFlightRef = useRef(false);
  const authSessionGenRef = useRef(0);
  const routeChangeGenRef = useRef(0);
  const previousStaffPathRef = useRef("/staff");

  const navigate = useCallback((path, search = "") => {
    routeChangeGenRef.current += 1;
    const nextUrl = `${path}${search}`;
    window.history.pushState({}, "", nextUrl);
    setRoute(getRouteFromLocation());
  }, []);

  useEffect(() => {
    const onPopState = () => {
      routeChangeGenRef.current += 1;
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
        logoutInFlightRef.current = false;
        setStaffUser(user);
      })
      .catch(() => {
        if (cancelled) return;
        authSessionGenRef.current += 1;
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
    authSessionGenRef.current += 1;
    logoutInFlightRef.current = false;
    verifiedTokenRef.current = token;
    setStaffLoginNotice("");
    setStoredToken(token);
    setStaffToken(token);
    setStaffUser(user);
    setStaffAuthLoading(false);

    if (user?.mustChangePassword) {
      navigate("/staff/change-password");
      return;
    }

    const preservePath =
      route.path.startsWith("/staff/feedback") ||
      route.path.startsWith("/staff/complaints/") ||
      (user?.role === "MANAGEMENT" &&
        (route.path.startsWith("/staff/accounts") ||
          route.path.startsWith("/staff/notifications")))
        ? route.path
        : "/staff";
    navigate(preservePath);
  }

  const handleStaffLogout = useCallback(
    (notice = "") => {
      if (logoutInFlightRef.current) return;
      logoutInFlightRef.current = true;
      authSessionGenRef.current += 1;
      verifiedTokenRef.current = "";
      previousStaffPathRef.current = "/staff";
      setStoredToken("");
      setStaffToken("");
      setStaffUser(null);
      setStaffAuthLoading(false);
      setStaffLoginNotice(typeof notice === "string" ? notice : "");
      navigate("/staff/login");
    },
    [navigate]
  );

  async function handlePasswordChanged({ newPassword }) {
    const sessionGen = authSessionGenRef.current;
    const navGen = routeChangeGenRef.current;
    const expectedUserId = staffUser?.id;
    const expectedEmail = staffUser?.email;
    const wasMandatory = Boolean(staffUser?.mustChangePassword);

    const isStaleSession = () =>
      authSessionGenRef.current !== sessionGen || logoutInFlightRef.current;

    if (isStaleSession()) return;

    if (!expectedUserId || !expectedEmail || !newPassword) {
      handleStaffLogout("Password updated successfully. Please sign in with your new password.");
      return;
    }

    let replacementToken = "";
    let refreshedUser = null;

    try {
      // Backend always increments tokenVersion on password change, immediately revoking the old JWT.
      // Authenticate directly with the new password, then verify the replacement token via /auth/me.
      const reauth = await staffLogin(expectedEmail, newPassword);
      if (isStaleSession()) return;

      if (!reauth || typeof reauth.token !== "string" || !reauth.token.trim()) {
        handleStaffLogout("Password updated successfully. Please sign in with your new password.");
        return;
      }

      replacementToken = reauth.token.trim();
      refreshedUser = await fetchStaffMe(replacementToken);
      if (isStaleSession()) return;
    } catch {
      if (isStaleSession()) return;
      handleStaffLogout("Password updated successfully. Please sign in with your new password.");
      return;
    }

    if (
      !refreshedUser ||
      refreshedUser.id !== expectedUserId ||
      refreshedUser.mustChangePassword
    ) {
      handleStaffLogout("Password updated. Please sign in again to continue.");
      return;
    }

    if (isStaleSession()) return;

    logoutInFlightRef.current = false;
    verifiedTokenRef.current = replacementToken;
    setStoredToken(replacementToken);
    setStaffToken(replacementToken);
    setStaffUser(refreshedUser);
    setStaffAuthLoading(false);

    if (wasMandatory) {
      if (window.location.pathname.startsWith("/staff")) {
        navigate("/staff");
      }
      return;
    }

    if (routeChangeGenRef.current !== navGen) {
      return;
    }

    const safeReturn = isSafeStaffDestination(previousStaffPathRef.current)
      ? previousStaffPathRef.current
      : "/staff";
    navigate(safeReturn);
  }

  const isTrackingRoute = route.path.startsWith("/track");
  const isGuestFeedbackRoute = route.path === "/feedback" || route.path === "/feedback/";
  const isStaffRoute = route.path.startsWith("/staff");
  const isStaffChangePasswordRoute =
    route.path === "/staff/change-password" || route.path === "/staff/change-password/";
  const feedbackDetailMatch = route.path.match(/^\/staff\/feedback\/([^/]+)\/?$/);
  const selectedFeedbackId = feedbackDetailMatch
    ? safeDecodePathSegment(feedbackDetailMatch[1])
    : "";
  const isStaffFeedbackListRoute =
    route.path === "/staff/feedback" || route.path === "/staff/feedback/";
  const isStaffFeedbackRoute = isStaffFeedbackListRoute || Boolean(selectedFeedbackId);

  const complaintDetailMatch = route.path.match(/^\/staff\/complaints\/([^/]+)\/?$/);
  const selectedComplaintId = complaintDetailMatch
    ? safeDecodePathSegment(complaintDetailMatch[1])
    : "";

  const accountDetailMatch = route.path.match(/^\/staff\/accounts\/([^/]+)\/?$/);
  const selectedAccountId = accountDetailMatch
    ? safeDecodePathSegment(accountDetailMatch[1])
    : "";
  const isStaffAccountsListRoute =
    route.path === "/staff/accounts" || route.path === "/staff/accounts/";
  const isStaffAccountsRoute = isStaffAccountsListRoute || Boolean(selectedAccountId);

  const notificationDetailMatch = route.path.match(/^\/staff\/notifications\/([^/]+)\/?$/);
  const selectedNotificationId = notificationDetailMatch
    ? safeDecodePathSegment(notificationDetailMatch[1])
    : "";
  const isStaffNotificationsListRoute =
    route.path === "/staff/notifications" || route.path === "/staff/notifications/";
  const isStaffNotificationsRoute =
    isStaffNotificationsListRoute || Boolean(selectedNotificationId);

  const isMandatoryPasswordGate = Boolean(
    isStaffRoute && staffUser && staffUser.mustChangePassword
  );
  const showStaffShell = Boolean(isStaffRoute && staffUser && !isMandatoryPasswordGate);

  const activeGuestRoute = isTrackingRoute
    ? "track"
    : isGuestFeedbackRoute
      ? "feedback"
      : "submit";

  const activeStaffSection = isStaffFeedbackRoute
    ? "feedback"
    : isStaffAccountsRoute
      ? "accounts"
      : isStaffNotificationsRoute
        ? "notifications"
        : isStaffChangePasswordRoute
          ? "account"
          : "complaints";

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

  function handleNavigateStaffComplaints() {
    navigate("/staff");
  }

  function handleNavigateStaffFeedback() {
    navigate("/staff/feedback");
  }

  function handleNavigateStaffAccounts() {
    navigate("/staff/accounts");
  }

  function handleNavigateStaffNotifications() {
    navigate("/staff/notifications");
  }

  function handleNavigateStaffChangePassword() {
    if (isSafeStaffDestination(route.path)) {
      previousStaffPathRef.current = route.path;
    }
    navigate("/staff/change-password");
  }

  const containerWidthClass = showStaffShell ? "max-w-6xl" : "max-w-3xl";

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

      {showStaffShell && (
        <StaffPortalHeader
          user={staffUser}
          activeSection={activeStaffSection}
          onNavigateComplaints={handleNavigateStaffComplaints}
          onNavigateFeedback={handleNavigateStaffFeedback}
          onNavigateAccounts={handleNavigateStaffAccounts}
          onNavigateNotifications={handleNavigateStaffNotifications}
          onNavigateChangePassword={handleNavigateStaffChangePassword}
          onNavigateGuestPortal={handleNavigateHome}
          onLogout={() => handleStaffLogout()}
        />
      )}

      <div className={`mx-auto w-full ${containerWidthClass} px-4 py-8 sm:px-6 sm:py-10`}>
        {isStaffRoute && !showStaffShell && (
          <nav
            aria-label="Staff entry navigation"
            className="mb-8 flex items-center justify-between border-b border-[var(--border-hairline)] pb-4 text-sm"
          >
            <button
              type="button"
              onClick={handleNavigateHome}
              className="font-semibold text-[var(--text-primary)] cursor-pointer"
            >
              Peniel Serviced Apartments
            </button>
            <button
              type="button"
              onClick={handleNavigateHome}
              className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Return to Guest Portal
            </button>
          </nav>
        )}

        {!showStaffShell && (
          <div className="mb-8 text-center">
            <p className="text-[11px] font-semibold tracking-[0.16em] text-[var(--accent-amber-ink)] uppercase">
              Peniel Serviced Apartments
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-[30px]">
              {isTrackingRoute
                ? "Complaint Status & Tracking"
                : isGuestFeedbackRoute
                  ? "Guest Feedback"
                  : isMandatoryPasswordGate
                    ? "Account Security"
                    : isStaffRoute
                      ? "Staff Portal"
                      : "Guest Complaint Submission"}
            </h1>
          </div>
        )}

        <main>
          {isTrackingRoute ? (
            <GuestTrackingPage initialToken={inMemoryTrackingToken || route.tokenParam} />
          ) : isGuestFeedbackRoute ? (
            <GuestFeedbackPage />
          ) : isStaffRoute ? (
            staffAuthLoading ? (
              <Card
                aria-live="polite"
                aria-busy="true"
                className="mx-auto max-w-md"
              >
                <CardContent className="pt-6 space-y-3 text-center">
                  <Skeleton className="mx-auto h-5 w-40" />
                  <p className="text-sm text-[var(--text-secondary)]">Verifying session...</p>
                </CardContent>
              </Card>
            ) : staffUser ? (
              isMandatoryPasswordGate ? (
                <StaffChangePasswordPage
                  token={staffToken}
                  user={staffUser}
                  mandatory
                  onPasswordChanged={handlePasswordChanged}
                  onLogout={handleStaffLogout}
                />
              ) : isStaffChangePasswordRoute ? (
                <StaffChangePasswordPage
                  token={staffToken}
                  user={staffUser}
                  mandatory={false}
                  onPasswordChanged={handlePasswordChanged}
                  onCancel={() => {
                    const safeReturn = isSafeStaffDestination(previousStaffPathRef.current)
                      ? previousStaffPathRef.current
                      : "/staff";
                    navigate(safeReturn);
                  }}
                  onLogout={handleStaffLogout}
                />
              ) : isStaffNotificationsRoute ? (
                <StaffNotificationsPage
                  token={staffToken}
                  user={staffUser}
                  selectedNotificationId={selectedNotificationId}
                  onSelectNotification={(id) =>
                    navigate(`/staff/notifications/${encodeURIComponent(id)}`)
                  }
                  onBackToDirectory={() => navigate("/staff/notifications")}
                  onOpenComplaint={(id) =>
                    navigate(`/staff/complaints/${encodeURIComponent(id)}`)
                  }
                  onOpenFeedback={(id) =>
                    navigate(`/staff/feedback/${encodeURIComponent(id)}`)
                  }
                  onLogout={handleStaffLogout}
                />
              ) : isStaffAccountsRoute ? (
                <StaffAccountsPage
                  token={staffToken}
                  user={staffUser}
                  selectedAccountId={selectedAccountId}
                  onSelectAccount={(id) =>
                    navigate(`/staff/accounts/${encodeURIComponent(id)}`)
                  }
                  onBackToDirectory={() => navigate("/staff/accounts")}
                  onLogout={handleStaffLogout}
                />
              ) : selectedFeedbackId ? (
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
                  onSelectFeedback={(id) =>
                    navigate(`/staff/feedback/${encodeURIComponent(id)}`)
                  }
                  onLogout={handleStaffLogout}
                />
              ) : selectedComplaintId ? (
                <StaffComplaintDetailPage
                  token={staffToken}
                  user={staffUser}
                  complaintId={selectedComplaintId}
                  onBack={() => navigate("/staff")}
                  onLogout={handleStaffLogout}
                />
              ) : (
                <StaffDashboardPage
                  token={staffToken}
                  user={staffUser}
                  onSelectComplaint={(id) =>
                    navigate(`/staff/complaints/${encodeURIComponent(id)}`)
                  }
                  onLogout={handleStaffLogout}
                />
              )
            ) : (
              <StaffLoginPage
                onLoginSuccess={handleStaffLogin}
                notice={staffLoginNotice}
              />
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
