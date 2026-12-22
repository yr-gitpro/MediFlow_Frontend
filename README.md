<p align="center">
  <img src="assets/readme-banner.svg" alt="MediFlow — Connected Healthcare Clinic Workflow" width="100%">
</p>

<p align="center">
  <a href="https://yr-gitpro.github.io/MediFlow_Frontend/"><img src="https://img.shields.io/badge/Live_Demo-GitHub_Pages-FF4D1C?style=for-the-badge" alt="Live Demo"></a>
  <a href="https://github.com/yr-gitpro/MediFlow_Frontend/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/yr-gitpro/MediFlow_Frontend/ci.yml?branch=main&style=for-the-badge&label=CI" alt="CI Status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-141413?style=for-the-badge" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/Build_Step-Zero-18A957?style=for-the-badge" alt="Zero Build Step">
  <img src="https://img.shields.io/badge/Tests-11%2F11_Passing-18A957?style=for-the-badge" alt="11 of 11 Tests Passing">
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
| **Automated Checks** | `11` unit tests + static audit | Runs on every PR & push to `main` via GitHub Actions |
| **Cross-Tab Sync** | Real-time (`storage` event) | Open each role in a separate browser tab and watch queues update |
| **Themes** | Light Paper & Matte Dark | Respects system preference with instant persistent toggle |
| **Print Output** | Rx · Slip · Invoice · Receipt | Popup-free `@media print` layouts (always clean white paper) |

> **Prototype Disclaimer:** MediFlow stores demo data in your browser's `localStorage` and does **not** include backend authentication, server-side encryption, or role-based access control. Do **not** enter real patient or personal health information (PHI).

---

## 1. End-to-End Clinic Workflow

How a patient moves through every department inside MediFlow:

```mermaid
flowchart LR
    APPT["Appointment Booking"] -->|"1-Click Check In"| REC["Reception Portal"]
    WALK["Walk-In Patient"] --> REC
    REC -->|"Token + Vitals + Allergies"| DOC["Doctor Portal"]
    REC -.->|"Cancel Waiting Visit"| CXL["Cancelled"]
    DOC -->|"Clinical Notes + Itemized Rx"| PHAR["Pharmacy Portal"]
    DOC -->|"Consultation Invoice ($125 / $200)"| BILL["Billing Portal"]
    PHAR -->|"Selective Dispense + Stock Decrement"| BILL
    PHAR -->|"Auto-Create Med Reminders"| PAT["Patient Portal"]
    BILL -->|"Payment + Printable Receipt"| DONE["Visit Completed"]
    PAT -->|"Discomfort / Symptom Report"| DOC
```

---

## 2. Patient Visit Lifecycle

Every visit token (`A-41`, `A-42`, ...) tracks cleanly through validated statuses—and only reaches **`Completed`** once no doctor, pharmacy, or unpaid billing items remain:

```mermaid
stateDiagram-v2
    [*] --> Waiting: Check-In / Token Issued
    Waiting --> Cancelled: Cancelled at Reception
    Waiting --> Consulted: Doctor Saves Notes & Rx
    Consulted --> Dispensed: Pharmacy Dispenses Meds
    Dispensed --> Completed: All Invoices Paid
    Cancelled --> [*]
    Completed --> [*]
```

---

## 3. Step-by-Step Cross-Role Sequence

A typical visit across open tabs or portals:

```mermaid
sequenceDiagram
    actor R as Reception
    actor D as Doctor
    actor P as Pharmacy
    actor B as Billing
    actor U as Patient

    R->>D: Register patient, record vitals & allergies (Token A-41)
    D->>P: Save clinical notes & itemized prescription
    D->>B: Generate consultation invoice ($125 General / $200 Specialist)
    P->>P: Check allergy alert, toggle available meds & decrement stock
    P->>B: Generate exact itemized pharmacy invoice
    P->>U: Push medication schedule to Today's Reminders
    B->>B: Process payment (Cash / Card / UPI / Insurance) & print receipt
    U->>D: Submit discomfort report (mild / moderate / severe)
    D->>U: Mark report Reviewed (or Reopen for follow-up)
```

