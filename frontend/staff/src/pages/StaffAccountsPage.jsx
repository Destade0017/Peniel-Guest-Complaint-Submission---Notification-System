import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../api/staffComplaints.js";
import {
  activateStaffAccount,
  createStaffAccount,
  deactivateStaffAccount,
  fetchStaffAccountDetail,
  fetchStaffAccounts,
  resetStaffAccountPassword,
  updateStaffAccount,
} from "../api/staffAccounts.js";
import { StaffAccountAdminActions } from "../components/staff/StaffAccountAdminActions.jsx";
import {
  CANONICAL_DEPARTMENT_OPTIONS,
  formatDepartmentLabel,
} from "./StaffDashboardPage.jsx";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Modal,
  Select,
  Skeleton,
  TableSkeleton,
} from "@shared/components/ui/index.js";

const ROLE_OPTIONS = Object.freeze([
  { value: "MANAGEMENT", label: "Management" },
  { value: "FRONT_DESK", label: "Front Desk" },
  { value: "DEPARTMENT", label: "Department" },
]);

const ROLE_BADGE_MAP = Object.freeze({
  MANAGEMENT: { label: "Management", tone: "amber" },
  FRONT_DESK: { label: "Front Desk", tone: "sage" },
  DEPARTMENT: { label: "Department", tone: "info" },
});

