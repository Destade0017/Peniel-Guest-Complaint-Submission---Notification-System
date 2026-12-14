import { useCallback, useEffect, useState } from "react";
import { fetchComplaintCategories, fetchStaffMe } from "./api/complaints.js";
import { ComplaintForm } from "./components/ComplaintForm.jsx";
import { ConfirmationCard } from "./components/ConfirmationCard.jsx";
import { GuestTrackingPage } from "./pages/GuestTrackingPage.jsx";
import { StaffLoginPage } from "./pages/StaffLoginPage.jsx";
import { StaffDashboardPage } from "./pages/StaffDashboardPage.jsx";
import { StaffComplaintDetailPage } from "./pages/StaffComplaintDetailPage.jsx";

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

  const [staffToken, setStaffToken] = useState(getStoredToken);
  const [staffUser, setStaffUser] = useState(null);
  const [selectedComplaintId, setSelectedComplaintId] = useState("");

  const navigate = useCallback((path, search = "") => {
    const nextUrl = `${path}${search}`;
    window.history.pushState({}, "", nextUrl);
    setRoute(getRouteFromLocation());
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(getRouteFromLocation());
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
    if (!staffToken) {
      setStaffUser(null);
      return;
    }
    fetchStaffMe(staffToken)
      .then((user) => setStaffUser(user))
      .catch(() => {
        setStoredToken("");
        setStaffToken("");
        setStaffUser(null);
      });
  }, [staffToken]);

  function handleStaffLogin({ token, user }) {
    setStoredToken(token);
    setStaffToken(token);
    setStaffUser(user);
    setSelectedComplaintId("");
    navigate("/staff");
  }

  function handleStaffLogout() {
    setStoredToken("");
    setStaffToken("");
    setStaffUser(null);
    setSelectedComplaintId("");
    navigate("/staff/login");
  }

  const isTrackingRoute = route.path.startsWith("/track");
  const isStaffRoute = route.path.startsWith("/staff");

  return (
    <div className="min-h-screen bg-stone-50 px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-3xl">
        <nav className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 text-sm">
          <button
            type="button"
            onClick={() => {
              setSubmissionResult(null);
              navigate("/");
            }}
            className="font-semibold text-slate-900"
          >
            Peniel Serviced Apartments
          </button>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                setSubmissionResult(null);
                navigate("/");
              }}
              className={`font-medium ${!isTrackingRoute && !isStaffRoute ? "text-slate-900 underline" : "text-slate-600 hover:text-slate-900"}`}
            >
              Submit Complaint
            </button>
            <button
              type="button"
              onClick={() => navigate("/track")}
              className={`font-medium ${isTrackingRoute ? "text-slate-900 underline" : "text-slate-600 hover:text-slate-900"}`}
            >
              Track Complaint
            </button>
            <button
              type="button"
              onClick={() => navigate(staffUser ? "/staff" : "/staff/login")}
              className={`font-medium ${isStaffRoute ? "text-slate-900 underline" : "text-slate-600 hover:text-slate-900"}`}
            >
              Staff Portal
            </button>
          </div>
        </nav>

        <header className="mb-8 text-center">
          <p className="text-xs font-semibold tracking-[0.2em] text-amber-700 uppercase">
            Peniel Serviced Apartments
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {isTrackingRoute
              ? "Complaint Status & Tracking"
              : isStaffRoute
                ? "Staff Complaint Management"
                : "Guest Complaint Submission"}
          </h1>
        </header>

        <main>
          {isTrackingRoute ? (
            <GuestTrackingPage initialToken={route.tokenParam} />
          ) : isStaffRoute ? (
            staffUser ? (
              selectedComplaintId ? (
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
              )
            ) : (
              <StaffLoginPage onLoginSuccess={handleStaffLogin} />
            )
          ) : submissionResult ? (
            <ConfirmationCard
              reference={submissionResult.reference}
              trackingUrl={submissionResult.trackingUrl}
              onTrackNow={() =>
                navigate("/track", `?token=${encodeURIComponent(submissionResult.trackingToken)}`)
              }
              onSubmitAnother={() => setSubmissionResult(null)}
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

        <footer className="mt-8 text-center text-xs text-slate-500">
          &copy; {new Date().getFullYear()} Peniel Serviced Apartments
        </footer>
      </div>
    </div>
  );
}
