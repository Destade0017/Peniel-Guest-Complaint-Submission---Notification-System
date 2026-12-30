import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  addStaffProgressUpdate,
  approveStaffComplaintResolution,
  assignStaffComplaint,
  dismissStaffAwaitingCommunication,
  fetchStaffComplaintDetail,
  reassignStaffComplaint,
  regenerateStaffComplaintTrackingToken,
  rejectStaffComplaint,
  requestStaffManagementAttention,
  returnStaffComplaintResolution,
  revokeStaffComplaintTrackingToken,
  sendStaffGuestCommunication,
  startStaffComplaintWork,
  submitStaffComplaintResolution,
  updateStaffComplaintStatus,
} from "../api/staffComplaints.js";
import { ComplaintDetailHeader } from "../components/complaints/ComplaintDetailHeader.jsx";
import { ComplaintOverviewCard } from "../components/complaints/ComplaintOverviewCard.jsx";
import { ComplaintCaseInspector } from "../components/complaints/ComplaintCaseInspector.jsx";
import { ComplaintWorkflowActions } from "../components/complaints/ComplaintWorkflowActions.jsx";
import { ComplaintMessagesWorkspace } from "../components/complaints/ComplaintMessagesWorkspace.jsx";
import {
  ManagementAttentionPanel,
  hasManagementAttentionRequests,
} from "../components/complaints/ManagementAttentionPanel.jsx";
import { ComplaintTrackingControls } from "../components/complaints/ComplaintTrackingControls.jsx";
import { ComplaintTimelinePanel } from "../components/complaints/ComplaintTimelinePanel.jsx";
import { useToast } from "../components/toast/index.js";
import { formatDepartmentLabel } from "./StaffDashboardPage.jsx";
import { Alert, Button, Card, CardContent, Drawer, Skeleton } from "@shared/components/ui/index.js";

function useComplaintViewportMode() {
  const computeMode = () => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return "desktop";
    }
    if (window.matchMedia("(max-width: 767px)").matches) {
      return "mobile";
    }
    if (window.matchMedia("(min-width: 768px) and (max-width: 1023px)").matches) {
      return "tablet";
    }
    return "desktop";
  };

  const [mode, setMode] = useState(computeMode);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    const mobileMq = window.matchMedia("(max-width: 767px)");
    const tabletMq = window.matchMedia("(min-width: 768px) and (max-width: 1023px)");
    const sync = () => setMode(computeMode());
    sync();

    if (typeof mobileMq.addEventListener === "function") {
      mobileMq.addEventListener("change", sync);
      tabletMq.addEventListener("change", sync);
      return () => {
        mobileMq.removeEventListener("change", sync);
        tabletMq.removeEventListener("change", sync);
      };
    }
    mobileMq.addListener?.(sync);
    tabletMq.addListener?.(sync);
    return () => {
      mobileMq.removeListener?.(sync);
      tabletMq.removeListener?.(sync);
    };
  }, []);

  return mode;
}

function getMobileStickyAction(complaint, userRole) {
  if (!complaint) return null;
  const status = complaint.status;

  if (userRole === "MANAGEMENT") {
    if (status === "SUBMITTED") return { label: "Review Complaint", kind: "tab" };
    if (status === "ASSIGNED" || status === "IN_PROGRESS") {
      const hasExistingResolutions =
        Array.isArray(complaint.resolutions) && complaint.resolutions.length > 0;
      return hasExistingResolutions ? null : { label: "Reassign Case", kind: "tab" };
    }
    if (status === "RESOLUTION_SUBMITTED") return { label: "Review Resolution", kind: "tab" };
    if (status === "RESOLVED") {
      const isLegacyEligible =
        (complaint.assignments || []).length === 0 && (complaint.resolutions || []).length === 0;
      return isLegacyEligible ? { label: "Close Legacy Case", kind: "tab" } : null;
    }
    return null;
  }

  if (userRole === "DEPARTMENT") {
    if (status === "ASSIGNED") return { label: "Start Work", kind: "start-work" };
    if (status === "IN_PROGRESS") return { label: "Submit Resolution", kind: "tab" };
    return null;
  }

  return null;
}

function formatShortDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function StaffComplaintDetailPage({ token, user, complaintId, onBack, onLogout }) {
  const toast = useToast();
  const viewportMode = useComplaintViewportMode();
  const [complaint, setComplaint] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadStatus, setLoadStatus] = useState(null);

  const [inspectorDrawerOpen, setInspectorDrawerOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState("details");

  const [busyAction, setBusyAction] = useState("");
  const [actionError, setActionError] = useState("");
  const [isConflictError, setIsConflictError] = useState(false);
  const [refreshWarning, setRefreshWarning] = useState("");
  const [actionFieldErrors, setActionFieldErrors] = useState({});
  const [noteFieldErrors, setNoteFieldErrors] = useState({});
  const [commFieldErrors, setCommFieldErrors] = useState({});
  const [attentionFieldErrors, setAttentionFieldErrors] = useState({});

  const currentComplaintIdRef = useRef(complaintId);
  currentComplaintIdRef.current = complaintId;
  const mutationGenRef = useRef(0);
  const busyActionRef = useRef("");
  const activeFetchIdRef = useRef(0);
  const mobileWorkflowRef = useRef(null);

  const loadComplaint = useCallback(async () => {
    const targetComplaintId = complaintId;
    const reqId = activeFetchIdRef.current + 1;
    activeFetchIdRef.current = reqId;
    setLoading(true);
    setComplaint((prev) => (prev?.id === targetComplaintId ? prev : null));
    setLoadError("");
    setLoadStatus(null);
    setIsConflictError(false);
    setRefreshWarning("");

    try {
      const data = await fetchStaffComplaintDetail(token, targetComplaintId);
      if (
        activeFetchIdRef.current !== reqId ||
        currentComplaintIdRef.current !== targetComplaintId
      ) {
        return;
      }
      if (data?.id && data.id !== targetComplaintId) {
        setComplaint(null);
        setLoadStatus(null);
        setLoadError("Received mismatched complaint details. Please try again.");
        return;
      }
      setComplaint(data);
    } catch (err) {
      if (
        activeFetchIdRef.current !== reqId ||
        currentComplaintIdRef.current !== targetComplaintId
      ) {
        return;
      }
      if (err instanceof ApiError && err.status === 401) {
        onLogout?.("Your session has expired. Please sign in again.");
        return;
      }
      setComplaint(null);
      setLoadStatus(err instanceof ApiError ? err.status : null);
      setLoadError(err?.message || "Failed to load complaint details.");
    } finally {
      if (
        activeFetchIdRef.current === reqId &&
        currentComplaintIdRef.current === targetComplaintId
      ) {
        setLoading(false);
      }
    }
  }, [token, complaintId, onLogout]);

  useEffect(() => {
    mutationGenRef.current += 1;
    busyActionRef.current = "";
    setInspectorDrawerOpen(false);
    setMobileTab("details");
    setBusyAction("");
    setActionError("");
    setRefreshWarning("");
    setActionFieldErrors({});
    setNoteFieldErrors({});
    setCommFieldErrors({});
    setAttentionFieldErrors({});
    setIsConflictError(false);
    loadComplaint();
  }, [loadComplaint]);

  useEffect(() => {
    if (viewportMode !== "tablet" && inspectorDrawerOpen) {
      setInspectorDrawerOpen(false);
    }
  }, [viewportMode, inspectorDrawerOpen]);

  async function runMutation(
    actionKey,
    fn,
    {
      successMessage,
      successVariant = "success",
      target = "workflow",
      refetchAfter = false,
      extractDetail,
    } = {}
  ) {
    if (busyActionRef.current) return { ok: false };

    const targetComplaintId = complaintId;
    if (!complaint || complaint.id !== targetComplaintId) return { ok: false };

    const myGen = mutationGenRef.current + 1;
    mutationGenRef.current = myGen;
    const isCurrent = () =>
      currentComplaintIdRef.current === targetComplaintId && mutationGenRef.current === myGen;

    busyActionRef.current = actionKey;
    setBusyAction(actionKey);
    setActionError("");
    setRefreshWarning("");
    setIsConflictError(false);
    setActionFieldErrors({});
    setNoteFieldErrors({});
    setCommFieldErrors({});
    setAttentionFieldErrors({});

    try {
      const result = await fn();
      if (!isCurrent()) return { ok: false };

      const resolvedSuccessMessage =
        typeof successMessage === "function" ? successMessage(result) : successMessage;
      const resolvedVariant =
        typeof successVariant === "function" ? successVariant(result) : successVariant;

      if (refetchAfter) {
        try {
          const refreshed = await fetchStaffComplaintDetail(token, targetComplaintId);
          if (!isCurrent()) return { ok: false };
          setComplaint(refreshed);
          if (resolvedSuccessMessage) {
            toast.add({ variant: resolvedVariant, message: resolvedSuccessMessage });
          }
        } catch (refetchErr) {
          if (!isCurrent()) return { ok: false };
          if (refetchErr instanceof ApiError && refetchErr.status === 401) {
            onLogout?.("Your session has expired. Please sign in again.");
            return { ok: false };
          }
          setRefreshWarning("Saved, but could not refresh timeline.");
        }
        return { ok: true, data: result };
      }

      const nextDetail =
        typeof extractDetail === "function"
          ? extractDetail(result)
          : result && typeof result === "object" && result.id
            ? result
            : null;

      if (nextDetail) {
        if (!nextDetail.id || nextDetail.id === targetComplaintId) {
          setComplaint(nextDetail);
        }
      } else {
        const refreshed = await fetchStaffComplaintDetail(token, targetComplaintId);
        if (!isCurrent()) return { ok: false };
        if (!refreshed?.id || refreshed.id === targetComplaintId) {
          setComplaint(refreshed);
        }
      }
      if (resolvedSuccessMessage) {
        toast.add({ variant: resolvedVariant, message: resolvedSuccessMessage });
      }
      return { ok: true, data: result };
    } catch (err) {
      if (!isCurrent()) return { ok: false, hasFieldErrors: false };
      let hasFieldErrors = false;
      if (err instanceof ApiError) {
        if (err.status === 401) {
          onLogout?.("Your session has expired. Please sign in again.");
          return { ok: false, hasFieldErrors: false };
        }
        if (err.status === 409) {
          setIsConflictError(true);
          setActionError(err.message || "Could not complete this action.");
          return { ok: false, hasFieldErrors: false };
        }
        if (err.status === 400 && err.errors && typeof err.errors === "object") {
          hasFieldErrors = true;
          if (target === "note") {
            setNoteFieldErrors(err.errors);
          } else if (target === "guest-comm") {
            setCommFieldErrors(err.errors);
          } else if (target === "attention") {
            setAttentionFieldErrors(err.errors);
          } else {
            setActionFieldErrors(err.errors);
          }
          return { ok: false, hasFieldErrors: true };
        }
        toast.error(err.message || "Could not complete this action.", {
          title: "Action Could Not Be Completed",
        });
      } else {
        toast.error("We could not reach the server. Please try again.", {
          title: "Action Could Not Be Completed",
        });
      }
      return { ok: false, hasFieldErrors };
    } finally {
      if (isCurrent()) {
        busyActionRef.current = "";
        setBusyAction("");
      }
    }
  }

  const isMismatchedComplaint = Boolean(complaint && complaint.id !== complaintId);

  if (loading || isMismatchedComplaint) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading complaint details"
        className="overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
      >
        <div className="border-b border-[var(--border-hairline)] px-5 py-3.5">
          <Skeleton className="h-5 w-52" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] lg:divide-x lg:divide-[var(--border-hairline)]">
          <div className="p-6 space-y-4">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-24 w-full" />
          </div>
          <div className="p-5 space-y-3 bg-[var(--bg-subtle)]/40">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        </div>
      </div>
    );
  }

  if (!complaint) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
          &larr; Back to Complaints
        </Button>
        <Alert
          tone="error"
          title={loadStatus === 404 ? "Complaint Not Found" : "Unable to Load Complaint"}
          action={
            loadStatus !== 404 ? (
              <Button variant="secondary" size="sm" onClick={loadComplaint}>
                Retry
              </Button>
            ) : undefined
          }
        >
          {loadError || "Complaint not found."}
        </Alert>
      </div>
    );
  }

  const activeComplaintId = complaint.id;
  const hasSecondaryControls = user?.role === "MANAGEMENT" || user?.role === "FRONT_DESK";
  const isFullReadRole = hasSecondaryControls;
  const isAnonymised = Boolean(isFullReadRole && complaint.anonymisedAt);
  const mobileStickyAction =
    viewportMode === "mobile" ? getMobileStickyAction(complaint, user?.role) : null;
  const hasMobileStickyBar = Boolean(mobileStickyAction);

  const workflowActionsNode = (
    <ComplaintWorkflowActions
      key={`workflow-${complaint.id}`}
      complaint={complaint}
      userRole={user?.role}
      busyAction={busyAction}
      actionFieldErrors={actionFieldErrors}
      embedded
      onAssign={(payload) =>
        runMutation("assign", () => assignStaffComplaint(token, activeComplaintId, payload), {
          successMessage: "Complaint assigned to department.",
        })
      }
      onReassign={(payload) =>
        runMutation("reassign", () => reassignStaffComplaint(token, activeComplaintId, payload), {
          successMessage: "Complaint reassigned to new department.",
        })
      }
      onReject={(payload) =>
        runMutation("reject", () => rejectStaffComplaint(token, activeComplaintId, payload), {
          successMessage: "Complaint has been rejected.",
        })
      }
      onStartWork={() =>
        runMutation("start-work", () => startStaffComplaintWork(token, activeComplaintId), {
          successMessage: "Work started. Complaint is now In Progress.",
        })
      }
      onSubmitResolution={(payload) =>
        runMutation(
          "submit-resolution",
          () => submitStaffComplaintResolution(token, activeComplaintId, payload),
          {
            successMessage: "Resolution submitted for Management review.",
          }
        )
      }
      onApproveResolution={(payload) =>
        runMutation(
          "approve",
          () => approveStaffComplaintResolution(token, activeComplaintId, payload),
          {
            successMessage: "Resolution approved and complaint closed.",
          }
        )
      }
      onReturnResolution={(payload) =>
        runMutation(
          "return",
          () => returnStaffComplaintResolution(token, activeComplaintId, payload),
          {
            successMessage: "Resolution returned to the assigned department for revision.",
          }
        )
      }
      onCloseLegacyResolved={(payload) =>
        runMutation(
          "legacy-close",
          () =>
            updateStaffComplaintStatus(token, activeComplaintId, {
              status: "CLOSED",
              ...(payload?.note ? { note: payload.note } : {}),
            }),
          {
            successMessage: "Historical legacy complaint closed.",
          }
        )
      }
    />
  );

  const showAttentionPanel =
    user?.role === "FRONT_DESK" ||
    (user?.role === "MANAGEMENT" && hasManagementAttentionRequests(complaint));

  const attentionNode = showAttentionPanel ? (
    <ManagementAttentionPanel
      key={`attention-${complaint.id}`}
      complaint={complaint}
      userRole={user?.role}
      busyAction={busyAction}
      attentionFieldErrors={attentionFieldErrors}
      embedded
      onRequestManagementAttention={(payload) =>
        runMutation(
          "request-attention",
          () => requestStaffManagementAttention(token, activeComplaintId, payload),
          {
            successMessage: (result) =>
              result?.duplicate
                ? "Management attention request was already recorded."
                : "Management attention requested.",
            successVariant: (result) => (result?.duplicate ? "info" : "success"),
            target: "attention",
            extractDetail: (result) => result?.complaint || null,
          }
        )
      }
    />
  ) : null;

  const trackingControlsNode =
    user?.role === "MANAGEMENT" ? (
      <ComplaintTrackingControls
        key={`tracking-controls-${complaint.id}`}
        complaint={complaint}
        userRole={user?.role}
        busyAction={busyAction}
        embedded
        onRevokeTrackingToken={() =>
          runMutation(
            "revoke-token",
            () => revokeStaffComplaintTrackingToken(token, activeComplaintId),
            {
              successMessage: "Guest tracking link revoked.",
              refetchAfter: true,
            }
          )
        }
        onRegenerateTrackingToken={() =>
          runMutation(
            "regenerate-token",
            () => regenerateStaffComplaintTrackingToken(token, activeComplaintId),
            {
              successMessage: "New guest tracking link generated.",
              refetchAfter: true,
            }
          )
        }
      />
    ) : null;

  const timelineNode = (
    <ComplaintTimelinePanel
      key={`timeline-${complaint.id}`}
      complaint={complaint}
      userRole={user?.role}
      busyAction={busyAction}
      noteFieldErrors={noteFieldErrors}
      embedded
      onAddUpdate={(payload) =>
        runMutation("add-update", () => addStaffProgressUpdate(token, activeComplaintId, payload), {
          successMessage: "Guest-visible update posted.",
          target: "note",
          refetchAfter: true,
        })
      }
    />
  );

  const renderCommunicationsNode = ({
    visible = true,
    autoActivateOnVisible = false,
    standalone = false,
  } = {}) => (
    <ComplaintMessagesWorkspace
      key={`messages-${complaint.id}`}
      token={token}
      complaint={complaint}
      userRole={user?.role}
      busyAction={busyAction}
      commFieldErrors={commFieldErrors}
      visible={visible}
      autoActivateOnVisible={autoActivateOnVisible}
      standalone={standalone}
      onLogout={onLogout}
      onSendGuestCommunication={
        user?.role === "MANAGEMENT" || user?.role === "FRONT_DESK"
          ? (payload) =>
              runMutation(
                "send-guest-comm",
                () => sendStaffGuestCommunication(token, activeComplaintId, payload),
                {
                  successMessage: (result) =>
                    result?.duplicate
                      ? "Guest communication was already queued for this request."
                      : "Guest communication queued for email delivery.",
                  successVariant: (result) => (result?.duplicate ? "info" : "success"),
                  target: "guest-comm",
                  refetchAfter: true,
                }
              )
          : undefined
      }
      onDismissAwaitingCommunication={
        user?.role === "MANAGEMENT" || user?.role === "FRONT_DESK"
          ? () =>
              runMutation(
                "dismiss-awaiting",
                () => dismissStaffAwaitingCommunication(token, activeComplaintId),
                {
                  successMessage: "Awaiting guest communication reminder dismissed.",
                }
              )
          : undefined
      }
    />
  );

  const alertsNode = (refreshWarning || actionError) && (
    <div className="space-y-2.5 border-b border-[var(--border-hairline)] px-4 py-3 sm:px-6">
      {refreshWarning && (
        <Alert
          tone="warning"
          action={
            <Button variant="secondary" size="sm" onClick={loadComplaint}>
              Refresh Complaint
            </Button>
          }
        >
          {refreshWarning}
        </Alert>
      )}
      {actionError && (
        <Alert
          tone="error"
          title={isConflictError ? "Complaint Updated Elsewhere" : "Action Could Not Be Completed"}
          action={
            isConflictError ? (
              <Button variant="secondary" size="sm" onClick={loadComplaint}>
                Refresh Complaint
              </Button>
            ) : undefined
          }
        >
          {actionError}
        </Alert>
      )}
    </div>
  );

  return (
    <div className={hasMobileStickyBar ? "pb-32 sm:pb-12" : "pb-20 sm:pb-10"}>
      <div className="overflow-x-clip rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
        <ComplaintDetailHeader
          complaint={complaint}
          userRole={user?.role}
          onBack={onBack}
          viewportMode={viewportMode}
          inspectorOpen={inspectorDrawerOpen}
          onOpenInspector={() => setInspectorDrawerOpen(true)}
        />

        {alertsNode}

        {/* ─── DESKTOP (D4): Borderless 2-column workspace + Right Inspector ─── */}
        {viewportMode === "desktop" && (
          <div
            data-testid="complaint-detail-layout"
            className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_310px] xl:grid-cols-[minmax(0,1fr)_350px] lg:divide-x lg:divide-[var(--border-hairline)]"
          >
            {/* Left / Main Narrative, Inline Communications & Activity History */}
            <div className="min-w-0 space-y-6 p-5 sm:p-6 lg:p-7">
              <ComplaintOverviewCard complaint={complaint} userRole={user?.role} />
              {renderCommunicationsNode({ visible: true, autoActivateOnVisible: false })}
              {timelineNode}
            </div>

            {/* Right Inspector */}
            <aside
              aria-label="Case Inspector"
              className="min-w-0 divide-y divide-[var(--border-hairline)] bg-[var(--bg-subtle)]/35"
            >
              <ComplaintCaseInspector complaint={complaint} userRole={user?.role} />

              <div className="px-5 py-4">{workflowActionsNode}</div>

              {attentionNode && <div className="px-5 py-4">{attentionNode}</div>}

              {trackingControlsNode && <div className="px-5 py-4">{trackingControlsNode}</div>}
            </aside>
          </div>
        )}

        {/* ─── TABLET (D6): Single-column canvas + Inline Communications + Slide-over Case Details Drawer ─── */}
        {viewportMode === "tablet" && (
          <div data-testid="complaint-detail-layout" className="space-y-6 p-5 sm:p-6">
            <ComplaintOverviewCard complaint={complaint} userRole={user?.role} />

            {renderCommunicationsNode({ visible: true, autoActivateOnVisible: false })}

            <div className="border-t border-[var(--border-hairline)] pt-5">
              {workflowActionsNode}
            </div>

            {timelineNode}

            <Drawer
              open={inspectorDrawerOpen}
              onClose={() => setInspectorDrawerOpen(false)}
              title="Case Details"
              description={complaint.reference}
              widthClass="max-w-sm"
            >
              <div className="-mx-5 -my-4 divide-y divide-[var(--border-hairline)]">
                <ComplaintCaseInspector complaint={complaint} userRole={user?.role} />
                {attentionNode && <div className="px-5 py-4">{attentionNode}</div>}
                {trackingControlsNode && <div className="px-5 py-4">{trackingControlsNode}</div>}
              </div>
            </Drawer>
          </div>
        )}

        {/* ─── MOBILE (D7): Compact header, Details | Messages | Activity tabs, sticky action bar ─── */}
        {viewportMode === "mobile" && (
          <div data-testid="complaint-detail-layout">
            <div className="border-b border-[var(--border-hairline)] px-3.5 pb-2.5 pt-3 space-y-2">
              <h1 className="text-[17px] font-semibold leading-snug tracking-[-0.02em] text-[var(--text-primary)] break-words">
                {complaint.subject}
              </h1>
              <p className="text-[12px] text-[var(--text-tertiary)] break-words">
                {isAnonymised ? "Anonymised Guest" : complaint.guestName || "Guest"}
                {!isAnonymised && complaint.roomNumber ? ` · Room ${complaint.roomNumber}` : ""}
                {` · ${formatDepartmentLabel(complaint.departmentKey)}`}
                {complaint.createdAt ? ` · ${formatShortDateTime(complaint.createdAt)}` : ""}
              </p>

              <div
                role="tablist"
                aria-label="Complaint detail sections"
                className="grid grid-cols-3 gap-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1"
              >
                {[
                  { id: "details", label: "Details" },
                  { id: "messages", label: "Messages" },
                  { id: "activity", label: "Activity" },
                ].map((tab) => {
                  const selected = mobileTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setMobileTab(tab.id)}
                      className={[
                        "min-h-9 rounded-[8px] px-2 py-1 text-[12.5px] font-medium transition-colors duration-[var(--duration-fast)] cursor-pointer",
                        selected
                          ? "bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                      ].join(" ")}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {mobileTab === "details" && (
              <div className="divide-y divide-[var(--border-hairline)]">
                <div className="px-3.5 py-3.5">
                  <ComplaintOverviewCard
                    complaint={complaint}
                    userRole={user?.role}
                    hideHeading
                  />
                </div>
                <div ref={mobileWorkflowRef} className="px-3.5 py-3.5">
                  {workflowActionsNode}
                </div>
                <ComplaintCaseInspector complaint={complaint} userRole={user?.role} />
                {attentionNode && <div className="px-3.5 py-3.5">{attentionNode}</div>}
                {trackingControlsNode && <div className="px-3.5 py-3.5">{trackingControlsNode}</div>}
              </div>
            )}

            <div hidden={mobileTab !== "messages"} className="px-3.5 py-3.5">
              {renderCommunicationsNode({
                visible: mobileTab === "messages",
                autoActivateOnVisible: true,
                standalone: true,
              })}
            </div>

            {mobileTab === "activity" && (
              <div className="px-3.5 pb-4">{timelineNode}</div>
            )}
          </div>
        )}
      </div>

      {/* Mobile role-permitted sticky primary action bar (D7) */}
      {mobileStickyAction && (
        <div
          aria-label="Primary complaint action"
          className="fixed inset-x-0 bottom-16 z-20 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2.5 sm:bottom-0"
        >
          <Button
            type="button"
            variant="primary"
            className="w-full"
            disabled={Boolean(busyAction)}
            loading={mobileStickyAction.kind === "start-work" && busyAction === "start-work"}
            onClick={() => {
              if (mobileStickyAction.kind === "start-work") {
                runMutation("start-work", () => startStaffComplaintWork(token, activeComplaintId), {
                  successMessage: "Work started. Complaint is now In Progress.",
                });
              } else {
                setMobileTab("details");
                window.setTimeout(() => {
                  mobileWorkflowRef.current?.scrollIntoView?.({
                    behavior: "smooth",
                    block: "center",
                  });
                }, 0);
              }
            }}
          >
            {mobileStickyAction.label}
          </Button>
        </div>
      )}
    </div>
  );
}