---

## 4. Modular Architecture

All persistence flows through a single adapter module ([`js/store.js`](js/store.js)), making it straightforward to replace browser `localStorage` with a real REST API or database later:

```mermaid
flowchart TD
    subgraph PORTALS["HTML Role Portals (Zero Build Step)"]
        H1["index.html"]
        H2["reception.html"]
        H3["doctor.html"]
        H4["pharmacy.html"]
        H5["billing.html"]
        H6["patient.html"]
    end

    ENTRY["js/main.js (Bootstrap & Cross-Tab Sync)"]
    PORTALS --> ENTRY

    subgraph PAGES["Page Controllers (js/pages/)"]
        P1["auth.js"]
        P2["reception.js"]
        P3["doctor.js"]
        P4["pharmacy.js"]
        P5["billing.js"]
        P6["patient.js"]
    end

    ENTRY --> PAGES

    subgraph CORE["Shared Core Modules (js/)"]
        UI["ui.js (DOM Builder, Toasts, Modal, Print, Theme)"]
        CONST["constants.js (Fees, Catalog, Keys, Version)"]
        STORE["store.js (Storage Adapter, CSV & Backup)"]
    end

    PAGES --> UI
    PAGES --> STORE
    STORE --> CONST

    STORE --> LS[("Browser localStorage")]
    STORE -.->|"Future Drop-In Swap"| API[("Backend REST API + Encrypted DB")]
```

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

Every pull request and push to `main` automatically runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml) using **Node.js 20+** (zero `npm install` needed):

```bash
npm run check   # JS syntax, forbidden unsafe APIs, HTML labels/ARIA & print CSS
npm test        # 11 unit tests via built-in node:test runner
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
│   └── readme-banner.svg       # Custom theme-matched vector hero banner
├── index.html                  # Landscape sign-in & patient registration view
├── reception.html              # Intake, vitals, waiting queue & appointments
├── doctor.html                 # Queue, allergy alert, Rx builder, reports & history
├── pharmacy.html               # Selective dispensing, inventory & stock alerts
├── billing.html                # Itemized invoices, payments, CSV/JSON & reset
├── patient.html                # Reminders, visits, prescriptions, invoices & reports
├── styles.css                  # Warm paper + dark obsidian themes, responsive & print CSS
├── favicon.svg                 # Vector brand favicon
├── manifest.webmanifest        # PWA metadata
├── js/
│   ├── constants.js            # Fees, catalog, storage keys, statuses & version
│   ├── store.js                # localStorage adapter, backup & CSV helpers
│   ├── ui.js                   # Safe DOM builder, toasts, modal, print & theme toggle
│   ├── main.js                 # App bootstrapper & cross-tab storage sync
│   └── pages/                  # auth.js, reception.js, doctor.js, pharmacy.js, billing.js, patient.js
├── scripts/verify.mjs          # Zero-dependency static, security & a11y verifier
├── tests/                      # node:test suites (store.test.mjs, workflow.test.mjs)
├── .github/workflows/ci.yml    # GitHub Actions CI
├── CHANGELOG.md                # Full timestamped PR history & rationale
└── LICENSE                     # MIT License
```

</details>

<details>
<summary><strong>Backend Integration Roadmap</strong> (click to expand)</summary>

To graduate this frontend into a production clinical system, implement a separate backend behind [`js/store.js`](js/store.js) with:
- Real authentication, hashed passwords (Argon2/bcrypt), HTTP-only sessions/JWTs, and server-side RBAC.
- Encrypted database persistence (e.g., PostgreSQL) and immutable audit logging compliant with local privacy regulations (HIPAA / DPDP).
- Server-side validation of consultation pricing, prescriptions, and inventory transactions.

</details>

---

<p align="center">
  Full timestamped history of every pull request &amp; design decision lives in <a href="CHANGELOG.md"><code>CHANGELOG.md</code></a> · Licensed under <a href="LICENSE">MIT</a>.
</p>
