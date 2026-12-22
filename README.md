<p align="center">
  <img src="assets/readme-banner.jpg" alt="MediFlow — Connected Healthcare Clinic Workflow" width="100%">
</p>

<p align="center">
  <a href="https://yr-gitpro.github.io/MediFlow_Frontend/"><img src="https://img.shields.io/badge/Live_Demo-GitHub_Pages-FF4D1C?style=for-the-badge" alt="Live Demo"></a>
  <a href="https://github.com/yr-gitpro/MediFlow_Frontend/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/yr-gitpro/MediFlow_Frontend/ci.yml?branch=main&style=for-the-badge&label=CI" alt="CI Status"></a>
  <a href="https://github.com/yr-gitpro/MediFlow_Frontend/actions/workflows/e2e.yml"><img src="https://img.shields.io/github/actions/workflow/status/yr-gitpro/MediFlow_Frontend/e2e.yml?branch=main&style=for-the-badge&label=E2E" alt="E2E Status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-141413?style=for-the-badge" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/Build_Step-Zero-18A957?style=for-the-badge" alt="Zero Build Step">
  <img src="https://img.shields.io/badge/Tests-21%2F21_Passing-18A957?style=for-the-badge" alt="21 of 21 Tests Passing">
</p>

<p align="center">
  A clean, zero-build healthcare clinic workflow web app connecting <strong>Reception</strong>, <strong>Doctor</strong>, <strong>Pharmacy</strong>, <strong>Billing</strong>, and a <strong>Patient Portal</strong> — with live cross-tab sync, allergy alerts, itemized prescriptions, inventory tracking, printable receipts, and light/dark themes.
</p>

---

## At a Glance

| Metric | Value | Why It Matters |
| :--- | :---: | :--- |
| **Connected Portals** | `5` + Sign-In | Complete clinic loop from arrival to paid receipt |
| **Runtime Dependencies** | `0` | Pure HTML5, CSS3 & native ES Modules (works anywhere) |
| **Automated Checks** | `21` unit/API tests + E2E + audit | Runs on every PR & push to `main` via GitHub Actions |
| **Cross-Tab Sync** | Real-time (`storage` event) | Open each role in a separate browser tab and watch queues update |
| **Themes** | Light Paper & Matte Dark | Respects system preference with instant persistent toggle |
| **Print Output** | Rx · Slip · Invoice · Receipt | Popup-free `@media print` layouts (always clean white paper) |

> **Prototype Disclaimer:** The live GitHub Pages demo stores data in your browser's `localStorage` so it runs without backend hosting. Two optional backend paths are included: a **Supabase** starter ([`supabase/`](supabase/README.md) — Managed Auth, PostgreSQL, RLS & RPCs) and a zero-dependency local **Node.js** REST API ([`backend/`](backend/README.md)). Do **not** enter real patient or personal health information (PHI) in demo mode.

---

## Live App Screenshots

**Landscape Sign-In & Registration (Light Paper Theme)**
<p align="center">
  <img src="assets/screenshots/login-light.jpg" alt="MediFlow landscape sign-in screen in light theme" width="92%">
</p>

**Doctor Consultation, Allergy Alert Banner & Itemized Rx Builder**
<p align="center">
  <img src="assets/screenshots/doctor-light.jpg" alt="MediFlow doctor dashboard showing allergy alert banner, vitals, and itemized prescription builder" width="92%">
</p>

**Reception Queue, KPIs & Triage Actions (Matte Obsidian Dark Theme)**
<p align="center">
  <img src="assets/screenshots/reception-dark.jpg" alt="MediFlow reception dashboard in dark theme showing waiting queue, KPIs, vitals, and token ticket actions" width="92%">
</p>

---

## 1. End-to-End Clinic Workflow

How a patient moves through every department inside MediFlow:

<p align="center">
  <img src="assets/diagram-workflow.jpg" alt="MediFlow End-to-End Clinic Workflow Diagram" width="100%">
