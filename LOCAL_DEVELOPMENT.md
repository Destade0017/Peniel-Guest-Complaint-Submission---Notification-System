# Peniel Local Development Guide

The Peniel Guest Complaints & Feedback Management System runs as **two independent frontend portals** backed by **one shared Express + PostgreSQL API**.

## Predictable Local Ports

| Service | Directory | Local URL | Command |
|---|---|---|---|
| **Backend API** | `server/` | `http://localhost:5004` | `npm run dev:server` |
| **Guest Portal** | `frontend/guest/` | `http://localhost:5173` | `npm run dev:guest` |
| **Staff Portal** | `frontend/staff/` | `http://localhost:5175` | `npm run dev:staff` |

Run **both portals simultaneously** from the repository root:

```bash
npm run dev:portals
```

> **Note on CORS when running both portals locally:** Ensure `server/.env` includes:
> - `CLIENT_ORIGIN=http://localhost:5173` (Guest Portal + tracking links)
> - `STAFF_CLIENT_ORIGIN=http://localhost:5175` (Staff Portal CORS allowlist)

## Tests & Independent Production Builds

```bash
# Run portal tests
npm run test:guest      # Guest Portal (frontend/guest)
npm run test:staff      # Staff Portal (frontend/staff)
npm run test:portals    # Both portals sequentially

# Run backend tests (isolated peniel_complaints_test DB)
npm run test:server

# Build portals independently
npm run build:guest     # Outputs frontend/guest/dist
npm run build:staff     # Outputs frontend/staff/dist
npm run build:portals   # Builds both portals
```

## Legacy `client/` Directory (Temporary Baseline)

- `client/` is the **legacy combined frontend** retained temporarily as a migration reference.
- Do **not** launch `client/` for daily development; stop any old Vite process running in `client/` on port `5173` before running `npm run dev:guest`.
- **Safe retirement criteria for `client/`:**
  1. End-to-end dual-portal browser QA passes across `frontend/guest/` and `frontend/staff/`.
  2. Staging deployment verifies both independent Vercel projects (`frontend/guest` and `frontend/staff`) and dual-origin backend CORS (`CLIENT_ORIGIN` + `STAFF_CLIENT_ORIGIN`).
  3. Explicit user sign-off to retire `client/`.
