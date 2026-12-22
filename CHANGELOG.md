# Changelog

All notable changes to **MediFlow Frontend** are documented in this file with timestamps (IST, `UTC+05:30`), affected files, details of what changed, and why the change was needed.

---

## [Unreleased] — PR #19: Login Page Editorial Illustration

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `feat/login-panel-illustration` (branched from `main` at `d8b0df3`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 12:36` | Login Visual Polish | `assets/login-illustration.jpg` *(new)*, `index.html`, `styles.css` | Replaced the 3 bullet points below the login headline with a matching flat-isometric clinic hardware illustration (`1358×694`, 119 KB, 4:4:4 chroma JPEG cropped cleanly from `mediflow_hero_banner_v2` without the ruler edge) framed inside a hairline rounded card. Kept all 5 operational dashboards distraction-free and hid the illustration cleanly on mobile (`<= 820px`). | Adds cohesive visual character on the login entry screen without cluttering staff/patient workspaces or affecting mobile layout. |

---

## [Merged] — PR #18: 2× Upscaled README Assets (4:4:4 Chroma)

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `docs/upscale-readme-images` (branched from `main` at `9b7790e`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 12:25` | Image Resolution | `assets/readme-banner.jpg`, `assets/diagram-workflow.jpg`, `assets/diagram-lifecycle.jpg`, `assets/diagram-sequence.jpg`, `assets/diagram-architecture.jpg` | 2× upscaled all 5 visuals with Pillow `LANCZOS` resampling + gentle `UnsharpMask(radius=1.0, percent=60, threshold=4)` and progressive `4:4:4` chroma JPEG (`subsampling=0, quality=90, optimize=True`): banner `1344×469 → 2688×938` (249 KB), diagrams `1344×756 → 2688×1512` (408–537 KB). | Improves Retina/high-DPI crispness and eliminates 4:2:0 color bleeding around thin colored text and borders without risking AI text distortion. |

---

## [Merged] — PR #17: Nano Banana Illustrated README Diagrams

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `docs/nano-banana-diagrams` (branched from `main` at `7c4da7b`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 12:19` | Visual Diagrams | `assets/diagram-workflow.jpg`, `assets/diagram-lifecycle.jpg`, `assets/diagram-sequence.jpg`, `assets/diagram-architecture.jpg` *(new)*; `assets/diagram-*.svg` *(removed)*; `README.md` | Replaced all 4 SVG diagrams with custom Nano Banana 16:9 illustrated infographics matching `assets/readme-banner.jpg` (verified 100% spelling, arrow routing, and visual cohesion). Prior SVGs remain preserved in Git history at `918cc6b` if ever needed. | User requested trying Nano Banana illustrations for the diagrams to match the hero banner and maximize visual readability. |

---

## [Merged] — PR #16: Custom Editorial Hero Banner

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `docs/nano-banana-hero-banner` (branched from `main` at `918cc6b`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 12:14` | Visual Branding | `assets/readme-banner.jpg` *(new)*, `assets/readme-banner.svg` *(removed)*, `README.md` | Replaced flat SVG hero banner with a custom Nano Banana editorial illustration cropped to panoramic `1344×469` (`#F4F1EA` drafting paper, matte-black cross/ECG badge matching `favicon.svg`, `MediFlow` serif wordmark with `#FF4D1C` underline, flat-isometric tablet/prescription/vial/receipt objects, and vernier ruler). Kept the 4 large 1:1 colored SVG diagrams below for sharpness and accuracy. | Gives the repository an expressive, handcrafted hero visual while preserving razor-sharp editable diagrams. |

---

## [Merged] — PR #15: Center Consult Fee Pill in Workflow Diagram

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `fix/workflow-svg-fee-pill` (branched from `main` at `09aa1ec`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 12:09` | Visual QA Fix | `assets/diagram-workflow.svg` | Separated blue `Rx Order` drop line (`x=580`) and dashed green fee line (`x=708`) and centered the `$125 / $200 Fee` pill on `x=708` (`x=633..783`). | Caught in visual verification where the blue drop line passed behind the left edge of the fee pill. |

---

## [Merged] — PR #14: Large 1:1 Scale README Diagrams

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `fix/large-readable-diagrams` (branched from `main` at `13ba784`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 12:02` | README Readability | `assets/diagram-workflow.svg`, `assets/diagram-lifecycle.svg`, `assets/diagram-sequence.svg`, `assets/diagram-architecture.svg` | Redesigned all 4 diagrams to **1:1 GitHub column width (`viewBox="0 0 820 ..."`)** with 2-row serpentine/grid layouts, large numbered handoff timeline rows, and **13.5–25px** bold typography (~2× larger rendered text, zero shrinking). Kept full MediFlow color coding. | Previous `1120px` single-row wide diagrams still scaled down small inside GitHub's `~820px` README column. |

---

## [Merged] — PR #13: SVG Diagram Label Spacing & Layer Polish

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `fix/svg-diagram-spacing` (branched from `main` at `78841c7`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 11:58` | Visual QA Fix | `assets/diagram-workflow.svg`, `assets/diagram-lifecycle.svg`, `assets/diagram-sequence.svg`, `assets/diagram-architecture.svg` | Lifted horizontal arrow labels (`Check In`, `Token`, `Rx Order`, `Notes & Rx`, `Dispense`, `All Paid`) for crisp clearance above arrows; wrapped step `4` Pharmacy self-loop pill into 2 lines inside `x=606..760` clear of the Billing lifeline (`x=776`); added consistent `LAYER 2` and `LAYER 4` labels in architecture diagram. | Caught during GitHub visual inspection (`Dispense` descender touched arrow and step 4 pill crossed Billing lifeline). |

---

## [Merged] — PR #12: Full-Width Colored SVG Diagrams for README

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `docs/colored-svg-readme-diagrams` (branched from `main` at `aadfc54`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 11:52` | README Visuals | `assets/diagram-workflow.svg`, `assets/diagram-lifecycle.svg`, `assets/diagram-sequence.svg`, `assets/diagram-architecture.svg` *(new)*, `README.md` | Replaced all 4 tiny monochrome GitHub Mermaid blocks with crisp, full-width color-coded vector SVG diagrams styled in MediFlow's exact warm-paper palette (`#F4F1EA` bg, `#F9F7F2` cards, `#D97706` amber Reception, `#FF4D1C` orange Doctor, `#2563EB` blue Pharmacy, `#18A957` green Billing, `#DC2626` red Cancel, `#141413` carbon Patient Portal). | GitHub's dark-mode Mermaid renderer made diagrams tiny, black-and-white, clipped long labels, and overlaid zoom buttons on top of text. |

---

## [Merged] — PR #11: SVG Banner Text Alignment Fix

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `fix/readme-banner-text-wrap` (branched from `main` at `bbe705b`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 11:48` | Visual QA Fix | `assets/readme-banner.svg` | Wrapped hero subtitle into two shorter lines clear of the right-hand workflow card (`x=720`) and tightened/centered the Patient Portal pill text inside its `376px` container. | Caught during GitHub README visual inspection where both lines slightly overflowed their visual containers. |

---

## [Merged] — PR #10: Visual README Banner, Mermaid Diagrams & Feature Matrix

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `docs/visual-readme-diagrams` (branched from `main` at `8e60ef2`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 11:44` | Documentation & Visuals | `assets/readme-banner.svg` *(new)*, `README.md` | Added custom theme-matched SVG hero banner (`#F4F1EA` paper, `#FF4D1C` accent, mini workflow visual), badges row, At-a-Glance metrics table, 4 native GitHub Mermaid diagrams (end-to-end flowchart, visit lifecycle state diagram, cross-role sequence diagram, modular architecture diagram), role-by-role feature matrix, and collapsible file tree / backend roadmap sections. | Helps visitors and reviewers immediately understand MediFlow's workflow, state lifecycle, architecture, and capabilities at a glance. |

---

## [Merged] — PR #9: Landscape Login, Readable Typography & Collapsed Sidebar Fix

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `fix/landscape-login-typography-sidebar` (branched from `main` at `94dfcc2`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 11:29` | Login Layout | `index.html`, `styles.css`, `js/ui.js` | Redesigned login & registration into a compact **landscape two-column split card** (`max-width: 980px`, stone brand/overview panel left + cream form panel right, 2-column password/portal & registration rows), collapsing cleanly to single column on mobile (`<=820px`). Mounted theme toggle neatly in `#login-controls-slot`. | Portrait login card required scrolling on standard laptops; landscape layout shows everything cleanly above the fold. |
| `2026-12-22 11:29` | Typography | `styles.css`, all 6 `.html` files | Removed `JetBrains Mono` from Google Fonts and replaced monospace UI styling across labels, buttons, menus, tables, banners, badges, inputs, toasts, and footers with clean humanist **`Inter`** (`font-variant-numeric: tabular-nums` for numbers/tokens/prices), keeping **`Instrument Serif`** for display titles and KPI numerals. | Code-like monospace font across interactive UI controls felt uncomfortable and harder to scan for general users. |
| `2026-12-22 11:29` | Sidebar Bug Fix | `styles.css`, 5 dashboard `.html` files | Fixed squished oval toggle button & misaligned icons when sidebar is collapsed: set `flex-shrink: 0; width: 36px; height: 36px` on `.icon-btn`, hid `.logo-container` in desktop `.sidebar.collapsed` so `.sidebar-header` stays `64px` high aligned with `.top-header`, centered `44×44` circular nav buttons with `margin: 0 auto`, and added `title` + `aria-label` tooltips on nav links. | Reported via screenshot: logo + `☰` button collided in `72px` header (squishing `☰` into an oval) and collapsed nav icons were misaligned. |

---

## [Merged] — PR #8: Visual QA Micro-Polish

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `fix/theme-qa-polish` (branched from `main` at `abc0236`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 11:22` | Visual QA Polish | `styles.css` | Widened `.toolbar-input` (`min-width: 220px; flex: 1 1 230px`) and scoped sidebar width transition to `@media (min-width: 769px)`. | Caught during live browser verification: stopped search placeholder clipping (`"Search token, name, ph"`) and eliminated transient sidebar width stretch when resizing from mobile to desktop. |

---

## [Merged] — PR #7: Editorial Paper & Hardware Theme Restyle

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `feat/editorial-hardware-theme` (branched from `main` at `c828051`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 11:11` | Design System | `styles.css` | Restyled full UI to warm editorial paper (`#F4F1EA`), cream cards (`#F9F7F2`), stone sidebar chassis (`#EAE5DA`), carbon ink (`#141413`), safety-orange accent (`#FF4D1C`), LED green (`#18A957`), matte obsidian dark mode (`#111214` / `#1F2126` / `#FF5A2B`), 2.5% SVG paper-grain overlay, vernier tick-ruler header edge, `1px` hairline borders, `Instrument Serif` + `Inter` + `JetBrains Mono` typography, and pill-shaped tactile buttons/badges. Kept light-on-white `@media print` and `prefers-reduced-motion`. | Match the visual theme of the requested portfolio reference (`portfolio-omega-three-dem7zk7z7k.vercel.app`). |
| `2026-12-22 11:12` | Branding & Fonts | `favicon.svg`, `manifest.webmanifest`, all 6 `.html` files, `js/ui.js` | Switched favicon/manifest colors to `#141413` / `#FF4D1C` / `#F4F1EA`; loaded `Instrument Serif` (normal + italic), `Inter`, and `JetBrains Mono` from Google Fonts; updated `theme-color` meta tags for light/dark; updated brand cross stroke to `#FF4D1C`; added italic orange-underlined headings on `index.html` and LED status eyebrow pill (`MEDIFLOW // V2.0.0`). | Ensures consistent editorial-hardware visual identity across browser tabs, PWA chrome, login, and all dashboards. |

---

## [Merged] — PR #6: Automated Tests, GitHub Actions CI, MIT License & Final Docs

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `chore/tests-ci-license-docs` (branched from `main` at `21c9c5a`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 11:04` | Automated Testing | `tests/store.test.mjs`, `tests/workflow.test.mjs` *(new)* | Added zero-dependency `node:test` suites covering DB initialization, corrupted JSON recovery, duplicate-token prevention, scoped reset, legacy/modern ID matching, CSV formula-injection neutralization (`CWE-1236`), backup export/validation/import, currency rounding, status badges, medication scheduling, allergy banners, and frozen catalog immutability. | Guards core security, data-integrity, and pricing rules against regressions. |
| `2026-12-22 11:04` | CI Automation | `.github/workflows/ci.yml` *(new)* | Added GitHub Actions workflow running `npm run check` and `npm test` on every PR and push to `main` (read-only `contents: read` permission). | Automates quality verification directly on GitHub. |
| `2026-12-22 11:04` | Licensing | `LICENSE` *(new)* | Added standard **MIT License** (`Copyright (c) 2026 Yuvaraj R`). | Repository had no license file. |
| `2026-12-22 11:04` | Documentation | `README.md` | Updated with CI & MIT badges, GitHub Pages live demo URL, full feature list, workflow diagram, testing instructions, complete file tree, and backend integration boundary notes. | Keeps documentation 100% aligned with the finished frontend application. |

---

## [Merged] — PR #5: Visual Polish, Inline SVGs, Dark Mode & PWA Metadata

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `feat/svg-darkmode-pwa` (branched from `main` at `fc3bfab`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 11:02` | Branding & PWA | `favicon.svg`, `manifest.webmanifest` *(new)* | Added custom navy/teal medical-cross + ECG SVG favicon and installable web app manifest (`display: standalone`). | Replaces blank browser tab icon and adds clean PWA metadata with zero external assets. |
| `2026-12-22 11:02` | Icons & SEO Meta | `index.html`, `reception.html`, `doctor.html`, `pharmacy.html`, `billing.html`, `patient.html` | Replaced OS-dependent emoji in logos, nav links, and vitals with crisp uniform inline SVG icons (`aria-hidden="true"`); added `<meta name="description">`, `theme-color`, favicon, and manifest links on all 6 pages. | Eliminates inconsistent emoji rendering across Windows/macOS/Linux/mobile and improves polish and metadata. |
| `2026-12-22 11:02` | Dark Mode & Footer | `js/ui.js`, `js/main.js`, `styles.css` | Added `initThemeToggle()` persisting light/dark preference (`mediflow_theme`) and respecting `prefers-color-scheme`; added WCAG-friendly `[data-theme="dark"]` palette tokens while keeping `@media print` white/ink; added consistent versioned `.app-footer` across dashboards; added `@media (prefers-reduced-motion: reduce)`. | Enhances visual ergonomics, accessibility for motion-sensitive users, and branding consistency. |

---

## [Merged] — PR #4: Complete Clinic Operations Features

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `feat/clinic-operations` (branched from `main` at `f8d6cb4`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 11:00` | Reception Operations | `reception.html`, `js/pages/reception.js` | Added queue search (`#rec-search`) + status filter (`#rec-status-filter`), **Cancel Visit** with confirmation modal (removes from Doctor/Pharmacy queues and marks `Cancelled`), and full **Appointment Scheduling** (`#appt-form`, `#appt-list`) with 1-click **Check In** → live token and **Cancel**. | Clinics need appointment booking, queue search/filtering, and safe cancellations—not just linear intake. |
| `2026-12-22 11:00` | Doctor Operations | `doctor.html`, `js/pages/doctor.js` | Added waiting queue search (`#doc-search`), **Reopen** toggle on reviewed discomfort reports, and **Consultation History** (`#doc-history-list`) displaying saved notes, vitals, prescribed meds, and **Re-print Rx**. | Doctors need to review prior consultations, re-print past prescriptions, and reopen follow-up reports. |
| `2026-12-22 11:00` | Pharmacy Inventory | `pharmacy.html`, `js/pages/pharmacy.js` | Added pending order search (`#ph-search`), **Medicine Inventory & Stock Alerts** (`#inventory-body`, `#low-stock-badge`), quick `+10`/`+25` restock buttons, **Add New Catalog Medicine** (`#inv-form`), and auto-stock decrement on dispense with shortage warnings. | Tracks stock levels realistically, prevents silent shortages, and dynamically feeds Doctor's prescription catalog. |
| `2026-12-22 11:00` | Billing & Data Portability | `billing.html`, `js/pages/billing.js` | Added invoice search + status filter, **Payment Method** selector (`Cash`, `Card`, `UPI / Bank Transfer`, `Insurance`) saved on receipts & CSV, formula-injection-safe **Export CSV**, **Backup JSON**, and schema-validated **Restore JSON**. | Enables real day-to-day billing filtering, payment tracking, safe reporting exports, and browser backup/restore. |
| `2026-12-22 11:00` | Patient Portal | `patient.html`, `js/pages/patient.js` | Added reminder filter (`All`/`Pending`/`Taken`) + **Remove**, **Visit & Prescription History** (`#patient-visits`) with **Print Rx**, and **My Invoices & Receipts** (`#patient-invoices`) with **Invoice/Receipt** print buttons. | Completes the Patient Portal with full visibility into visits, prescriptions, and billing status. |
| `2026-12-22 11:00` | Styles | `styles.css` | Added `.sr-only`, `.toolbar-row`, `.toolbar-input`, `.toolbar-select`, `.compact-btn`, `.billing-utility-bar`, and responsive `.inv-add-grid` layout. | Keeps new toolbars, inventory controls, and screen-reader labels polished across screen sizes. |

---

## [Merged] — PR #3: Modular ES Architecture & Storage Adapter

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `refactor/modular-es-modules` (branched from `main` at `babc2bd`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 10:56` | Architecture | `js/constants.js`, `js/store.js`, `js/ui.js`, `js/main.js`, `js/pages/*.js` *(new)*; `app.js` *(removed)* | Split monolithic `app.js` (~1,750 lines) into focused ES modules (`constants`, `store` adapter with backup export/import + CSV escaping helpers, shared `ui` helpers, `main` bootstrapper, and 6 per-portal page controllers). | Improves maintainability, enables clean unit testing in Node.js, isolates the `localStorage` adapter boundary for future backend swaps, and prepares the schema (`appointments`, `pharmacyInventory`, `schemaVersion`) for upcoming features. |
| `2026-12-22 10:57` | HTML Integration | `index.html`, `reception.html`, `doctor.html`, `pharmacy.html`, `billing.html`, `patient.html` | Switched from `<script src="app.js">` to `<script type="module" src="js/main.js">` and added `<noscript>` fallback messages. | Loads modular ES entry point natively with zero build tooling required. |
| `2026-12-22 10:57` | Verification Tooling | `package.json`, `scripts/verify.mjs` *(new)* | Added zero-dependency `package.json` (`"type": "module"`) and `scripts/verify.mjs` checking syntax of all JS/MJS files, forbidden unsafe APIs (`innerHTML`, `eval`, `document.write`, `alert`, `confirm`, `localStorage.clear`, `pushState`), HTML `<label for>` bindings, inline handlers, and `@media print` rules. | Gives fast, repeatable quality gates locally and in CI with zero `node_modules` installs. |

---

## [Merged] — PR #2: Vitals Intake, Structured Prescriptions, Itemized Billing & Printable Receipts

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `feat/vitals-prescriptions-receipts` (stacked on `fix/security-and-core-bugs` at `647ff7f`)

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 10:46` | Intake & Clinical Safety | `reception.html` | Added optional **Demographics & Triage Vitals** fields: Age (`0–120`), Sex, Known Allergies, Chief Complaint, Temperature (`°F`), BP (`systolic/diastolic`), and SpO₂ (`%`) with responsive 2- and 3-column rows and `<label for>` associations. | Previously no vitals, demographics, complaint, or allergy data could be captured during intake, leaving Doctor and Pharmacy without essential clinical context. |
| `2026-12-22 10:46` | Clinical Safety & Rx UX | `doctor.html` | Added Chief Complaint field (`#p-complaint`), high-visibility Allergy Alert banner (`#p-allergies`), structured multi-row prescription builder (`#med-items-container`, `#add-med-row`, `<datalist id="med-catalog">`), live **Estimated Pharmacy Total** (`#rx-estimate-total`), and **Print Prescription** button (`#btn-print-rx`). Replaced the free-text `#medicines` textarea. | Free-text prescriptions could not be itemized or accurately priced, and allergies had no visual warning for prescribers. |
| `2026-12-22 10:46` | Pharmacy Safety & Dispensing | `pharmacy.html` | Added Allergy Alert banner (`#ph-allergies`), selectable medicine checklist heading, live **Dispensing Bill Total** (`#ph-order-total`), and **Print Slip** button (`#btn-print-slip`). | Pharmacists need allergy alerts, ability to skip out-of-stock medicines when billing, and printable dispensing slips. |
| `2026-12-22 10:46` | Layout & Print Styles | `styles.css` | Added styles for `.form-row`, `.form-row-3`, `.allergy-banner.has-allergy`, `.med-builder-row` (responsive grid), `.rx-total-bar`, `.btn-outline`, `.medicine-item-check`, `.invoice-item-list`, `.billing-actions`, and complete `@media print` styling for `.print-sheet`. | Keeps complex intake/Rx controls clean on desktop and mobile while ensuring crisp, chrome-free clinical printouts with zero popups. |
| `2026-12-22 10:47` | Validation, Pricing & Printing | `app.js` | Added `roundMoney()`/`formatMoney()`, `MEDICATION_CATALOG` (8 demo generics with default dose & unit price), `RX_FREQUENCIES`, `formatAllergyBanner()`, `formatMedSchedule()`, and safe `printDocument()` helper (`el()`/`textContent`, cleans up on `afterprint`). Added `value`, `checked`, and `dataset` support to `el()`. Added validation for optional Age, Temp, BP, and SpO₂ with honest `Not recorded`/`Pending triage` fallbacks. Built dynamic multi-row Rx editor with auto-fill, unique `id`/`for` per generated row, and live estimate. Added Pharmacy selective checkboxes with exact itemized billing (keeping `$45.50` fallback for legacy unpriced PR #1 orders). Rendered itemized breakdowns in Billing with **Print Invoice** (`PENDING`) / **Print Receipt** (`PAID`) buttons on every row. | Eliminated hardcoded pharmacy billing (`$45.50`), prevented misleading defaults or floating-point rounding drift (`$0.30000000000000004`), enabled XSS-safe printing without popups, and preserved backwards compatibility with PR #1 records. |
| `2026-12-22 10:47` | Accessibility Fix | `doctor.html`, `styles.css`, `app.js` | Converted `#rx-builder-label` from `<label>` (on a non-labelable `<div>`) to `<span class="group-label">` with `role="group"` on `#med-items-container`; generated unique `id`/`for` pairs for every dynamic medication row field. | Caught by automated accessibility check so all `<label>` tags strictly associate with real form controls. |
| `2026-12-22 10:47` | Documentation | `README.md` | Documented demographics/allergies/vitals intake, structured prescriptions with itemized billing, and printable clinical sheets. | Keep repository docs aligned with new capabilities. |
| `2026-12-22 10:48` | Verification | `node --check` + `verify-pr2.js` | Ran `node --check app.js`, static security/print CSS/HTML label checks, and DOM-mock smoke tests covering bad-BP rejection, honest blank fallbacks, allergy banner highlighting, catalog auto-pricing, `Print Prescription` XSS escaping + `afterprint` cleanup, selective dispensing (`$15.50 → $3.00`), legacy `$45.50` fallback, itemized Billing display, `Print Invoice`/`Print Receipt` stamps, and full `Waiting → Consulted → Dispensed → Completed` lifecycle. All passed. | Confirmed PR #2 features work end-to-end with zero regressions against PR #1. |

---

## [Merged] — PR #1: Security, Core Bug Fixes, Accessibility & Documentation

**Date:** `2026-12-22` (IST, `UTC+05:30`)  
**Branch:** `fix/security-and-core-bugs` (branched from `main` at `7822beb`)  
**Base Review Time:** `2026-12-22 10:36 – 10:38 IST`

| Timestamp (IST) | Area / Category | Files Changed | What Changed | Why It Was Needed |
| :--- | :--- | :--- | :--- | :--- |
| `2026-12-22 10:39` | Security & Repo Hygiene | `.gitignore` *(new)* | Added standard ignores for OS files (`.DS_Store`, `Thumbs.db`, `desktop.ini`), logs, `node_modules/`, and editor folders (`.vscode/`, `.idea/`). | Keeps temporary OS/editor files out of future commits and pull requests. |
| `2026-12-22 10:39` | Transparency, Form Validation & Copy | `index.html` | Added visible frontend-prototype disclaimer banner; added **Billing** to the confidential staff-accounts note; added `autocomplete` attributes and `minlength` constraints (`6` on login password, `8` on registration password, `2` on full name); marked decorative emoji `aria-hidden="true"`. | Users must clearly know no real PHI should be entered without a backend; Billing was missing from the staff note; autocomplete and length rules improve usability and baseline input hygiene. |
| `2026-12-22 10:39` | Bug Fix & Accessibility | `reception.html` | Replaced hardcoded KPI values (`42`, `A-42`, `8`) with dynamic placeholders bound to `#stat-registered`, `#stat-current-token`, and `#stat-waiting`; added proper `<label for="...">` tags to all intake fields; updated consultation dropdown labels with fees (`$125` / `$200`); added `aria-label`, `aria-expanded`, `aria-controls`, `aria-current="page"`, and `aria-hidden="true"` attributes. | Previously KPIs never matched `tokenCounter` (`40`) or actual queue data, and placeholder-only inputs hurt keyboard and screen-reader usability. |
| `2026-12-22 10:39` | Feature & Accessibility | `doctor.html` | Added `#doctor-reports` card with `#report-count` badge to display patient discomfort reports; added `aria-live="polite"` to `#active-token`; standardized `—` placeholders and sidebar/icon ARIA attributes; replaced inline `style="margin-top: 24px;"` with `.spaced-form`. | Discomfort reports from `patient.html` previously had nowhere to appear; ARIA live region announces selected token changes for assistive tech. |
| `2026-12-22 10:39` | Feature & Accessibility | `pharmacy.html` | Added `#ph-notes` box to display doctor's clinical notes alongside prescribed medicines; added `aria-live="polite"` to `#pharmacy-status`; added `type="button"` and sidebar/icon ARIA attributes; replaced inline styles with CSS classes. | Clinical notes were previously discarded before reaching Pharmacy; consistent button types and ARIA improve accessibility. |
| `2026-12-22 10:39` | Layout & Safety | `billing.html` | Moved `#reset-db-btn` ("Reset Demo Data") cleanly into the **Patient Invoices** `.card-header-flex` in HTML (with `.btn-danger`) instead of dynamically injecting it into `.top-header`; added sidebar/icon ARIA attributes. | Injecting the button as a 3rd flex child of `.top-header` broke header alignment (pushing the user profile to the center) and hid the destructive control from the page markup. |
| `2026-12-22 10:39` | Feature & Accessibility | `patient.html` | Added missing `for="pain-level"` and `for="symptom-desc"` attributes on form labels; added `#patient-report-history` section to show submitted reports; added `#patient-profile-name` ID and sidebar/icon ARIA attributes. | Unlinked `<label>` tags break click-to-focus and screen-reader association; patients previously got no confirmation history after submitting discomfort reports. |
| `2026-12-22 10:40` | Design System, Responsive UI & A11y | `styles.css` | Added `--danger`, `--danger-hover`, `--info`, and `--shadow-lg` variables; added `:focus-visible` outlines; styled `<button class="queue-item">` cleanly; added `white-space: pre-wrap` on `.medicine-details span` and `.notes-box`; added `.badge.dispensed`, severity badges, `.med-taken`, `.empty-state`, `.sub-text`, `.prototype-banner`, `.toast-container`/`.toast`, `.modal-backdrop`/`.modal-card`, `.report-item`; fixed mobile sidebar layout under `@media (max-width: 768px)` and switched `.app-layout` to `min-height: 100vh`. | Eliminated inline red button styling (`#dc2626`), prevented multiline prescriptions from collapsing onto one line, fixed cramped fixed-width sidebar on small screens, and styled the new non-blocking toasts and confirmation modal. |
| `2026-12-22 10:40` | Security (XSS Fix) | `app.js` | Replaced **all 5 `innerHTML` / `innerHTML +=` template interpolations** and the Patient inline `onclick` handler with a safe `el()` DOM builder using `textContent` and `DocumentFragment`. | User-controlled input (patient name, phone, clinical notes, prescription text, discomfort symptoms) previously allowed stored/DOM XSS execution and caused O(n²) DOM re-parsing inside loops. |
| `2026-12-22 10:40` | Security (Storage Hygiene) | `app.js` | Replaced `localStorage.clear()` with scoped `resetMediFlowDB()` that removes only MediFlow's own keys (plus legacy `billStats`) after an accessible confirmation modal; ensured patient registration saves profile data **without** storing plaintext passwords in `localStorage`; added an allowlist check (`ALLOWED_ROLES`) before portal navigation. | `localStorage.clear()` silently wiped unrelated apps' data on the same origin with no confirmation; storing plaintext passwords in `localStorage` is unsafe even in a demo. |
| `2026-12-22 10:40` | Data Integrity & Bug Fixes | `app.js` | Added safe `try/catch` + type checks in `getDB()`/`setDB()`; replaced naive `parseInt()` with radix-10 `getCurrentTokenNumber()` that scans existing `A-*` tokens to prevent duplicate tokens; switched Doctor, Pharmacy, and Billing from array-index selection to unique `visitId`/`invoiceId` lookups with null checks; added `window.addEventListener('storage', ...)` for live cross-tab sync. | Corrupted/partial `localStorage` previously crashed the app; shifting queues in another browser tab could mutate the wrong patient or throw a `TypeError`; separate tabs didn't auto-update. |
| `2026-12-22 10:40` | Workflow Accuracy | `app.js` | Replaced hardcoded vitals/demographics (`35/U`, `98.4°F`, `120/80`, `99%`) with `Not recorded` / `Pending triage`; saved doctor's `clinicalNotes` to `receptionQ` and `pharmacyQ`; replaced hardcoded `$125.00` fee with `CONSULTATION_FEES` (`general: $125`, `specialist: $200`); derived Billing stats directly from `billingQ` (ignoring legacy `billStats`); progressed `receptionQ` status through `Waiting → Consulted → Dispensed → Completed` (only completing once no pending doctor, pharmacy, or billing items remain); persisted medication reminder `taken` state, appended dispensed meds to reminders, and routed patient discomfort reports to Doctor Dashboard. | Prevented fabricated clinical data from appearing as real vitals, eliminated clinical-note data loss, stopped billing totals from drifting out of sync, and connected the previously isolated Patient Portal into the workflow. |
| `2026-12-22 10:40` | UX & Accessibility | `app.js` | Replaced all 12 blocking `alert()` / `confirm()` calls with non-blocking `showToast()` notifications and an accessible `showConfirm()` modal (`role="alertdialog"`, Escape support, focus restore); replaced the broken `history.pushState`/`popstate` back-button loop with a `beforeunload` guard active only when a form has unsaved edits; updated `#toggle-sidebar` to sync `aria-expanded`; converted queue items to keyboard-operable `<button type="button">` elements with `aria-pressed`. | Blocking browser dialogs feel jarring and hurt UX; the old `popstate` trap triggered even when forms were empty and required double-back clicks; clickable `<div>` items were unreachable via keyboard. |
| `2026-12-22 10:41` | Documentation | `README.md` *(new)* | Added project overview, ASCII workflow diagram, feature summary, prototype privacy disclaimer, local run instructions, GitHub Pages deployment tip, file structure, and roadmap. | Repository had no `README.md`, making it hard for reviewers or contributors to understand setup, scope, and prototype limitations. |
| `2026-12-22 10:41` | Verification | `node --check` + local smoke tests | Verified `app.js` syntax with Node.js `v24.15.0` and ran automated DOM-mock smoke tests covering static checks (zero `innerHTML`, `alert`, `confirm`, `localStorage.clear`, `pushState`, and valid `<label for>` bindings), XSS escaping, corrupted JSON recovery, token uniqueness, dirty-form guard, ID-based stale-index safety, specialist fee (`$200`), full lifecycle progression, cross-tab sync, patient reminders/reports, and cancel/scoped reset modal behavior. All checks passed. | Confirmed the refactor works end-to-end without introducing syntax, security, or workflow regressions prior to opening the PR. |
| `2026-12-22 10:41` | Auditability | `CHANGELOG.md` *(new)* | Recorded every change with exact timestamp, affected file, technical detail, and rationale. | Requested explicitly to maintain a clear, time-stamped record of what changed and why. |

---

## Remaining Follow-Ups (Not Included in This PR)

- Real backend API, hashed authentication, sessions/JWTs, and role-based access control (RBAC).
- Capturing actual patient demographics, allergies, and vitals during intake/triage.
- Structured medication line items with unit pricing, search/filter, printable prescriptions/receipts, and CSV export.
- Splitting `app.js` into ES modules (or migrating to Vite + TypeScript) and adding Playwright E2E CI via GitHub Actions.
- Adding a repository `LICENSE`, GitHub description/topics, and enabling GitHub Pages.
