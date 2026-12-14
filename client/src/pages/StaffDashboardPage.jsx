import { useEffect, useState } from "react";
import { fetchStaffComplaints } from "../api/complaints.js";
import { StatusBadge } from "../components/StatusBadge.jsx";

const DEPARTMENTS = [
  "MAINTENANCE",
  "HOUSEKEEPING",
  "RESERVATIONS",
  "FINANCE",
  "OPERATIONS",
  "SECURITY",
  "FACILITIES",
];

export function StaffDashboardPage({ token, user, onSelectComplaint, onLogout }) {
  const [complaints, setComplaints] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    fetchStaffComplaints(token, {
      status: statusFilter || undefined,
      departmentKey: user.role === "MANAGEMENT" && deptFilter ? deptFilter : undefined,
    })
      .then((data) => {
        if (!cancelled) setComplaints(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Failed to load complaints.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, user.role, statusFilter, deptFilter]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {user.role === "MANAGEMENT" ? "Management Dashboard" : `${user.displayName} Dashboard`}
          </h2>
          <p className="text-xs text-slate-500">
            Signed in as {user.email} ({user.role})
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Sign Out
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="RESOLVED">Resolved</option>
          <option value="CLOSED">Closed</option>
        </select>

        {user.role === "MANAGEMENT" && (
          <select
            aria-label="Filter by department"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All Departments</option>
            {DEPARTMENTS.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
        )}
      </div>

      {error && (
        <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <p className="mt-6 text-sm text-slate-500">Loading complaints...</p>
      ) : complaints.length === 0 ? (
        <p className="mt-6 text-sm text-slate-500">No complaints found for the selected filters.</p>
      ) : (
        <div className="mt-5 divide-y divide-slate-200">
          {complaints.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelectComplaint(c.id)}
              className="flex w-full flex-col gap-2 py-4 text-left transition hover:bg-stone-50 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-slate-700">{c.reference}</span>
                  <span className="text-xs text-slate-500">&bull; Room {c.roomNumber}</span>
                  {user.role === "MANAGEMENT" && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                      {c.departmentKey}
                    </span>
                  )}
                </div>
                <p className="mt-1 font-medium text-slate-900">{c.subject}</p>
                <p className="text-xs text-slate-500">
                  {c.guestName} &bull; {c.categoryLabel}
                </p>
              </div>
              <StatusBadge status={c.status} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
