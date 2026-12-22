# MediFlow Optional Backend API

Zero-dependency Node.js REST API (`backend/server.mjs`) that provides real password hashing, HTTP-only session cookies, server-side role-based access control (RBAC), server-computed consultation/medication pricing, atomic JSON persistence, and append-only JSONL audit logging.

> **Default mode:** The GitHub Pages deployment stays in browser-local `localStorage` demo mode so it runs without hosting infrastructure. This backend is an optional local/reference server and integration boundary paired with [`js/api-client.js`](../js/api-client.js).

## Quick Start

Requires **Node.js 20+** (zero `npm install` needed):

```bash
# Option A: generate a random one-time password for local staff accounts
node backend/server.mjs

# Option B: supply your own local development password (8+ characters)
MEDIFLOW_DEMO_PASS="ChangeMe123!" node backend/server.mjs
```

On first launch with no existing database file, four staff accounts are seeded:

| Role | Email |
| :--- | :--- |
| Reception | `reception@mediflow.local` |
| Doctor | `doctor@mediflow.local` |
| Pharmacy | `pharmacy@mediflow.local` |
| Billing | `billing@mediflow.local` |

Patients self-register via `POST /api/auth/register` (public registration is locked to the `patient` role).

## Environment Variables

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORT` | `8787` | TCP port (binds to `127.0.0.1`) |
| `MEDIFLOW_DATA_FILE` | `backend/data/mediflow-db.json` | Atomic JSON persistence path |
| `ALLOWED_ORIGINS` | `http://localhost:8000,...` | Comma-separated CORS/CSRF origin allowlist |
| `MEDIFLOW_DEMO_PASS` | *(random on first run)* | Initial password (8+ chars) for seeded staff accounts |
| `NODE_ENV` | *(unset)* | Set to `production` to mark session cookies `Secure` |

## API Endpoints & RBAC

| Method | Path | Allowed Roles | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Liveness & schema version |
| `POST` | `/api/auth/register` | Public | Creates `patient` account only (`scrypt` + random salt) |
| `POST` | `/api/auth/login` | Public | Issues `HttpOnly`, `SameSite=Lax` cookie |
| `POST` | `/api/auth/logout` | Any | Deletes session hash server-side & clears cookie |
| `GET` | `/api/auth/me` | Authenticated | Returns sanitized profile (no hash/salt) |
| `GET` | `/api/state` | Authenticated | Role-scoped snapshot (patients see only own records) |
| `POST` | `/api/visits` | `reception` | Allocates token `A-<n>` server-side |
| `PATCH` | `/api/visits/:id/vitals` | `reception`, `doctor` | Updates vitals, allergies & complaint |
| `PATCH` | `/api/visits/:id/status` | Role-gated per status | `reception`: `Cancelled`, `doctor`: `Consulted`, `pharmacy`: `Dispensed`, `billing`: `Completed` |
| `GET` | `/api/appointments` | `reception`, `doctor` | Lists scheduled appointments |
| `POST` | `/api/appointments` | `reception`, `patient` | Books appointment (patients scoped to self) |
| `GET` | `/api/inventory` | `pharmacy`, `doctor` | Lists medication stock |
| `POST` | `/api/inventory` | `pharmacy` | Adds catalog item |
| `PATCH` | `/api/inventory/:id` | `pharmacy` | Adjusts stock (`stockDelta`/`stock`) or price |
| `GET` | `/api/billing` | `billing` | Lists all invoices |
| `POST` | `/api/billing` | `doctor`, `pharmacy`, `billing` | Recomputes consultation/catalog prices server-side |
| `PATCH` | `/api/billing/:id/pay` | `billing` | Validates `paymentMethod` & marks `Paid` |
| `GET` | `/api/reports` | `doctor`, `patient` | Patients see only own symptom reports |
| `POST` | `/api/reports` | `patient` | Submits discomfort report |
| `PATCH` | `/api/reports/:id` | `doctor` | Marks reviewed / reopens |
| `GET` | `/api/audit` | Staff roles | Recent append-only audit entries (`?limit=100`) |

## Security Controls

- **Password hashing:** Node `crypto.scryptSync` with per-user 16-byte random salt and `timingSafeEqual` verification.
- **Sessions:** 256-bit random tokens; only SHA-256 hashes are stored in server memory. Cookies use `HttpOnly`, `SameSite=Lax`, and `Secure` in production.
- **Hardened HTTP:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, 1 MB body cap (`413`), and explicit origin allowlist checks.
- **Audit logging:** Append-only JSONL records actor ID, role, action, and resource ID without logging passwords, salts, hashes, or session cookies.

## Connecting the Frontend Adapter

```js
import { createApiClient } from './js/api-client.js';

const api = createApiClient({ baseUrl: 'http://127.0.0.1:8787' });
const { user } = await api.login({ email: 'doctor@mediflow.local', password: '...' });
const state = await api.getState();
```

You can also configure a page declaratively by adding:

```html
<meta name="mediflow-api-url" content="http://127.0.0.1:8787">
```

## Production Checklist

Before handling real patient data (PHI), replace the local JSON file store with:
1. Managed relational database (e.g., PostgreSQL) with encryption at rest and automated backups.
2. TLS termination (HTTPS reverse proxy) with `NODE_ENV=production` and strict `ALLOWED_ORIGINS`.
3. Persistent session store (e.g., Redis/PostgreSQL), MFA, password reset, and rate limiting.
4. Regulatory controls required by HIPAA, DPDP, or applicable regional healthcare laws.