</p>

---

## 2. Patient Visit Lifecycle

Every visit token (`A-41`, `A-42`, ...) tracks cleanly through validated statuses—and only reaches **`Completed`** once no doctor, pharmacy, or unpaid billing items remain:

<p align="center">
  <img src="assets/diagram-lifecycle.jpg" alt="MediFlow Patient Visit Lifecycle State Diagram" width="100%">
</p>

---

## 3. Step-by-Step Cross-Role Sequence

A typical visit across open tabs or portals:

<p align="center">
  <img src="assets/diagram-sequence.jpg" alt="MediFlow Cross-Role Visit Sequence Diagram" width="100%">
</p>

---

## 4. Modular Architecture

All persistence flows through a single adapter module ([`js/store.js`](js/store.js)), making it straightforward to swap browser `localStorage` for a real REST API or database later:

<p align="center">
  <img src="assets/diagram-architecture.jpg" alt="MediFlow Modular ES Architecture Diagram" width="100%">
</p>

---

## 5. Role-by-Role Feature Matrix

| Capability | Reception | Doctor | Pharmacy | Billing | Patient |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Patient intake, vitals & allergy capture | Yes | View | View | — | — |
| Appointment booking & 1-click check-in | Yes | — | — | — | — |
| Queue / list search & filtering | Yes | Yes | Yes | Yes | Reminders |
| Allergy alert warning banner | — | Yes | Yes | — | — |
| Structured Rx builder + live estimate | — | Yes | — | — | — |
| Inventory, low-stock alerts & restock | — | Catalog | Yes | — | — |
| Selective dispensing & stock decrement | — | — | Yes | — | — |
| Itemized invoices & payment methods | — | — | — | Yes | View |
| Printable Rx / Slip / Invoice / Receipt | — | Rx | Slip | Both | Both |
| Formula-safe CSV & JSON backup/restore | — | — | — | Yes | — |
| Discomfort reports & medication check-offs | — | Review | — | — | Submit |

---

## 6. Quick Start

Because MediFlow uses native browser **ES Modules** (`type="module"`), serve the folder over HTTP (rather than opening `index.html` via `file://`):

```bash
# Option 1: Node
npx serve .

# Option 2: Python
python -m http.server 8000
```

Then visit **`http://localhost:8000`**, pick any portal on the landscape login screen, and try opening two portals side-by-side in separate tabs to watch live cross-tab updates.

---

## 7. Security, Verification & CI

Every pull request and push to `main` automatically runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml) and [`.github/workflows/e2e.yml`](.github/workflows/e2e.yml) using **Node.js 20+**:

```bash
npm run check   # JS syntax, forbidden unsafe APIs, HTML labels/ARIA & print CSS
npm test        # 21 unit, backend API & Supabase adapter tests via node:test
```

Built-in safeguards enforced by `scripts/verify.mjs` and `tests/`:
- **XSS-safe rendering** — zero `innerHTML`, `outerHTML`, `eval`, or `document.write`; all dynamic text uses `textContent`.
- **CSV formula-injection protection** (`CWE-1236`) — escapes leading `=`, `+`, `-`, `@`, tab, and CR characters.
- **No plaintext passwords** — demo registration intentionally never stores passwords in `localStorage`.
- **Scoped reset & validated backups** — `resetMediFlowDB()` touches only MediFlow keys; JSON restore validates schema first.
- **Accessible UX** — keyboard-operable buttons, proper `<label for>` bindings, `aria-live` status updates, and `prefers-reduced-motion`.

<details>
<summary><strong>Project File Tree</strong> (click to expand)</summary>

