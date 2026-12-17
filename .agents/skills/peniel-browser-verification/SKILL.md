---
name: peniel-browser-verification
description: >-
  Use this skill to visually and functionally verify the independent Peniel Guest Portal
  (frontend/guest) and Staff Portal (frontend/staff) in a real Chromium browser across
  desktop (1440px), tablet (768px), and mobile (390px/320px) viewports, capture screenshots,
  check console/network errors and keyboard accessibility, and compare redesigned screens
  against Phase 0A baselines.
---

# Peniel Frontend Browser Verification

Run real-browser verification against the two independent Peniel portals without risking real email delivery or polluting development/staging databases.

## 1. Local Ports & Safe Startup

### Standard local development ports
- **Backend API (`server/`):** `http://localhost:5004` (`npm run dev:server`)
- **Guest Portal (`frontend/guest/`):** `http://localhost:5173` (`npm run dev:guest` — `--strictPort`)
- **Staff Portal (`frontend/staff/`):** `http://localhost:5175` (`npm run dev:staff` — `--strictPort`)

### Isolated QA stack (recommended for automated verification)
Never send QA traffic to a backend configured with a live `RESEND_API_KEY` or non-test database. Start an isolated stack on separate ports:

```bash
# Terminal 1 — Isolated Backend (test DB, zero real emails)
cd server && NODE_ENV=development PORT=5005 \
  CLIENT_ORIGIN="http://localhost:5176" \
  STAFF_CLIENT_ORIGIN="http://localhost:5177" \
  DATABASE_URL="postgresql://aj@localhost:5435/peniel_complaints_test?schema=public" \
  JWT_SECRET="qa-isolated-jwt-secret-minimum-32-chars-ok" \
  RESEND_API_KEY="" \
  EMAIL_FROM="Peniel QA <qa@peniel.example>" \
  MANAGEMENT_CC_EMAILS="qa.management@peniel.example" \
  RATE_LIMIT_MAX_REQUESTS=500 \
  node src/server.js

# Terminal 2 — Isolated Guest Portal
cd frontend/guest && VITE_API_BASE_URL="http://localhost:5005" npx vite --port 5176 --strictPort

# Terminal 3 — Isolated Staff Portal
cd frontend/staff && VITE_API_BASE_URL="http://localhost:5005" npx vite --port 5177 --strictPort
```

Confirm backend startup logs `◇ injected env (0) from .env` so no live email key is loaded.

## 2. Browser Automation Setup (`agent-browser`)

Set a dedicated session name and Chromium executable path:

```bash
export AGENT_BROWSER_EXECUTABLE_PATH="/Users/aj/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
export AGENT_BROWSER_SESSION="peniel-verify"
```

Always wrap `agent-browser eval` snippets in an IIFE `(() => { ... })()` to avoid shared top-level `const` collisions across evaluations.

## 3. Multi-Viewport & Overflow Inspection

Inspect every target route at **Desktop (`1440×900`)**, **Tablet (`768×1024`)**, **Mobile (`390×844`)**, and **Narrow Mobile (`320×568`)**:

- **Guest Portal routes:** `/`, `/track`, `/feedback`
- **Staff Portal routes:** `/login`, `/change-password`, `/`, `/complaints/:id`, `/feedback`, `/feedback/:id`, `/accounts`, `/notifications`

For each route × viewport:

```bash
agent-browser set viewport 1440 900
agent-browser open "<URL>"
agent-browser wait --load networkidle
agent-browser eval '(() => {
  const imgs = Array.from(document.querySelectorAll("img"));
  return {
    innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    overflowX: document.documentElement.scrollWidth > window.innerWidth,
    brokenImages: imgs.filter(i => !i.complete || i.naturalWidth === 0).length
  };
})()'
```

Verify `overflowX === false` and `brokenImages === 0` at every width (including `320px`).

## 4. Console Errors & Failed Network Requests

- Check console and uncaught runtime errors after navigating all routes:
  ```bash
  agent-browser errors
  ```
- Verify expected API calls return `2xx` (and intentional negative checks return expected `400`/`401`/`403`/`404`/`409`) using `agent-browser network requests` or page-level assertions. Confirm zero unexpected `5xx` or CORS failures.

## 5. Keyboard & Focus Verification

- Tab through navigation links, form inputs, submit buttons, dropdown menus, and confirmation dialogs using `agent-browser press Tab`, `Shift+Tab`, `Enter`, and `Escape`.
- Confirm visible focus rings, working `Escape` dismissal on overlays/menus, and focus restoration to the triggering button when a modal/drawer closes.

## 6. Screenshots & Phase 0A Baseline Comparison

- Capture screenshots at `1440×900`, `768×1024`, and `390×844`:
  ```bash
  agent-browser screenshot "<output-dir>/<portal>-<route>-<width>.png"
  ```
- Open captured PNGs directly (`read_file`) to visually inspect typography, contrast, spacing, logo framing, and alignment.
- Compare against the Phase 0A Before-Redesign baseline screenshots documented in `phase0a_frontend_design_audit.md` (Section 14) to verify visual improvements and confirm zero layout regressions.

## 7. Teardown

Always close the browser session and stop temporary QA daemons when finished:

```bash
agent-browser close || true
```
