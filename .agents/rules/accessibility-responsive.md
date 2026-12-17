---
description: WCAG 2.2 AA accessibility and responsive layout governance for Peniel Guest and Staff portals.
---

# Accessibility & Responsive Governance

Applies to `frontend/shared/`, `frontend/guest/`, and `frontend/staff/`.

## 1. Accessibility Standard (WCAG 2.2 AA)
- **Target:** WCAG 2.2 Level AA across all Guest and Staff routes, forms, tables, dialogs, and navigation controls.
- **Contrast:** Maintain `>= 4.5:1` for normal text and `>= 3:1` for large text (`>= 18pt` / `14pt bold`), icons carrying meaning, input borders, and focus indicators.
- **Visible Form Labels:** Every input, select, and textarea must have a permanently visible `<label htmlFor="...">`. Never use placeholder text as a substitute for a label. Preserve `aria-invalid`, `aria-describedby` (linking errors and hints), and `role="alert"` on inline validation messages.
- **Semantic HTML & Landmarks:** Use one top-level `<header>` banner per page, a single `<main>`, `<nav aria-label="...">`, proper heading hierarchy (`h1 -> h2 -> h3` without skipped levels), `<button type="button|submit">` for actions, and `<section>` / `role="region"` with accessible names for grouped stats or operational panels.
- **Accessible Names:** Every icon-only button, close button, star rating button, menu toggle, and dialog must have a clear, descriptive accessible name (`aria-label` or `aria-labelledby`).

## 2. Keyboard Navigation & Focus Management
- Every interactive control must be reachable and operable via keyboard (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`).
- Maintain a clearly visible `:focus-visible` ring across all interactive elements; never remove outlines without a high-contrast replacement.
- Overlays (`Modal`, `ConfirmDialog`, `Drawer`) and collapsible menus/sidebars must trap focus while open (for modals/drawers), close on `Escape`, lock background body scroll safely via reference counting, and restore focus to the exact triggering element upon close.
- Validation scroll targets must account for sticky headers (`scroll-padding-top`) so focused error fields are never hidden beneath navigation bars.

## 3. Motion & Transparency Preferences
- Respect `@media (prefers-reduced-motion: reduce)`: disable or simplify keyframe animations and spinners to brief opacity fades or static indicators.
- Respect `@media (prefers-reduced-transparency: reduce)` and `@supports not (backdrop-filter: blur(1px))`: fall back to solid, high-contrast surfaces.

## 4. Responsive Layout & Zoom Requirements
- **Zero horizontal overflow down to `320px`:** Verify `document.documentElement.scrollWidth <= window.innerWidth` at `320px`, `360px`, `390px`, `768px`, `1024px`, and `1440px`.
- **200% browser zoom:** Layouts must remain readable, unclipped, and functional without overlapping text or lost controls at 200% zoom.
- **Touch targets:** Interactive controls on mobile must maintain comfortable touch targets (minimum `36px–44px` height, `min-h-9` / `min-h-10` / `min-h-11`), and mobile inputs must stay `>= 16px` (`text-base`) to prevent iOS Safari auto-zoom.
- **Responsive tables & cards:** Wide data tables (Complaints, Feedback, Accounts, Notifications) must render clean stacked mobile cards below their desktop table breakpoint and never force page-level horizontal scrolling.
- **Clean breakpoint transitions:** Staff Portal navigation (sidebar or header) must never truncate brand text or wrap nav items awkwardly at tablet (`768px`) width; use a mobile/tablet drawer below `lg` (`1024px`) and the left desktop sidebar at `lg+`.
