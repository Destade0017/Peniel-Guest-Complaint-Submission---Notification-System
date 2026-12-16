import { useEffect, useState } from "react";
import {
  ApiError,
  addStaffProgressUpdate,
  fetchStaffComplaintDetail,
  updateStaffComplaintStatus,
} from "../api/complaints.js";
import { StatusBadge } from "../components/StatusBadge.jsx";

export function StaffComplaintDetailPage({ token, user, complaintId, onBack, onLogout }) {
  const [complaint, setComplaint] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updateMsg, setUpdateMsg] = useState("");
  const [resolutionSummary, setResolutionSummary] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    fetchStaffComplaintDetail(token, complaintId)
      .then((data) => {
        if (!cancelled) setComplaint(data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          onLogout?.("Your session has expired. Please sign in again.");
          return;
        }
        setComplaint(null);
        setError(err.message || "Failed to load complaint.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, complaintId, onLogout]);

  async function handleStatusTransition(nextStatus) {
    setSubmitting(true);
    setError("");
    try {
      const updated = await updateStaffComplaintStatus(token, complaintId, {
        status: nextStatus,
        ...(nextStatus === "RESOLVED" ? { resolutionSummary } : {}),
      });
      setComplaint(updated);
      if (nextStatus === "RESOLVED") setResolutionSummary("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout?.("Your session has expired. Please sign in again.");
        return;
      }
      setError(err.message || "Could not update status.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddUpdate(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await addStaffProgressUpdate(token, complaintId, updateMsg);
      const refreshed = await fetchStaffComplaintDetail(token, complaintId);
      setComplaint(refreshed);
      setUpdateMsg("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout?.("Your session has expired. Please sign in again.");
        return;
      }
      setError(err.message || "Could not add progress update.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-slate-500">Loading complaint details...</p>;
  }

  if (!complaint) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
        >
          &larr; Back to dashboard
        </button>
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          {error || "Complaint not found."}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="text-sm font-medium text-slate-700 hover:text-slate-900"
      >
        &larr; Back to dashboard
      </button>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <p className="font-mono text-sm font-bold text-slate-900">{complaint.reference}</p>
            <h2 className="mt-1 text-xl font-semibold text-slate-900">{complaint.subject}</h2>
            <p className="mt-1 text-xs text-slate-500">
              {complaint.categoryLabel} &bull; Department: {complaint.departmentKey}
            </p>
          </div>
          <StatusBadge status={complaint.status} />
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-500">Guest Name</dt>
            <dd className="font-medium text-slate-900">{complaint.guestName}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Room / Apartment</dt>
            <dd className="font-medium text-slate-900">{complaint.roomNumber}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Phone</dt>
            <dd className="font-medium text-slate-900">{complaint.phone}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Email</dt>
            <dd className="font-medium text-slate-900">{complaint.email}</dd>
          </div>
        </dl>

        <div className="mt-5 rounded-xl border border-slate-200 bg-stone-50 p-4 text-sm text-slate-800">
          {complaint.description}
        </div>

        {complaint.status === "SUBMITTED" && (
          <div className="mt-6">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleStatusTransition("IN_PROGRESS")}
              className="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              Mark In Progress
            </button>
          </div>
        )}

        {complaint.status === "IN_PROGRESS" && (
          <div className="mt-6 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <label htmlFor="resolution-summary" className="block text-sm font-medium text-emerald-950">
              Resolution Summary (sent to guest)
            </label>
            <textarea
              id="resolution-summary"
              rows={3}
              value={resolutionSummary}
              onChange={(e) => setResolutionSummary(e.target.value)}
              placeholder="Describe how the issue was resolved..."
              className="block w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm"
            />
            <button
              type="button"
              disabled={submitting || resolutionSummary.trim().length < 5}
              onClick={() => handleStatusTransition("RESOLVED")}
              className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              Mark Resolved
            </button>
          </div>
        )}

        {complaint.status === "RESOLVED" && user.role === "MANAGEMENT" && (
          <div className="mt-6">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleStatusTransition("CLOSED")}
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              Close Complaint (Management)
            </button>
          </div>
        )}
      </section>

      {complaint.status !== "CLOSED" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h3 className="text-base font-semibold text-slate-900">Add Guest-Facing Progress Update</h3>
          <form onSubmit={handleAddUpdate} className="mt-3 space-y-3">
            <textarea
              rows={3}
              required
              minLength={5}
              value={updateMsg}
              onChange={(e) => setUpdateMsg(e.target.value)}
              placeholder="e.g. Our maintenance team has inspected the issue and ordered a replacement part."
              className="block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <button
              type="submit"
              disabled={submitting || updateMsg.trim().length < 5}
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              Post Update & Notify Guest
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
