---
name: peniel-frontend-quality-audit
description: >-
  Use this skill to perform pre-implementation quality audits and post-implementation
  regression checks on the Peniel Guest Portal (frontend/guest), Staff Portal (frontend/staff),
  and shared foundation (frontend/shared) before and after any redesign phase.
---

# Peniel Frontend Quality & Regression Audit

Run this structured checklist before starting a redesign phase (pre-implementation gate) and after completing changes (post-implementation regression gate).

## 1. Pre-Implementation Audit

Before modifying any frontend file:
1. **Confirm scope boundaries:** Verify the task touches only the approved frontend directories (`frontend/shared/`, `frontend/guest/`, `frontend/staff/`). Confirm `server/`, Prisma schemas/migrations, and legacy `client/` are untouched.
2. **Confirm zero unapproved dependencies:** Verify no `package.json` or `package-lock.json` edits are planned without explicit approval.
3. **Review affected governance rules:**
   - `.agents/rules/design-system-governance.md` (tokens, typography, form consistency, no hardcoded hexes)
   - `.agents/rules/complaint-ui-security.md` (RBAC, PII isolation, internal vs. guest separation, idempotency, confirmations)
   - `.agents/rules/accessibility-responsive.md` (WCAG 2.2 AA, keyboard/focus, `320px` overflow, `200%` zoom)
4. **Inspect existing tests** covering every file you plan to touch so semantic roles, accessible labels, and prop APIs are preserved.

## 2. Automated Test & Build Regression Gate

Run all portal tests and independent production builds from the repository root:

```bash
npm run test:portals
npm run build:portals
```

Expected baseline minimums (must never decrease):
- `frontend/guest`: `6/6` test files, `>= 44` tests passing; Vite build succeeds cleanly.
- `frontend/staff`: `14/14` test files, `>= 108` tests passing; Vite build succeeds cleanly.
- If any shared API transport or CORS/integration assumption was touched, also run `npm run test:server` (`42/42` files, `>= 228` tests passing).

## 3. Portal & Production Bundle Isolation Audit

After `npm run build:portals`, verify zero cross-portal leakage in the compiled JS bundles:

```bash
# Must output 0
grep -Eoi "peniel_staff_token|/api/v1/staff|/api/v1/auth/login|StaffLoginPage|StaffDashboardPage|StaffAccountsPage|StaffNotificationsPage|StaffPortalHeader" frontend/guest/dist/assets/*.js | wc -l

# Must output 0
grep -Eoi "GuestComplaintPage|GuestTrackingPage|GuestFeedbackPage|GuestPortalHeader|/api/v1/complaints/track|/api/v1/complaints/lookup|/api/v1/feedback[\"']" frontend/staff/dist/assets/*.js | wc -l
```

## 4. Token Hygiene & Hardcoded Colour Check

Verify feature components and pages do not introduce arbitrary hardcoded hex colours:

```bash
grep -rnE "#[0-9a-fA-F]{3,8}" frontend/guest/src frontend/staff/src --exclude-dir=tests || true
```

Any remaining hex values must be justified or migrated to semantic CSS variables in `frontend/shared/src/styles/tokens.css`.

## 5. Security, Privacy & Accessibility Spot-Check

Confirm no visual refactor weakened:
- Guest `?token=` immediate URL cleanup and zero Web Storage persistence.
- `DEPARTMENT` exclusion of guest email/phone, Guest Communication, Tracking Controls, and Anonymisation.
- `FRONT_DESK` exclusion of Management-only actions and `/accounts` + `/notifications`.
- `MANAGEMENT` inability to self-propose departmental resolutions.
- `ConfirmDialog` confirmations on Reject, Token Revoke/Regenerate, PII Anonymisation, Account Deactivation, and Password Reset.
- WCAG 2.2 AA contrast (`>= 4.5:1` text, `>= 3:1` UI components), visible labels, focus-visible rings, and reduced-motion fallbacks.

## 6. Cleanliness & Browser Sign-Off

1. Run `git status --short` to confirm `server/`, `client/`, and `package.json`/`package-lock.json` were not unintentionally modified.
2. Run the `peniel-browser-verification` skill on affected routes at `1440px`, `768px`, `390px`, and `320px` and compare screenshots against Phase 0A baselines.
3. Report exact test counts, build output sizes, bundle isolation counts (`0` / `0`), visual findings, and any remaining risks.
