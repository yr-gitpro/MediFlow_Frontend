# MediFlow Frontend

[![CI](https://github.com/yr-gitpro/MediFlow_Frontend/actions/workflows/ci.yml/badge.svg)](https://github.com/yr-gitpro/MediFlow_Frontend/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-008080.svg)](LICENSE)

A zero-build, modular healthcare clinic workflow web application covering **Reception → Doctor → Pharmacy → Billing**, plus a connected **Patient Portal**.

- **Live Demo (GitHub Pages):** https://yr-gitpro.github.io/MediFlow_Frontend/

> **Prototype Disclaimer:** MediFlow stores all demo data strictly in the browser's `localStorage` and does **not** include backend authentication, server-side encryption, or role-based access control (RBAC). Do **not** enter real patient or sensitive personal health information (PHI). To turn this into a production clinical app, swap the adapter inside [`js/store.js`](js/store.js) for a secured backend API with real authentication and compliance controls.

## End-to-End Clinic Workflow

```text
Appointment Scheduling ──► Check In ──┐
                                      ▼
Reception (intake, vitals, allergies, token) ──► Cancel Visit (modal)
   └─► Doctor (search, allergy alert, clinical notes, itemized Rx, consultation history)
          ├─► Pharmacy (search, allergy alert, selective dispense, stock decrement, restock)
          │      ├─► Billing (exact itemized medication invoice)
          │      └─► Patient Portal (medication reminder added)
          └─► Billing (consultation fee invoice: General $125 / Specialist $200)

Billing (search/filter, Cash/Card/UPI/Insurance, CSV export, JSON backup/restore, receipts)
Patient Portal (reminders + filter/remove, visit & Rx history, invoices/receipts, discomfort reports)
   └─► Doctor Dashboard (review & reopen discomfort reports)
```

## Features

- **5 Connected Role Portals:** `index.html`, `reception.html`, `doctor.html`, `pharmacy.html`, `billing.html`, and `patient.html`.
- **Demographics, Allergies & Triage Vitals:** Optional Age, Sex, Known Allergies (highlighted warning banners in Doctor & Pharmacy), Chief Complaint, Temperature (°F), BP (`systolic/diastolic`), and SpO₂ (%).
- **Appointment Scheduling & Queue Management:** Book appointments, 1-click **Check In** to issue a live token, search/filter queues, and safely cancel waiting visits.
- **Structured Prescriptions & History:** Dynamic multi-row Rx builder with demo medication catalog auto-fill, dosage, frequency, days, quantity, unit price, live estimate, Consultation History, and **Re-print Rx**.
- **Pharmacy Inventory & Selective Dispensing:** Medicine catalog with opening stock, low/out-of-stock alerts, `+10`/`+25` restock buttons, Add Medicine form, automatic stock decrement on dispense, and selective item checkboxes.
- **Itemized Billing, Exports & Backup:** Live derived revenue stats, payment method recording (`Cash`, `Card`, `UPI / Bank Transfer`, `Insurance`), formula-injection-safe **CSV export**, schema-validated **JSON backup export/restore**, and scoped **Reset Demo Data**.
- **Popup-Free Printable Clinical Sheets:** `@media print` layouts (always printed light-on-white) for **Prescriptions**, **Dispensing Slips**, **Invoices (`PENDING`)**, and **Receipts (`PAID`)**.
- **Security, Accessibility & Polish:** Zero `innerHTML` / `eval` / `document.write` / blocking `alert()` or `confirm()`, keyboard-operable buttons, complete `<label for>` associations, `aria-live` status regions, inline SVG icons, `favicon.svg`, `manifest.webmanifest`, persisted **Light/Dark theme toggle**, `@media (prefers-reduced-motion: reduce)`, and live cross-tab `storage` sync.

## Running Locally

Because MediFlow uses native browser **ES Modules** (`type="module"`), serve it over HTTP rather than opening `index.html` via `file://`:

```bash
npx serve .
# or with Python
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Verification & Testing

Requires **Node.js 20+** (zero npm packages to install):

```bash
npm run check   # JS syntax, security/forbidden APIs, HTML label/ARIA & print CSS checks
npm test        # Unit tests (node:test) for store, CSV safety, backup validation & UI helpers
```

Every pull request and push to `main` automatically runs both checks via [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

## Project Structure

```text
├── index.html                  # Sign-in & patient registration demo
├── reception.html              # Intake, vitals, waiting queue & appointments
├── doctor.html                 # Queue, allergy alert, Rx builder, reports & history
├── pharmacy.html               # Selective dispensing, inventory & stock alerts
├── billing.html                # Itemized invoices, payments, CSV/JSON & reset
├── patient.html                # Reminders, visits, prescriptions, invoices & reports
├── styles.css                  # Design tokens, light/dark themes, responsive & print CSS
├── favicon.svg                 # Vector brand favicon
├── manifest.webmanifest        # PWA metadata
├── js/
│   ├── constants.js            # Fees, catalog, storage keys, statuses & version
│   ├── store.js                # localStorage adapter, backup & CSV helpers
│   ├── ui.js                   # Safe DOM builder, toasts, modal, print & theme toggle
│   ├── main.js                 # App bootstrapper & cross-tab storage sync
│   └── pages/                  # auth.js, reception.js, doctor.js, pharmacy.js, billing.js, patient.js
├── scripts/verify.mjs          # Zero-dependency static, security & a11y verifier
├── tests/                      # node:test unit suites (store.test.mjs, workflow.test.mjs)
├── .github/workflows/ci.yml    # GitHub Actions CI
├── CHANGELOG.md                # Timestamped audit log of every PR & rationale
└── LICENSE                     # MIT License
```

## Backend Integration Boundary

All persistence flows through [`js/store.js`](js/store.js). For a production deployment, implement a separate backend service with:
- Real authentication, hashed passwords (Argon2/bcrypt), HTTP-only sessions/JWTs, and server-side RBAC.
- Encrypted database storage (e.g., PostgreSQL) and audit logging compliant with local healthcare privacy regulations (HIPAA / DPDP).
- Server-side validation of pricing, prescriptions, and inventory transactions.
