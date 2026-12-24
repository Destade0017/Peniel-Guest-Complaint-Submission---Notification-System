import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  acknowledgeStaffComplaintEscalation,
  addStaffProgressUpdate,
  approveStaffComplaintResolution,
  assignStaffComplaint,
  dismissStaffAwaitingCommunication,
  escalateStaffComplaint,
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
import { ComplaintWorkflowActions } from "../components/complaints/ComplaintWorkflowActions.jsx";
import { ComplaintMessagesWorkspace } from "../components/complaints/ComplaintMessagesWorkspace.jsx";
import { ComplaintEscalationPanel } from "../components/complaints/ComplaintEscalationPanel.jsx";
import { ComplaintTrackingControls } from "../components/complaints/ComplaintTrackingControls.jsx";
import { ComplaintTimelinePanel } from "../components/complaints/ComplaintTimelinePanel.jsx";
import { Alert, Button, Card, CardContent, Skeleton } from "@shared/components/ui/index.js";

export function StaffComplaintDetailPage({ token, user, complaintId, onBack, onLogout }) {
  const [complaint, setComplaint] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadStatus, setLoadStatus] = useState(null);

  const [busyAction, setBusyAction] = useState("");
  const [actionError, setActionError] = useState("");
  const [isConflictError, setIsConflictError] = useState(false);
  const [actionSuccess, setActionSuccess] = useState("");
  const [refreshWarning, setRefreshWarning] = useState("");
  const [actionFieldErrors, setActionFieldErrors] = useState({});
  const [noteFieldErrors, setNoteFieldErrors] = useState({});
  const [commFieldErrors, setCommFieldErrors] = useState({});
  const [escalationFieldErrors, setEscalationFieldErrors] = useState({});

  const currentComplaintIdRef = useRef(complaintId);
  currentComplaintIdRef.current = complaintId;
  const mutationGenRef = useRef(0);
  const busyActionRef = useRef("");
  const activeFetchIdRef = useRef(0);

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
    // Invalidate any in-flight mutation from a previously viewed complaint
    mutationGenRef.current += 1;
    busyActionRef.current = "";
    setBusyAction("");
    setActionError("");
    setActionSuccess("");
    setRefreshWarning("");
    setActionFieldErrors({});
    setNoteFieldErrors({});
    setCommFieldErrors({});
    setEscalationFieldErrors({});
    setIsConflictError(false);
    loadComplaint();
  }, [loadComplaint]);

  async function runMutation(
    actionKey,
    fn,
    { successMessage, target = "workflow", refetchAfter = false, extractDetail } = {}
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
    setActionSuccess("");
    setRefreshWarning("");
    setIsConflictError(false);
    setActionFieldErrors({});
    setNoteFieldErrors({});
    setCommFieldErrors({});
    setEscalationFieldErrors({});

    try {
      const result = await fn();
      if (!isCurrent()) return { ok: false };

      const resolvedSuccessMessage =
        typeof successMessage === "function" ? successMessage(result) : successMessage;

      if (refetchAfter) {
        try {
          const refreshed = await fetchStaffComplaintDetail(token, targetComplaintId);
          if (!isCurrent()) return { ok: false };
          setComplaint(refreshed);
          if (resolvedSuccessMessage) setActionSuccess(resolvedSuccessMessage);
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
      if (resolvedSuccessMessage) setActionSuccess(resolvedSuccessMessage);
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
        }
        if (err.status === 400 && err.errors && typeof err.errors === "object") {
          hasFieldErrors = true;
          if (target === "note") {
            setNoteFieldErrors(err.errors);
          } else if (target === "guest-comm") {
            setCommFieldErrors(err.errors);
          } else if (target === "escalation") {
            setEscalationFieldErrors(err.errors);
          } else {
            setActionFieldErrors(err.errors);
          }
        }
        setActionError(err.message || "Could not complete this action.");
      } else {
        setActionError("We could not reach the server. Please try again.");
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
      <div aria-busy="true" aria-label="Loading complaint details" className="space-y-6">
        <Card className="rounded-xl">
          <CardContent className="pt-6 space-y-3">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </CardContent>
        </Card>
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="space-y-6 xl:col-span-7">
            <Card className="rounded-xl">
              <CardContent className="pt-6 space-y-3">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-24 w-full" />
              </CardContent>
            </Card>
            <Card className="rounded-xl">
              <CardContent className="pt-6 space-y-3">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-20 w-full" />
              </CardContent>
            </Card>
          </div>
          <div className="space-y-6 xl:col-span-5">
            <Card className="rounded-xl">
              <CardContent className="pt-6 space-y-3">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-28 w-full" />
              </CardContent>
            </Card>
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

  return (
    <div className="space-y-6 pb-24">
      <ComplaintDetailHeader complaint={complaint} userRole={user?.role} onBack={onBack} />

      {actionSuccess && (
        <Alert
          tone="success"
          action={
            <Button variant="ghost" size="sm" onClick={() => setActionSuccess("")}>
              Dismiss
            </Button>
          }
        >
          {actionSuccess}
        </Alert>
      )}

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

      <div className="xl:flow-root" data-testid="complaint-detail-layout">
        {/* 1. Complaint Summary & Description */}
        <div className="min-w-0 mb-6 xl:float-left xl:w-[calc(58.333333%-12px)]">
          <ComplaintOverviewCard complaint={complaint} userRole={user?.role} />
        </div>

        {/* 2. Primary Workflow & Secondary Administrative Controls */}
        <div className="min-w-0 mb-6 space-y-6 xl:mb-0 xl:float-right xl:w-[calc(41.666667%-12px)]">
          <ComplaintWorkflowActions
            key={`workflow-${complaint.id}`}
            complaint={complaint}
            userRole={user?.role}
            busyAction={busyAction}
            actionFieldErrors={actionFieldErrors}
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

          {hasSecondaryControls && (
            <>
              <ComplaintEscalationPanel
                key={`escalation-${complaint.id}`}
                complaint={complaint}
                userRole={user?.role}
                busyAction={busyAction}
                escalationFieldErrors={escalationFieldErrors}
                onEscalate={(payload) =>
                  runMutation("escalate", () => escalateStaffComplaint(token, activeComplaintId, payload), {
                    successMessage: "Complaint formally escalated.",
                    target: "escalation",
                  })
                }
                onAcknowledgeEscalation={() =>
                  runMutation(
                    "acknowledge-escalation",
                    () => acknowledgeStaffComplaintEscalation(token, activeComplaintId),
                    {
                      successMessage: "Formal escalation acknowledged.",
                      target: "escalation",
                    }
                  )
                }
                onRequestManagementAttention={(payload) =>
                  runMutation(
                    "request-attention",
                    () => requestStaffManagementAttention(token, activeComplaintId, payload),
                    {
                      successMessage: (result) =>
                        result?.duplicate
                          ? "Management attention request was already recorded."
                          : "Management attention requested.",
                      target: "escalation",
                      extractDetail: (result) => result?.complaint || null,
                    }
                  )
                }
              />

              {user?.role === "MANAGEMENT" && (
                <ComplaintTrackingControls
                  key={`tracking-controls-${complaint.id}`}
                  complaint={complaint}
                  userRole={user?.role}
                  busyAction={busyAction}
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
              )}
            </>
          )}
        </div>

        {/* 3. Activity History */}
        <div className="min-w-0 xl:float-left xl:clear-left xl:w-[calc(58.333333%-12px)]">
          <ComplaintTimelinePanel
            key={`timeline-${complaint.id}`}
            complaint={complaint}
            userRole={user?.role}
            busyAction={busyAction}
            noteFieldErrors={noteFieldErrors}
            onAddUpdate={(payload) =>
              runMutation("add-update", () => addStaffProgressUpdate(token, activeComplaintId, payload), {
                successMessage: "Guest-visible update posted.",
                target: "note",
                refetchAfter: true,
              })
            }
          />
        </div>
      </div>

      <ComplaintMessagesWorkspace
        key={`messages-${complaint.id}`}
        token={token}
        complaint={complaint}
        userRole={user?.role}
        busyAction={busyAction}
        commFieldErrors={commFieldErrors}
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
    </div>
  );
}
