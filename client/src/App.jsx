import { useCallback, useEffect, useState } from "react";
import { fetchComplaintCategories } from "./api/complaints.js";
import { ComplaintForm } from "./components/ComplaintForm.jsx";
import { ConfirmationCard } from "./components/ConfirmationCard.jsx";

export default function App() {
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState("");
  const [submittedReference, setSubmittedReference] = useState("");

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

  return (
    <div className="min-h-screen bg-stone-50 px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-2xl">
        <header className="mb-8 text-center">
          <p className="text-xs font-semibold tracking-[0.2em] text-amber-700 uppercase">
            Peniel Serviced Apartments
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Guest Complaint Submission
          </h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Let us know if anything during your stay needs attention. Your report goes
            directly to the responsible department and management.
          </p>
        </header>

        <main>
          {submittedReference ? (
            <ConfirmationCard
              reference={submittedReference}
              onSubmitAnother={() => setSubmittedReference("")}
            />
          ) : (
            <ComplaintForm
              categories={categories}
              categoriesLoading={categoriesLoading}
              categoriesError={categoriesError}
              onRetryCategories={loadCategories}
              onSuccess={(ref) => setSubmittedReference(ref)}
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
