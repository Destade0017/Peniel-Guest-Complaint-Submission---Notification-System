import { useCallback, useEffect, useRef, useState } from "react";
import { executeStaffPasswordChange, fetchStaffMe, staffLogin } from "./api/staffAuth.js";
import { StaffPortalHeader } from "./components/StaffPortalHeader.jsx";
import { StaffBrandMark } from "./components/StaffBrandMark.jsx";
import { StaffLoginPage } from "./pages/StaffLoginPage.jsx";
import { StaffChangePasswordPage } from "./pages/StaffChangePasswordPage.jsx";
import { StaffSettingsPage } from "./pages/StaffSettingsPage.jsx";
import { StaffOverviewPage } from "./pages/StaffOverviewPage.jsx";
import { StaffDashboardPage } from "./pages/StaffDashboardPage.jsx";
import { StaffComplaintDetailPage } from "./pages/StaffComplaintDetailPage.jsx";
import { StaffFeedbackListPage } from "./pages/StaffFeedbackListPage.jsx";
import { StaffFeedbackDetailPage } from "./pages/StaffFeedbackDetailPage.jsx";
import { StaffAccountsPage } from "./pages/StaffAccountsPage.jsx";
import { StaffNotificationsPage } from "./pages/StaffNotificationsPage.jsx";
import { Button, Card, CardContent, Skeleton } from "@shared/index.js";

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
  return { path: window.location.pathname || "/" };
}

function safeDecodePathSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function parseStaffRoute(pathname) {
  const path = pathname || "/";

  if (path === "/" || path === "") {
    return { kind: "dashboard" };
  }
  if (path === "/login" || path === "/login/") {
    return { kind: "login" };
  }
  if (path === "/change-password" || path === "/change-password/") {
    return { kind: "change-password" };
  }
  if (path === "/settings" || path === "/settings/") {
    return { kind: "settings" };
  }

  if (path === "/complaints" || path === "/complaints/") {
    return { kind: "complaints-list" };
  }
  const complaintMatch = path.match(/^\/complaints\/([^/]+)\/?$/);
  if (complaintMatch) {
    return { kind: "complaint-detail", id: safeDecodePathSegment(complaintMatch[1]) };
  }

  if (path === "/feedback" || path === "/feedback/") {
    return { kind: "feedback-list" };
  }
  const feedbackMatch = path.match(/^\/feedback\/([^/]+)\/?$/);
  if (feedbackMatch) {
    return { kind: "feedback-detail", id: safeDecodePathSegment(feedbackMatch[1]) };
  }

  if (path === "/accounts" || path === "/accounts/") {
    return { kind: "accounts-list" };
  }
  const accountMatch = path.match(/^\/accounts\/([^/]+)\/?$/);
  if (accountMatch) {
    return { kind: "account-detail", id: safeDecodePathSegment(accountMatch[1]) };
  }

  if (path === "/notifications" || path === "/notifications/") {
    return { kind: "notifications-list" };
  }
  const notificationMatch = path.match(/^\/notifications\/([^/]+)\/?$/);
  if (notificationMatch) {
    return { kind: "notification-detail", id: safeDecodePathSegment(notificationMatch[1]) };
  }

  return { kind: "not-found" };
}

function isSafeStaffReturnPath(path) {
  const parsed = parseStaffRoute(path);
  return (
    parsed.kind !== "login" &&
    parsed.kind !== "change-password" &&
    parsed.kind !== "not-found"
  );
}

