import { useEffect, useState } from "react";
import { lookupComplaintManual, trackComplaintByToken } from "../api/complaints.js";
import { StatusBadge } from "../components/StatusBadge.jsx";

export function GuestTrackingPage({ initialToken = "" }) {
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [complaint, setComplaint] = useState(null);
  const [loading, setLoading] = useState(Boolean(initialToken));
  const [error, setError] = useState("");

  useEffect(() => {
    if (!initialToken) return;
    // Strip token from URL bar to prevent leakage via browser history or Referer headers
    if (typeof window !== "undefined" && window.location.search.includes("token=")) {
      window.history.replaceState({}, "", "/track");
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    trackComplaintByToken(initialToken)
      .then((data) => {
        if (!cancelled) setComplaint(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Tracking link is invalid or has expired.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialToken]);

  async function handleLookup(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const data = await lookupComplaintManual(reference, email);
      setComplaint(data);
    } catch (err) {
      setComplaint(null);
      setError(err.message || "No complaint matched the provided reference and email.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="text-lg font-semibold text-slate-900">Track Your Complaint</h2>
        <p className="mt-1 text-sm text-slate-600">
          Enter your complaint reference number and the email address used when submitting.
        </p>

        <form onSubmit={handleLookup} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="track-ref" className="block text-xs font-medium text-slate-700">
              Reference Number
            </label>
            <input
              id="track-ref"
              type="text"
              required
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="PEN-20261214-XXXXXX"
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label htmlFor="track-email" className="block text-xs font-medium text-slate-700">
              Email Address
            </label>
            <input
              id="track-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {loading ? "Checking..." : "Check Status"}
            </button>
          </div>
        </form>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}
      </section>

      {complaint && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <p className="font-mono text-sm font-bold text-slate-900">{complaint.reference}</p>
              <h3 className="mt-1 text-lg font-semibold text-slate-900">{complaint.subject}</h3>
              <p className="text-xs text-slate-500">
                {complaint.categoryLabel} &bull; Submitted{" "}
                {new Date(complaint.createdAt).toLocaleString()}
              </p>
            </div>
            <StatusBadge status={complaint.status} />
          </div>

          {complaint.resolutionSummary && (
            <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-900">
                Resolution Summary
              </p>
              <p className="mt-1 text-sm text-emerald-950">{complaint.resolutionSummary}</p>
            </div>
          )}

          <div className="mt-6">
            <h4 className="text-sm font-semibold text-slate-900">Progress Updates</h4>
            {complaint.updates && complaint.updates.length > 0 ? (
              <ul className="mt-3 space-y-3">
                {complaint.updates.map((upd) => (
                  <li
                    key={upd.id}
                    className="rounded-xl border border-slate-200 bg-stone-50 p-3.5 text-sm"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{upd.authorLabel}</span>
                      <span>{new Date(upd.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="mt-1 text-slate-800">{upd.message}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                No progress updates have been posted yet. Our team has received your complaint.
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
