---
description: Design system governance for Peniel Guest and Staff portals under the Botanical Alabaster & Architectural Precision visual direction.
---

# Design System Governance — Botanical Alabaster & Architectural Precision

Applies to `frontend/shared/`, `frontend/guest/`, and `frontend/staff/`.

## 1. Visual Direction & Portal Differentiation
- **Shared Identity:** Both portals share the Peniel brand mark (`BrandLogo`), semantic design tokens (`frontend/shared/src/styles/tokens.css`), and core UI primitive APIs.
- **Guest Portal (`frontend/guest/`):** Warm editorial hospitality aesthetic — calm, unhurried, welcoming, with generous breathing room. Editorial serif display headings are permitted for Guest hero/section headings while body copy and controls remain crisp sans-serif.
- **Staff Portal (`frontend/staff/`):** Apple-inspired operational workspace with a left desktop sidebar (`lg+`) — disciplined information density, clear spatial hierarchy, and primarily sans-serif typography for fast scanning.
- **Brand Mark Integrity:** Never crop, recolour, or alter `peniel-logo.png`. Always frame `BrandLogo` on clean alabaster or elevated neutral surfaces with sufficient negative space.

## 2. Semantic Design Tokens (No Premature Hardcoding)
- All colours, surface elevations, borders, typography families, spacing rhythms, radii, shadows, and motion timings must live as semantic CSS custom properties in `frontend/shared/src/styles/tokens.css` (Tailwind CSS v4 `@theme` + `:root`).
- **Final Phase 1 tokens are not invented here:** Exact colour values will be established, contrast-verified, and approved in Phase 1 before page adoption.
- **Zero arbitrary hardcoded HEX colours** in feature components or pages. Existing legacy hardcoded hexes inside shared primitives (`Button.jsx`, `Badge.jsx`, `FeedbackStates.jsx`) must be migrated to semantic tokens in Phase 1 rather than duplicated.

## 3. Typography & Data Formatting
- Maintain strict hierarchy: display headings, section headings, body text, helper/caption copy, and tabular monospace (`.tabular-nums-mono`) for complaint/feedback references (`PEN-...`, `FB-...`), numeric counts, and timestamps.
- Never load excessive font weights; keep Google Fonts or font declarations minimal with `display=swap` and clean system fallbacks.

## 4. Surfaces, Forms, Spacing & Radii
- **Consistent form surfaces:** `Input`, `Textarea`, and `Select` in `frontend/shared/src/components/ui/FormField.jsx` must share unified surface fill, border weight, height rhythm, error states, and focus rings across both portals.
- **Controlled spacing & border radii:** Use consistent radius tiers (controls, cards, modals/drawers, pills) and rhythmic section spacing rather than ad-hoc arbitrary pixel values.
- **Restrained shadows & elevation:** Rely primarily on tonal surface layering and subtle hairline borders; reserve shadows for floating menus, drawers, modals, and toasts.
- **No gratuitous gradients or glassmorphism:** Avoid decorative background gradients, neon accents, or frosted glass over dense tables, forms, or body cards. Keep translucency strictly selective and backed by `@supports not (backdrop-filter)` and `prefers-reduced-transparency` fallbacks.

## 5. Motion, Icons & Component APIs
- **Native CSS transitions only:** No third-party animation library. Animate transform and opacity only; respect `prefers-reduced-motion`.
- **Inline SVG icons initially:** Do not add an icon package without explicit approval.
- **Stable primitive APIs:** Preserve existing exported prop contracts and accessible semantics in `frontend/shared/src/components/ui/*` (`Button`, `Input`, `Textarea`, `Select`, `Card*`, `Badge`, `Alert`, `Modal`, `ConfirmDialog`, `Drawer`, `Skeleton`, `TableSkeleton`, `EmptyState`, `Toast`) and `StatusBadge` so both portals and their 152 tests remain compatible.

## 6. Contrast Requirements
- Every text/background pair must meet WCAG 2.2 AA (`>= 4.5:1` for normal text, `>= 3:1` for large text and non-text UI boundaries/focus indicators). Never place white text on low-contrast light/muted accent fills.