```text
├── assets/
│   ├── readme-banner.jpg          # README hero banner
│   ├── login-illustration.jpg     # Desktop login panel illustration
│   ├── screenshots/               # Live UI captures (login, doctor & reception dark)
│   ├── diagram-workflow.jpg       # End-to-end clinic workflow diagram
│   ├── diagram-lifecycle.jpg      # Patient visit lifecycle diagram
│   ├── diagram-sequence.jpg       # Cross-role handoff sequence diagram
│   └── diagram-architecture.jpg   # Modular ES architecture diagram
├── index.html                     # Landscape sign-in & patient registration view
├── reception.html                 # Intake, vitals, waiting queue & appointments
├── doctor.html                    # Queue, allergy alert, Rx builder, reports & history
├── pharmacy.html                  # Selective dispensing, inventory & stock alerts
├── billing.html                   # Itemized invoices, payments, CSV/JSON & reset
├── patient.html                   # Reminders, visits, prescriptions, invoices & reports
├── styles.css                     # Warm paper + dark obsidian themes, responsive & print CSS
├── favicon.svg                    # Vector brand favicon
├── manifest.webmanifest           # PWA metadata
├── js/
│   ├── constants.js               # Fees, catalog, storage keys, statuses & version
│   ├── store.js                   # localStorage adapter, backup & CSV helpers
│   ├── api-client.js              # Optional zero-dependency REST API adapter
│   ├── supabase-client.js         # Optional zero-dependency Supabase Auth + PostgREST/RPC adapter
│   ├── supabase-sync.js           # Dual-mode cloud session sync & row-mapping helpers
│   ├── ui.js                      # Safe DOM builder, toasts, modal, print & theme toggle
│   ├── main.js                    # App bootstrapper & cross-tab storage sync
│   └── pages/                     # auth.js, reception.js, doctor.js, pharmacy.js, billing.js, patient.js
├── backend/
│   ├── server.mjs                 # Optional zero-dependency Node.js REST API (scrypt + RBAC)
│   └── README.md                  # Backend setup, endpoints & production checklist
├── supabase/
│   ├── migrations/001_initial_schema.sql  # PostgreSQL schema, triggers, RPCs & RLS policies
│   ├── seed.sql                   # Medication catalog seed & staff role promotion template
│   ├── config.toml                # Supabase CLI project configuration
│   └── README.md                  # Supabase setup, Auth & compliance guide
├── scripts/verify.mjs             # Zero-dependency static, security & a11y verifier
├── tests/
│   ├── store.test.mjs             # Storage, tokens, backup & CSV unit tests
│   ├── workflow.test.mjs          # Clinical helpers, vitals & allergy cross-check tests
│   ├── backend.test.mjs           # Ephemeral-port API, auth, RBAC & audit tests
│   ├── supabase.test.mjs          # Supabase RLS schema, seed & client adapter tests
│   └── e2e/clinic-flow.spec.mjs   # Playwright Chromium end-to-end clinic flow suite
├── .github/workflows/
│   ├── ci.yml                     # Static checks + unit & API tests
│   └── e2e.yml                    # Playwright Chromium E2E workflow
└── LICENSE                        # MIT License
```

</details>

<details>
<summary><strong>Optional Backends (Supabase &amp; Node.js)</strong> (click to expand)</summary>

**Option A — Supabase (Managed Auth + PostgreSQL + RLS):**
Apply [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) and [`supabase/seed.sql`](supabase/seed.sql), invite staff users, promote their `profiles.role`, and configure `mediflow-supabase-url` + publishable `anon` key with [`js/supabase-client.js`](js/supabase-client.js). See [`supabase/README.md`](supabase/README.md) for the full guide.

**Option B — Local Zero-Dependency Node.js REST API:**

```bash
MEDIFLOW_DEMO_PASS="ChangeMe123!" node backend/server.mjs
```

Implements `scrypt` password hashing, `HttpOnly` session cookies, server-side RBAC, server-recomputed pricing, atomic JSON persistence, and append-only audit logs, paired with [`js/api-client.js`](js/api-client.js). See [`backend/README.md`](backend/README.md) for details.

</details>

---

<p align="center">
  Licensed under the <a href="LICENSE">MIT License</a>.
</p>