const PAGE_SIZE_OPTIONS = Object.freeze([10, 20, 50]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateTemporaryPassword(password) {
  if (!password) return "Temporary password is required.";
  if (password.length < 12) return "Password must be at least 12 characters.";
  if (password.length > 128) return "Password must be 128 characters or fewer.";
  if (!/[A-Z]/.test(password)) return "Password must include at least one uppercase letter.";
  if (!/[a-z]/.test(password)) return "Password must include at least one lowercase letter.";
  if (!/[0-9]/.test(password)) return "Password must include at least one number.";
  if (!/[^A-Za-z0-9]/.test(password)) {
    return "Password must include at least one special character.";
  }
  return "";
}

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatAccountDepartment(account) {
  if (account?.department?.name) return account.department.name;
  if (account?.departmentKey) return formatDepartmentLabel(account.departmentKey);
  return "—";
}

function RoleBadge({ role }) {
  const meta = ROLE_BADGE_MAP[role] || { label: role || "Staff", tone: "neutral" };
  return (
    <Badge tone={meta.tone} dot={false}>
      {meta.label}
    </Badge>
  );
}

export function StaffAccountsPage({
  token,
  user,
  selectedAccountId = "",
  onSelectAccount,
  onBackToDirectory,
  onLogout,
}) {
  const isManagement = user?.role === "MANAGEMENT";

  // Directory state
  const [accounts, setAccounts] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 0,
  });
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [successNotice, setSuccessNotice] = useState("");

  // Detail state
  const [accountDetail, setAccountDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailStatus, setDetailStatus] = useState(null);
  const [detailBusyAction, setDetailBusyAction] = useState("");
  const [detailActionError, setDetailActionError] = useState("");
  const [detailActionSuccess, setDetailActionSuccess] = useState("");
  const [detailFieldErrors, setDetailFieldErrors] = useState({});

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("DEPARTMENT");
  const [departmentKey, setDepartmentKey] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [createFieldErrors, setCreateFieldErrors] = useState({});
  const [createFormError, setCreateFormError] = useState("");
  const [creating, setCreating] = useState(false);

  const listReqIdRef = useRef(0);
  const listLoadingRef = useRef(false);
  const detailReqIdRef = useRef(0);
  const currentAccountIdRef = useRef(selectedAccountId);
  currentAccountIdRef.current = selectedAccountId;
  const detailMutationGenRef = useRef(0);
  const detailBusyRef = useRef("");
  const creatingRef = useRef(false);

  const loadDirectory = useCallback(async () => {
    if (!isManagement) return;
    const reqId = listReqIdRef.current + 1;
    listReqIdRef.current = reqId;
    listLoadingRef.current = true;
    setListLoading(true);
    setListError("");

    try {
      const { items, pagination: nextPagination } = await fetchStaffAccounts(token, {
        role: roleFilter || undefined,
        isActive: statusFilter === "" ? undefined : statusFilter,
        departmentKey: deptFilter || undefined,
        page,
        pageSize,
      });
      if (listReqIdRef.current !== reqId) return;
      setAccounts(items);
      setPagination(nextPagination);
    } catch (err) {
      if (listReqIdRef.current !== reqId) return;
      if (err instanceof ApiError && err.status === 401) {
        onLogout?.("Your session has expired. Please sign in again.");
        return;
      }
      setListError(err?.message || "Failed to load staff accounts.");
    } finally {
      if (listReqIdRef.current === reqId) {
        listLoadingRef.current = false;
        setListLoading(false);
      }
    }
  }, [isManagement, token, roleFilter, statusFilter, deptFilter, page, pageSize, onLogout]);

  const loadDetail = useCallback(async () => {
    if (!isManagement || !selectedAccountId) return;
    const reqId = detailReqIdRef.current + 1;
    detailReqIdRef.current = reqId;
    setDetailLoading(true);
    setDetailError("");
    setDetailStatus(null);

    try {
      const data = await fetchStaffAccountDetail(token, selectedAccountId);
      if (detailReqIdRef.current !== reqId) return;
      setAccountDetail(data);
    } catch (err) {
      if (detailReqIdRef.current !== reqId) return;
      if (err instanceof ApiError && err.status === 401) {
        onLogout?.("Your session has expired. Please sign in again.");
        return;
      }
      setAccountDetail(null);
      setDetailStatus(err instanceof ApiError ? err.status : null);
      setDetailError(err?.message || "Failed to load staff account.");
    } finally {
      if (detailReqIdRef.current === reqId) {
        setDetailLoading(false);
      }
    }
  }, [isManagement, token, selectedAccountId, onLogout]);

  useEffect(() => {
    if (!isManagement) return;
    // Reset detail mutation state & invalidate stale in-flight mutations on account switch
    detailMutationGenRef.current += 1;
    detailBusyRef.current = "";
    setDetailBusyAction("");
    setDetailActionError("");
    setDetailActionSuccess("");
    setDetailFieldErrors({});

    if (selectedAccountId) {
      loadDetail();
    } else {
      loadDirectory();
    }
  }, [isManagement, selectedAccountId, loadDirectory, loadDetail]);

  async function runAccountMutation(actionKey, fn, { successMessage } = {}) {
    if (detailBusyRef.current || !selectedAccountId) return { ok: false };

    const targetAccountId = selectedAccountId;
    const myGen = detailMutationGenRef.current + 1;
    detailMutationGenRef.current = myGen;
    const isCurrent = () =>
      currentAccountIdRef.current === targetAccountId &&
      detailMutationGenRef.current === myGen;

    detailBusyRef.current = actionKey;
    setDetailBusyAction(actionKey);
    setDetailActionError("");
    setDetailActionSuccess("");
    setDetailFieldErrors({});

    try {
      const updated = await fn();
      if (!isCurrent()) return { ok: false };
      if (updated && typeof updated === "object" && updated.id) {
        setAccountDetail(updated);
      }
      if (successMessage) setDetailActionSuccess(successMessage);
      return { ok: true, data: updated };
    } catch (err) {
      if (!isCurrent()) return { ok: false };
      if (err instanceof ApiError) {
        if (err.status === 401) {
          onLogout?.("Your session has expired. Please sign in again.");
          return { ok: false };
        }
        if (err.status === 400 && err.errors && typeof err.errors === "object") {
          setDetailFieldErrors(err.errors);
        }
        setDetailActionError(err.message || "Could not complete this action.");
      } else {
        setDetailActionError("We could not reach the server. Please try again.");
      }
      return { ok: false };
    } finally {
      if (isCurrent()) {
        detailBusyRef.current = "";
        setDetailBusyAction("");
      }
    }
  }

  if (!isManagement) {
    return (
      <section aria-label="Staff Accounts Access Restricted" className="space-y-4">
        <Alert tone="error" title="Management access required">
          Only Management accounts can view or administer staff accounts.
        </Alert>
      </section>
    );
  }

  function resetCreateForm() {
    setDisplayName("");
    setEmail("");
    setRole("DEPARTMENT");
    setDepartmentKey("");
    setTemporaryPassword("");
    setConfirmPassword("");
    setCreateFieldErrors({});
    setCreateFormError("");
  }

  function handleCloseCreateModal() {
    if (creatingRef.current) return;
    resetCreateForm();
    setCreateOpen(false);
  }

  async function handleCreateSubmit(event) {
    event.preventDefault();
    if (creatingRef.current) return;

    const trimmedName = displayName.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const errs = {};

    if (trimmedName.length < 2) {
      errs.displayName = "Display name must be at least 2 characters.";
    } else if (trimmedName.length > 100) {
      errs.displayName = "Display name must be 100 characters or fewer.";
    }

    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      errs.email = "Enter a valid email address.";
    }

    if (!["MANAGEMENT", "FRONT_DESK", "DEPARTMENT"].includes(role)) {
      errs.role = "Select a valid role.";
    }

    if (role === "DEPARTMENT" && !departmentKey) {
      errs.departmentKey = "Department is required for DEPARTMENT accounts.";
    }

    const pwErr = validateTemporaryPassword(temporaryPassword);
    if (pwErr) {
      errs.temporaryPassword = pwErr;
    }

    if (!confirmPassword) {
      errs.confirmPassword = "Please confirm the temporary password.";
    } else if (confirmPassword !== temporaryPassword) {
      errs.confirmPassword = "Temporary passwords do not match.";
    }

    if (Object.keys(errs).length > 0) {
      setCreateFieldErrors(errs);
      setCreateFormError("Please correct the highlighted fields.");
      return;
    }

    creatingRef.current = true;
    setCreating(true);
    setCreateFieldErrors({});
    setCreateFormError("");

    try {
      const created = await createStaffAccount(token, {
        displayName: trimmedName,
        email: trimmedEmail,
        role,
        departmentKey: role === "DEPARTMENT" ? departmentKey : undefined,
        temporaryPassword,
      });

      resetCreateForm();
      setCreateOpen(false);
      setSuccessNotice(
        `Staff account created for ${created.displayName} (${created.email}). They will be required to change their temporary password on first sign-in.`
      );
      await loadDirectory();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          resetCreateForm();
          setCreateOpen(false);
          onLogout?.("Your session has expired. Please sign in again.");
          return;
        }
        if (err.status === 409) {
          setCreateFieldErrors({ email: err.message || "A staff account with this email already exists." });
          setCreateFormError(err.message || "A staff account with this email already exists.");
        } else {
          setCreateFormError(err.message || "Could not create staff account.");
          if (err.errors && typeof err.errors === "object") {
            setCreateFieldErrors(err.errors);
          }
        }
      } else {
        setCreateFormError("We could not reach the server. Please try again.");
      }
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }

  // ─── ACCOUNT DETAIL VIEW (/staff/accounts/:id) ────────────────────────────
  if (selectedAccountId) {
    if (detailLoading) {
      return (
        <div aria-busy="true" aria-label="Loading staff account" className="space-y-6">
          <Card className="rounded-xl">
            <CardContent className="pt-6 space-y-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-7 w-1/2" />
              <Skeleton className="h-4 w-1/3" />
            </CardContent>
          </Card>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <Card className="rounded-xl">
                <CardContent className="pt-6 space-y-3">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-24 w-full" />
                </CardContent>
              </Card>
            </div>
            <div className="xl:col-span-5">
              <Card className="rounded-xl">
                <CardContent className="pt-6 space-y-3">
                  <Skeleton className="h-5 w-36" />
                  <Skeleton className="h-20 w-full" />
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      );
    }

    if (!accountDetail) {
      return (
        <div className="space-y-4">
          <Button variant="ghost" size="sm" onClick={onBackToDirectory} className="-ml-2">
            &larr; Back to Staff Accounts
          </Button>
          <Alert
            tone="error"
            title={detailStatus === 404 ? "Staff Account Not Found" : "Unable to Load Staff Account"}
            action={
              detailStatus !== 404 ? (
                <Button variant="secondary" size="sm" onClick={loadDetail}>
                  Retry
                </Button>
              ) : undefined
            }
          >
            {detailError || "Staff account not found."}
          </Alert>
        </div>
      );
    }

    return (
      <section aria-labelledby="staff-account-detail-heading" className="space-y-6">
        <div>
          <Button variant="ghost" size="sm" onClick={onBackToDirectory} className="-ml-2">
            &larr; Back to Staff Accounts
          </Button>
        </div>

        {detailActionSuccess && (
          <Alert
            tone="success"
            action={
              <Button variant="ghost" size="sm" onClick={() => setDetailActionSuccess("")}>
                Dismiss
              </Button>
            }
          >
            {detailActionSuccess}
          </Alert>
        )}

        {detailActionError && (
          <Alert tone="error" title="Account action could not be completed">
            {detailActionError}
          </Alert>
        )}

        <Card className="rounded-xl">
          <CardHeader className="border-b border-[var(--border-hairline)] pb-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <RoleBadge role={accountDetail.role} />
                  <Badge tone={accountDetail.isActive ? "success" : "neutral"}>
                    {accountDetail.isActive ? "Active" : "Inactive"}
                  </Badge>
                  {accountDetail.isLocked && <Badge tone="error">Temporarily Locked</Badge>}
                  {accountDetail.mustChangePassword && (
                    <Badge tone="warning">Password Change Required</Badge>
                  )}
                </div>
                <h1
                  id="staff-account-detail-heading"
                  className="mt-2.5 text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl"
                >
                  {accountDetail.displayName}
                </h1>
                <p className="mt-0.5 break-all text-[14px] text-[var(--text-secondary)]">
                  {accountDetail.email}
                </p>
              </div>
            </div>
          </CardHeader>
        </Card>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 xl:items-start">
          <div className="min-w-0 space-y-6 xl:col-span-7">
            <Card className="rounded-xl">
              <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
                <CardTitle>Account Overview</CardTitle>
                <CardDescription>
                  Account identity, role scope, and authentication lifecycle timestamps.
                </CardDescription>
              </CardHeader>

              <CardContent className="pt-5 space-y-5">
                <dl className="grid grid-cols-1 gap-4 text-[14px] sm:grid-cols-2">
                  <div>
                    <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                      Role
                    </dt>
                    <dd className="mt-1 font-medium text-[var(--text-primary)]">
                      {ROLE_BADGE_MAP[accountDetail.role]?.label || accountDetail.role}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                      Department
                    </dt>
                    <dd className="mt-1 font-medium text-[var(--text-primary)]">
                      {formatAccountDepartment(accountDetail)}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                      Account Status
                    </dt>
                    <dd className="mt-1 font-medium text-[var(--text-primary)]">
                      {accountDetail.isActive ? "Active" : "Inactive"}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                      Created
                    </dt>
                    <dd className="mt-1 font-medium text-[var(--text-primary)] tabular-nums">
                      {formatDateTime(accountDetail.createdAt)}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                      Last Sign-In
                    </dt>
                    <dd className="mt-1 font-medium text-[var(--text-primary)] tabular-nums">
                      {formatDateTime(accountDetail.lastLoginAt)}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                      Password Updated
                    </dt>
                    <dd className="mt-1 font-medium text-[var(--text-primary)] tabular-nums">
                      {formatDateTime(accountDetail.passwordChangedAt)}
                    </dd>
                  </div>

                  {accountDetail.deactivatedAt && (
                    <div>
                      <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                        Deactivated
                      </dt>
                      <dd className="mt-1 font-medium text-[var(--text-primary)] tabular-nums">
                        {formatDateTime(accountDetail.deactivatedAt)}
                      </dd>
                    </div>
                  )}
                </dl>

                <Alert tone="info" title="Shared staff account policy">
                  Role and department assignments are immutable after creation to preserve
                  operational and audit integrity.
                </Alert>
              </CardContent>
            </Card>
          </div>

          <div className="min-w-0 xl:col-span-5">
            <StaffAccountAdminActions
              key={`account-admin-${accountDetail.id}`}
              account={accountDetail}
              currentUserId={user?.id}
              busyAction={detailBusyAction}
              fieldErrors={detailFieldErrors}
              onUpdateDisplayName={(payload) =>
                runAccountMutation(
                  "update",
                  () => updateStaffAccount(token, selectedAccountId, payload),
                  { successMessage: "Staff account display name updated." }
                )
              }
              onDeactivate={() =>
                runAccountMutation(
                  "deactivate",
                  () => deactivateStaffAccount(token, selectedAccountId),
                  { successMessage: "Staff account deactivated and active sessions revoked." }
                )
              }
              onActivate={() =>
                runAccountMutation(
                  "activate",
                  () => activateStaffAccount(token, selectedAccountId),
                  { successMessage: "Staff account activated." }
                )
              }
              onResetPassword={(payload) =>
                runAccountMutation(
                  "reset-password",
                  () => resetStaffAccountPassword(token, selectedAccountId, payload),
                  {
                    successMessage:
                      "Temporary password updated. Active sessions revoked and password change required on next sign-in.",
                  }
                )
              }
            />
          </div>
        </div>
      </section>
    );
  }

  // ─── DIRECTORY VIEW (/staff/accounts) ────────────────────────────────────
  const hasActiveFilters = Boolean(roleFilter || statusFilter !== "" || deptFilter);
  const displayTotalPages = Math.max(1, pagination.totalPages || 1);
  const selectedRoleLabel =
    ROLE_OPTIONS.find((opt) => opt.value === roleFilter)?.label || roleFilter;
  const selectedStatusLabel =
    statusFilter === "true" ? "Active" : statusFilter === "false" ? "Inactive" : "";
  const selectedDeptLabel = deptFilter ? formatDepartmentLabel(deptFilter) : "";

  return (
    <section aria-labelledby="staff-accounts-heading" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--brand-brass-ink)] uppercase">
            Management Administration
          </p>
          <h1
            id="staff-accounts-heading"
            className="mt-1 text-2xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-[28px]"
          >
            Staff Accounts
          </h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            View shared Management, Front Desk, and Department staff accounts or provision new
            accounts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-end">
          {!listLoading && !listError && (
            <span className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] shadow-[var(--shadow-xs)] tabular-nums">
              {pagination.total} {pagination.total === 1 ? "account" : "accounts"}
            </span>
          )}
          <Button
            variant="primary"
            onClick={() => {
              resetCreateForm();
              setCreateOpen(true);
            }}
          >
            Create Staff Account
          </Button>
        </div>
      </div>

      {successNotice && (
        <Alert
          tone="success"
          action={
            <Button variant="ghost" size="sm" onClick={() => setSuccessNotice("")}>
              Dismiss
            </Button>
          }
        >
          {successNotice}
        </Alert>
      )}

      <Card className="rounded-xl" role="region" aria-label="Filter staff accounts">
        <CardContent className="pt-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_150px_auto] lg:items-end">
            <Select
              id="accounts-role-filter"
              label="Role"
              aria-label="Filter by role"
              value={roleFilter}
              disabled={listLoading}
              onChange={(e) => {
                if (listLoadingRef.current) return;
                setRoleFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Roles</option>
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>

            <Select
              id="accounts-status-filter"
              label="Status"
              aria-label="Filter by status"
              value={statusFilter}
              disabled={listLoading}
              onChange={(e) => {
                if (listLoadingRef.current) return;
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </Select>

            <Select
              id="accounts-department-filter"
              label="Department"
              aria-label="Filter by department"
              value={deptFilter}
              disabled={listLoading}
              onChange={(e) => {
                if (listLoadingRef.current) return;
                setDeptFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Departments</option>
              {CANONICAL_DEPARTMENT_OPTIONS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </Select>

            <Select
              id="accounts-page-size"
              label="Rows per page"
              aria-label="Accounts per page"
              value={String(pageSize)}
              disabled={listLoading}
              onChange={(e) => {
                if (listLoadingRef.current) return;
                const parsed = Number(e.target.value);
                if (!PAGE_SIZE_OPTIONS.includes(parsed)) return;
                setPageSize(parsed);
                setPage(1);
              }}
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={String(size)}>
                  {size} per page
                </option>
              ))}
            </Select>

            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={listLoading}
                  onClick={() => {
                    if (listLoadingRef.current) return;
                    setRoleFilter("");
                    setStatusFilter("");
                    setDeptFilter("");
                    setPage(1);
                  }}
                >
                  Clear Filters
                </Button>
              )}
              <Button variant="secondary" size="sm" disabled={listLoading} onClick={loadDirectory}>
                Refresh
              </Button>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-3 text-xs text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-tertiary)]">Active filters:</span>
              {roleFilter && (
                <span className="inline-flex items-center rounded-md border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)] px-2 py-0.5 font-medium text-[var(--brand-pine)]">
                  Role: {selectedRoleLabel}
                </span>
              )}
              {selectedStatusLabel && (
                <span className="inline-flex items-center rounded-md border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)] px-2 py-0.5 font-medium text-[var(--brand-pine)]">
                  Status: {selectedStatusLabel}
                </span>
              )}
              {deptFilter && (
                <span className="inline-flex items-center rounded-md border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)] px-2 py-0.5 font-medium text-[var(--brand-pine)]">
                  Department: {selectedDeptLabel}
                </span>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {listError && (
        <Alert
          tone="error"
          title="Unable to load staff accounts"
          action={
            <Button variant="secondary" size="sm" disabled={listLoading} onClick={loadDirectory}>
              Retry
            </Button>
          }
        >
          {listError}
        </Alert>
      )}

      {listLoading ? (
        <TableSkeleton rows={5} columns={5} />
      ) : accounts.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)]">
          <EmptyState
            title="No staff accounts found"
            description={
              hasActiveFilters
                ? "No staff accounts match the selected filters."
                : "Create a shared Management, Front Desk, or Department staff account to get started."
            }
            action={
              hasActiveFilters ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setRoleFilter("");
                    setStatusFilter("");
                    setDeptFilter("");
                    setPage(1);
                  }}
                >
                  Clear Filters
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    resetCreateForm();
                    setCreateOpen(true);
                  }}
                >
                  Create Staff Account
                </Button>
              )
            }
          />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Desktop table */}
          <div className="hidden md:block overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)]">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">Staff accounts directory</caption>
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  <th scope="col" className="px-5 py-3.5">
                    Account
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Role
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Department
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right">
                    Created
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-[14px]">
                {accounts.map((acc) => (
                  <tr
                    key={acc.id}
                    className={`group border-l-[3px] transition-colors duration-150 hover:bg-[var(--bg-subtle)]/60 ${
                      acc.isActive
                        ? "border-l-[var(--brand-pine)]"
                        : "border-l-[var(--border-strong)] bg-[var(--bg-subtle)]/25"
                    }`}
                  >
                    <td className="px-5 py-4 align-top">
                      <button
                        type="button"
                        onClick={() => onSelectAccount?.(acc.id)}
                        className="block w-full rounded-md text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2"
                      >
                        <p className="font-medium text-[var(--text-primary)] group-hover:text-[var(--brand-pine)] transition-colors">
                          {acc.displayName}
                        </p>
                        <p className="mt-0.5 break-all text-xs text-[var(--text-secondary)]">
                          {acc.email}
                        </p>
                      </button>
                    </td>
                    <td className="px-4 py-4 align-top">
                      <RoleBadge role={acc.role} />
                    </td>
                    <td className="px-4 py-4 align-top text-[13px] text-[var(--text-secondary)]">
                      {formatAccountDepartment(acc)}
                    </td>
                    <td className="px-4 py-4 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={acc.isActive ? "success" : "neutral"}>
                          {acc.isActive ? "Active" : "Inactive"}
                        </Badge>
                        {acc.mustChangePassword && (
                          <Badge tone="warning" dot={false}>
                            Temp Password
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-4 align-top text-right whitespace-nowrap text-xs text-[var(--text-secondary)] tabular-nums">
                      <span className="inline-flex items-center justify-end gap-1.5">
                        <span>{formatDate(acc.createdAt)}</span>
                        <svg
                          viewBox="0 0 20 20"
                          fill="currentColor"
                          aria-hidden="true"
                          className="h-3.5 w-3.5 text-[var(--text-tertiary)] opacity-50 transition-all group-hover:translate-x-0.5 group-hover:text-[var(--brand-pine)] group-hover:opacity-100"
                        >
                          <path
                            fillRule="evenodd"
                            d="M7.22 4.22a.75.75 0 0 1 1.06 0l5.25 5.25a.75.75 0 0 1 0 1.06l-5.25 5.25a.75.75 0 1 1-1.06-1.06L11.94 10 7.22 5.28a.75.75 0 0 1 0-1.06Z"
                            clipRule="evenodd"
                          />
                        </svg>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {accounts.map((acc) => (
              <button
                key={acc.id}
                type="button"
                onClick={() => onSelectAccount?.(acc.id)}
                className={`block w-full rounded-xl border border-[var(--border-hairline)] border-l-[3px] p-4 text-left shadow-[var(--shadow-xs)] transition-colors hover:bg-[var(--bg-subtle)]/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2 cursor-pointer ${
                  acc.isActive
                    ? "border-l-[var(--brand-pine)] bg-[var(--bg-elevated)]"
                    : "border-l-[var(--border-strong)] bg-[var(--bg-subtle)]/35"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--text-primary)]">{acc.displayName}</p>
                    <p className="mt-0.5 break-all text-xs text-[var(--text-secondary)]">
                      {acc.email}
                    </p>
                  </div>
                  <Badge tone={acc.isActive ? "success" : "neutral"}>
                    {acc.isActive ? "Active" : "Inactive"}
                  </Badge>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2.5 text-xs text-[var(--text-tertiary)]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <RoleBadge role={acc.role} />
                    {acc.departmentKey && (
                      <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/80 px-2 py-0.5 font-medium text-[var(--text-secondary)]">
                        {formatAccountDepartment(acc)}
                      </span>
                    )}
                    {acc.mustChangePassword && (
                      <Badge tone="warning" dot={false}>
                        Temp Password
                      </Badge>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <span>{formatDate(acc.createdAt)}</span>
                    <svg
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      aria-hidden="true"
                      className="h-3.5 w-3.5 text-[var(--text-tertiary)]"
                    >
                      <path
                        fillRule="evenodd"
                        d="M7.22 4.22a.75.75 0 0 1 1.06 0l5.25 5.25a.75.75 0 0 1 0 1.06l-5.25 5.25a.75.75 0 1 1-1.06-1.06L11.94 10 7.22 5.28a.75.75 0 0 1 0-1.06Z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </span>
                </div>
              </button>
            ))}
          </div>

          {/* Server-driven pagination */}
          <nav
            aria-label="Staff accounts pagination"
            className="flex flex-col gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-5 py-3.5 shadow-[var(--shadow-xs)] sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
              Page {pagination.page} of {displayTotalPages} ({pagination.total} total)
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={listLoading || pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={listLoading || pagination.page >= displayTotalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </nav>
        </div>
      )}

      {/* Create Staff Account Modal */}
      <Modal
        open={createOpen}
        onClose={handleCloseCreateModal}
        title="Create Staff Account"
        description="Provision a shared Management, Front Desk, or Department account. New accounts must change their temporary password on first sign-in."
        footer={
          <>
            <Button variant="secondary" onClick={handleCloseCreateModal} disabled={creating}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="create-staff-account-form"
              variant="primary"
              loading={creating}
              disabled={creating}
            >
              {creating ? "Creating..." : "Create Account"}
            </Button>
          </>
        }
      >
        <form id="create-staff-account-form" onSubmit={handleCreateSubmit} noValidate className="space-y-4">
          {createFormError && <Alert tone="error">{createFormError}</Alert>}

          <Alert tone="info">
            Role and department cannot be changed after creation. Share the temporary password
            securely; the user will be forced to set a new password upon first sign-in.
          </Alert>

          <Input
            id="new-account-display-name"
            label="Display Name"
            required
            value={displayName}
            disabled={creating}
            error={createFieldErrors.displayName}
            placeholder="e.g. Housekeeping Desk"
            onChange={(e) => {
              setDisplayName(e.target.value);
              setCreateFieldErrors((prev) => ({ ...prev, displayName: undefined }));
              setCreateFormError("");
            }}
          />

          <Input
            id="new-account-email"
            type="email"
            label="Email Address"
            required
            value={email}
            disabled={creating}
            error={createFieldErrors.email}
            placeholder="housekeeping@peniel.example"
            onChange={(e) => {
              setEmail(e.target.value);
              setCreateFieldErrors((prev) => ({ ...prev, email: undefined }));
              setCreateFormError("");
            }}
          />

          <Select
            id="new-account-role"
            label="Account Role"
            required
            value={role}
            disabled={creating}
            error={createFieldErrors.role}
            onChange={(e) => {
              const nextRole = e.target.value;
              setRole(nextRole);
              if (nextRole !== "DEPARTMENT") {
                setDepartmentKey("");
              }
              setCreateFieldErrors((prev) => ({
                ...prev,
                role: undefined,
                departmentKey: undefined,
              }));
              setCreateFormError("");
            }}
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>

          {role === "DEPARTMENT" && (
            <Select
              id="new-account-department"
              label="Assigned Department"
              required
              value={departmentKey}
              disabled={creating}
              error={createFieldErrors.departmentKey}
              onChange={(e) => {
                setDepartmentKey(e.target.value);
                setCreateFieldErrors((prev) => ({ ...prev, departmentKey: undefined }));
                setCreateFormError("");
              }}
            >
              <option value="">Select department...</option>
              {CANONICAL_DEPARTMENT_OPTIONS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </Select>
          )}

          <Input
            id="new-account-temp-password"
            type="password"
            label="Temporary Password"
            autoComplete="new-password"
            required
            value={temporaryPassword}
            disabled={creating}
            hint="Minimum 12 characters with uppercase, lowercase, number, and special character."
            error={createFieldErrors.temporaryPassword}
            onChange={(e) => {
              setTemporaryPassword(e.target.value);
              setCreateFieldErrors((prev) => ({ ...prev, temporaryPassword: undefined }));
              setCreateFormError("");
            }}
          />

          <Input
            id="new-account-confirm-password"
            type="password"
            label="Confirm Temporary Password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            disabled={creating}
            error={createFieldErrors.confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              setCreateFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
              setCreateFormError("");
            }}
          />
        </form>
      </Modal>
    </section>
  );
}