export default function StaffApp() {
  const [route, setRoute] = useState(getRouteFromLocation);
  const [staffToken, setStaffToken] = useState(getStoredToken);
  const [staffUser, setStaffUser] = useState(null);
  const [staffAuthLoading, setStaffAuthLoading] = useState(() => Boolean(getStoredToken()));
  const [staffLoginNotice, setStaffLoginNotice] = useState("");

  const verifiedTokenRef = useRef("");
  const logoutInFlightRef = useRef(false);
  const authSessionGenRef = useRef(0);
  const routeChangeGenRef = useRef(0);
  const previousStaffPathRef = useRef("/");

  const navigate = useCallback((path) => {
    routeChangeGenRef.current += 1;
    window.history.pushState({}, "", path);
    setRoute(getRouteFromLocation());
  }, []);

  useEffect(() => {
    const onPopState = () => {
      routeChangeGenRef.current += 1;
      setRoute(getRouteFromLocation());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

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
      navigate("/change-password");
      return;
    }

    const parsed = parseStaffRoute(route.path);
    const preservePath =
      parsed.kind === "complaints-list" ||
      parsed.kind === "complaint-detail" ||
      parsed.kind === "feedback-list" ||
      parsed.kind === "feedback-detail" ||
      parsed.kind === "settings" ||
      (user?.role === "MANAGEMENT" &&
        (parsed.kind === "accounts-list" ||
          parsed.kind === "account-detail" ||
          parsed.kind === "notifications-list" ||
          parsed.kind === "notification-detail"))
        ? route.path
        : "/";
    navigate(preservePath);
  }

  const handleStaffLogout = useCallback(
    (notice = "") => {
      if (logoutInFlightRef.current) return;
      logoutInFlightRef.current = true;
      authSessionGenRef.current += 1;
      verifiedTokenRef.current = "";
      previousStaffPathRef.current = "/";
      setStoredToken("");
      setStaffToken("");
      setStaffUser(null);
      setStaffAuthLoading(false);
      setStaffLoginNotice(typeof notice === "string" ? notice : "");
      navigate("/login");
    },
    [navigate]
  );

  async function handlePasswordChanged({ newPassword, stayOnCurrentRoute = false }) {
    const sessionGen = authSessionGenRef.current;
    const navGen = routeChangeGenRef.current;
    const expectedUserId = staffUser?.id;
    const expectedEmail = staffUser?.email;
    const wasMandatory = Boolean(staffUser?.mustChangePassword);

    const isStaleSession = () =>
      authSessionGenRef.current !== sessionGen || logoutInFlightRef.current;

    if (isStaleSession()) return false;

    if (!expectedUserId || !expectedEmail || !newPassword) {
      handleStaffLogout("Password updated successfully. Please sign in with your new password.");
      return false;
    }

    let replacementToken = "";
    let refreshedUser = null;

    try {
      const reauth = await staffLogin(expectedEmail, newPassword);
      if (isStaleSession()) return false;

      if (!reauth || typeof reauth.token !== "string" || !reauth.token.trim()) {
        handleStaffLogout("Password updated successfully. Please sign in with your new password.");
        return false;
      }

      replacementToken = reauth.token.trim();
      refreshedUser = await fetchStaffMe(replacementToken);
      if (isStaleSession()) return false;
    } catch {
      if (isStaleSession()) return false;
      handleStaffLogout("Password updated successfully. Please sign in with your new password.");
      return false;
    }

    if (
      !refreshedUser ||
      refreshedUser.id !== expectedUserId ||
      refreshedUser.mustChangePassword
    ) {
      handleStaffLogout("Password updated. Please sign in again to continue.");
      return false;
    }

    if (isStaleSession()) return false;

    logoutInFlightRef.current = false;
    verifiedTokenRef.current = replacementToken;
    setStoredToken(replacementToken);
    setStaffToken(replacementToken);
    setStaffUser(refreshedUser);
    setStaffAuthLoading(false);

    if (wasMandatory) {
      navigate("/");
      return true;
    }

    if (stayOnCurrentRoute) {
      return true;
    }

    if (routeChangeGenRef.current !== navGen) {
      return true;
    }

    const safeReturn = isSafeStaffReturnPath(previousStaffPathRef.current)
      ? previousStaffPathRef.current
      : "/";
    navigate(safeReturn);
    return true;
  }

  function handleSettingsPasswordSubmit({ currentPassword, newPassword, clearFields }) {
    return executeStaffPasswordChange({
      token: staffToken,
      currentPassword,
      newPassword,
      clearFields,
      onPasswordChanged: handlePasswordChanged,
      onLogout: handleStaffLogout,
      stayOnCurrentRoute: true,
    });
  }

  const parsed = parseStaffRoute(route.path);
  const isMandatoryPasswordGate = Boolean(staffUser && staffUser.mustChangePassword);
  const showStaffShell = Boolean(staffUser && !isMandatoryPasswordGate);

  const activeStaffSection =
    parsed.kind === "feedback-list" || parsed.kind === "feedback-detail"
      ? "feedback"
      : parsed.kind === "accounts-list" || parsed.kind === "account-detail"
        ? "accounts"
        : parsed.kind === "notifications-list" || parsed.kind === "notification-detail"
          ? "notifications"
          : parsed.kind === "settings"
            ? "settings"
            : parsed.kind === "change-password"
              ? "account"
              : parsed.kind === "complaints-list" || parsed.kind === "complaint-detail"
                ? "complaints"
                : "dashboard";

  const shellVariant =
    parsed.kind === "complaint-detail"
      ? "rail-light"
      : parsed.kind === "feedback-list" || parsed.kind === "feedback-detail"
        ? "rail-dark"
        : "sidebar";

  const shellContentOffset =
    shellVariant === "rail-light" || shellVariant === "rail-dark"
      ? "lg:pl-14"
      : "lg:pl-[220px]";

  const shellContentMaxWidth =
    parsed.kind === "feedback-list" ? "max-w-[1360px]" : "max-w-6xl";

  const isUnauthNotFound = !staffAuthLoading && !staffUser && parsed.kind === "not-found";

  useEffect(() => {
    if (isSafeStaffReturnPath(route.path)) {
      previousStaffPathRef.current = route.path;
    }
  }, [route.path]);

  return (
    <div className="min-h-screen bg-[var(--bg-staff-canvas)] text-[var(--text-primary)]">
      {showStaffShell && (
        <StaffPortalHeader
          user={staffUser}
          activeSection={activeStaffSection}
          shellVariant={shellVariant}
          contentMaxWidthClass={shellContentMaxWidth}
          onNavigateDashboard={() => navigate("/")}
          onNavigateComplaints={() => navigate("/complaints")}
          onNavigateFeedback={() => navigate("/feedback")}
          onNavigateAccounts={() => navigate("/accounts")}
          onNavigateNotifications={() => navigate("/notifications")}
          onNavigateSettings={() => navigate("/settings")}
          onLogout={() => handleStaffLogout()}
        />
      )}

      <div
        className={
          showStaffShell
            ? shellContentOffset
            : "flex min-h-screen flex-col justify-center px-4 sm:px-6"
        }
      >
        <div
          className={`mx-auto w-full ${
            showStaffShell
              ? `${shellContentMaxWidth} px-4 pt-6 pb-24 sm:px-6 sm:py-8 lg:px-8`
              : "max-w-lg py-10 sm:py-12"
          }`}
        >
        {isUnauthNotFound && (
          <div className="mb-6 flex flex-col items-center text-center">
            <StaffBrandMark size="lg" alt="Peniel Serviced Apartments" />
            <h1 className="mt-3 text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-[26px]">
              Staff Portal
            </h1>
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              Hospitality Operations &amp; Guest Recovery
            </p>
          </div>
        )}

        <main>
          {staffAuthLoading ? (
            <Card className="mx-auto max-w-md">
              <CardContent className="space-y-4 pt-6" aria-busy="true">
                <p className="text-sm text-[var(--text-muted)]">Verifying session...</p>
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-64" />
                <Skeleton className="h-10 w-full" />
              </CardContent>
            </Card>
          ) : !staffUser ? (
            parsed.kind === "not-found" ? (
              <Card>
                <CardContent className="space-y-4 py-10 text-center">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent-amber-ink)]">
                    404 — Not Found
                  </p>
                  <h2 className="text-xl font-semibold text-[var(--text-primary)]">
                    Page Not Found
                  </h2>
                  <p className="mx-auto max-w-md text-sm text-[var(--text-secondary)]">
                    The requested Staff Portal route does not exist. Sign in to access Peniel
                    operations.
                  </p>
                  <div className="pt-2">
                    <Button variant="primary" onClick={() => navigate("/login")}>
                      Go to Staff Sign In
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <StaffLoginPage
                onLoginSuccess={handleStaffLogin}
                notice={staffLoginNotice}
              />
            )
          ) : isMandatoryPasswordGate ? (
            <StaffChangePasswordPage
              token={staffToken}
              user={staffUser}
              mandatory
              onPasswordChanged={handlePasswordChanged}
              onLogout={handleStaffLogout}
            />
          ) : parsed.kind === "settings" ? (
            <StaffSettingsPage
              user={staffUser}
              onSubmitPasswordChange={handleSettingsPasswordSubmit}
              onLogout={() => handleStaffLogout()}
              onNavigateAccounts={() => navigate("/accounts")}
              onNavigateNotifications={() => navigate("/notifications")}
            />
          ) : parsed.kind === "change-password" ? (
            <StaffChangePasswordPage
              token={staffToken}
              user={staffUser}
              mandatory={false}
              onPasswordChanged={handlePasswordChanged}
              onCancel={() => {
                const safeReturn = isSafeStaffReturnPath(previousStaffPathRef.current)
                  ? previousStaffPathRef.current
                  : "/";
                navigate(safeReturn);
              }}
              onLogout={handleStaffLogout}
            />
          ) : parsed.kind === "accounts-list" || parsed.kind === "account-detail" ? (
            <StaffAccountsPage
              token={staffToken}
              user={staffUser}
              selectedAccountId={parsed.kind === "account-detail" ? parsed.id : ""}
              onSelectAccount={(id) => navigate(`/accounts/${encodeURIComponent(id)}`)}
              onBackToDirectory={() => navigate("/accounts")}
              onLogout={handleStaffLogout}
            />
          ) : parsed.kind === "notifications-list" || parsed.kind === "notification-detail" ? (
            <StaffNotificationsPage
              token={staffToken}
              user={staffUser}
              selectedNotificationId={parsed.kind === "notification-detail" ? parsed.id : ""}
              onSelectNotification={(id) => navigate(`/notifications/${encodeURIComponent(id)}`)}
              onBackToDirectory={() => navigate("/notifications")}
              onOpenComplaint={(id) => navigate(`/complaints/${encodeURIComponent(id)}`)}
              onOpenFeedback={(id) => navigate(`/feedback/${encodeURIComponent(id)}`)}
              onLogout={handleStaffLogout}
            />
          ) : parsed.kind === "feedback-detail" ? (
            <StaffFeedbackDetailPage
              key={parsed.id}
              token={staffToken}
              user={staffUser}
              feedbackId={parsed.id}
              onBack={() => navigate("/feedback")}
              onLogout={handleStaffLogout}
            />
          ) : parsed.kind === "feedback-list" ? (
            <StaffFeedbackListPage
              token={staffToken}
              user={staffUser}
              onSelectFeedback={(id) => navigate(`/feedback/${encodeURIComponent(id)}`)}
              onLogout={handleStaffLogout}
            />
          ) : parsed.kind === "complaint-detail" ? (
            <StaffComplaintDetailPage
              key={parsed.id}
              token={staffToken}
              user={staffUser}
              complaintId={parsed.id}
              onBack={() => navigate("/complaints")}
              onLogout={handleStaffLogout}
            />
          ) : parsed.kind === "complaints-list" ? (
            <StaffDashboardPage
              token={staffToken}
              user={staffUser}
              onSelectComplaint={(id) => navigate(`/complaints/${encodeURIComponent(id)}`)}
              onLogout={handleStaffLogout}
            />
          ) : parsed.kind === "dashboard" || parsed.kind === "login" ? (
            <StaffOverviewPage
              token={staffToken}
              user={staffUser}
              onSelectComplaint={(id) => navigate(`/complaints/${encodeURIComponent(id)}`)}
              onSelectFeedback={(id) => navigate(`/feedback/${encodeURIComponent(id)}`)}
              onNavigateComplaints={() => navigate("/complaints")}
              onNavigateFeedback={() => navigate("/feedback")}
              onLogout={handleStaffLogout}
            />
          ) : (
            <Card>
              <CardContent className="space-y-4 py-10 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent-amber-ink)]">
                  404 — Not Found
                </p>
                <h2 className="text-xl font-semibold text-[var(--text-primary)]">
                  Page Not Found
                </h2>
                <p className="mx-auto max-w-md text-sm text-[var(--text-secondary)]">
                  The requested Staff Portal page does not exist.
                </p>
                <div className="pt-2">
                  <Button variant="primary" onClick={() => navigate("/complaints")}>
                    Back to Complaints
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </main>

        <footer className="mt-10 text-center text-xs text-[var(--text-tertiary)]">
          &copy; {new Date().getFullYear()} Peniel Serviced Apartments
        </footer>
        </div>
      </div>
    </div>
  );
}
