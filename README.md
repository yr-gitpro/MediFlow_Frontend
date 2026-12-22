# MediFlow Frontend

A lightweight, zero-build healthcare workflow prototype covering **Reception → Doctor → Pharmacy → Billing**, plus a **Patient Portal** for medication reminders and discomfort reporting.

> **Prototype Disclaimer:** MediFlow stores all demo data strictly in the browser's `localStorage` and does **not** include backend authentication, encryption, or server-side access control. Do **not** enter real patient or sensitive personal health information (PHI).

## Workflow

```text
Reception (register & issue token)
   └─► Doctor (review queue, record clinical notes & prescription)
          ├─► Pharmacy (review clinical notes & prescription, dispense)
          │      ├─► Billing (pharmacy medication invoice)
          │      └─► Patient Portal (medication reminder added)
          └─► Billing (consultation fee invoice: General $125 / Specialist $200)

Patient Portal (submit discomfort report)
   └─► Doctor Dashboard (view & mark report as reviewed)
```

## Features

- **Five Role Dashboards:** Login/registration switcher (`index.html`), Reception (`reception.html`), Doctor (`doctor.html`), Pharmacy (`pharmacy.html`), Billing (`billing.html`), and Patient (`patient.html`).
- **Demographics, Allergies & Triage Vitals:** Reception captures optional age, sex, allergies, chief complaint, temperature, BP, and SpO₂—surfacing allergy alert banners in both Doctor and Pharmacy views.
- **Structured Prescriptions & Itemized Billing:** Doctor builds multi-row prescriptions with a demo medication catalog, dosage, frequency, duration, quantity, and unit price; Pharmacy supports selective dispensing (e.g., out-of-stock toggles) and generates exact itemized bills (no hardcoded pharmacy fee).
- **Printable Clinical Sheets:** Safe `@media print` layouts (built via `textContent`, zero popups) for **Prescriptions** (Doctor), **Dispensing Slips** (Pharmacy), and **Itemized Invoices/Receipts** (Billing).
- **Live Cross-Tab Sync:** Open multiple role portals in separate browser tabs—updates propagate automatically via the `storage` event.
- **Dynamic Metrics:** Reception KPI cards (`Registered Today`, `Current Token`, `Waiting Patients`) and Billing stats (`Today's Revenue`, `Pending Bills`, `Processed Invoices`) are computed live from stored records.
- **Safe Client-Side Rendering:** All dynamic text is rendered with `textContent` and `DocumentFragment` builders (no raw `innerHTML` interpolation).
- **Accessible UX:** Keyboard-operable queue buttons, proper form labels, `aria-live` status badges, focus-visible styles, responsive mobile navigation, non-blocking toast notifications, and an in-page confirmation modal for resetting demo data.

## Running Locally

No build step or package installation is required:

1. Open `index.html` directly in a browser, **or** serve the directory with any static server (recommended so `localStorage` behaves consistently across tabs):
   ```bash
   npx serve .
   # or with Python
   python -m http.server 8000
   ```
2. Visit `http://localhost:8000` and select a portal role.

### Deploying to GitHub Pages

Since this is a static site, you can enable **Settings → Pages → Deploy from a branch (`main` / root)** for an instant live demo URL.

## Project Structure

- `index.html` — Sign-in and patient registration demo view
- `reception.html` — Patient intake, token generation, live KPIs, and visit status tracking
- `doctor.html` — Waiting queue, clinical notes, digital prescription form, and patient discomfort reports
- `pharmacy.html` — Pending orders, clinical notes view, and dispensing
- `billing.html` — Derived revenue metrics, invoice payment processing, and scoped demo data reset
- `patient.html` — Persisted medication reminders and discomfort reporting
- `styles.css` — Shared design tokens, responsive layout, toasts, and modal styles
- `app.js` — Application logic, safe `localStorage` persistence, and cross-tab sync
- `CHANGELOG.md` — Detailed timestamped record of changes and rationale

## Known Limitations / Roadmap

- Add real backend API, authentication, hashed passwords, and role-based access control (RBAC).
- Capture patient demographics, allergies, and actual triage vitals during intake.
- Support structured medication line items with unit pricing and printable receipts/prescriptions.
- Add automated end-to-end tests (e.g., Playwright) and modularize `app.js` into ES modules.
