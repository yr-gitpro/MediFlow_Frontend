document.addEventListener('DOMContentLoaded', () => {
    'use strict';

    // --- 1. CONSTANTS & STORAGE SCHEMA ---
    const STORAGE_KEYS = Object.freeze({
        init: 'mediflow_db_init',
        receptionQ: 'receptionQ',
        doctorQ: 'doctorQ',
        pharmacyQ: 'pharmacyQ',
        billingQ: 'billingQ',
        tokenCounter: 'tokenCounter',
        medReminders: 'medReminders',
        patientReports: 'patientReports',
        registeredPatients: 'registeredPatients',
    });

    const LEGACY_KEYS = Object.freeze(['billStats']);
    const MEDIFLOW_KEY_SET = new Set([...Object.values(STORAGE_KEYS), ...LEGACY_KEYS]);

    const CONSULTATION_FEES = Object.freeze({
        general: 125.00,
        specialist: 200.00,
    });
    const PHARMACY_DEFAULT_FEE = 45.50;
    const DEFAULT_TOKEN_BASE = 40;

    const roundMoney = (n) => Math.round((Number(n) || 0) * 100) / 100;
    const formatMoney = (n) => `$${roundMoney(n).toFixed(2)}`;

    const MEDICATION_CATALOG = Object.freeze([
        { name: 'Paracetamol 500mg', dose: '500mg', unitPrice: 0.50 },
        { name: 'Amoxicillin 500mg', dose: '500mg', unitPrice: 1.25 },
        { name: 'Ibuprofen 400mg', dose: '400mg', unitPrice: 0.75 },
        { name: 'Cetirizine 10mg', dose: '10mg', unitPrice: 0.60 },
        { name: 'Omeprazole 20mg', dose: '20mg', unitPrice: 1.10 },
        { name: 'Azithromycin 250mg', dose: '250mg', unitPrice: 2.50 },
        { name: 'ORS Sachet', dose: '1 sachet', unitPrice: 0.80 },
        { name: 'Metformin 500mg', dose: '500mg', unitPrice: 0.90 },
    ]);

    const RX_FREQUENCIES = Object.freeze([
        'Once daily',
        'Twice daily',
        'Three times daily',
        'Every 8 hours',
        'As needed',
    ]);

    const DEFAULT_REMINDERS = Object.freeze([
        {
            id: 'demo-med-1',
            name: 'Paracetamol 500mg',
            schedule: 'After Breakfast - 09:00 AM',
            taken: false,
            source: 'Demo',
        },
    ]);

    const PAIN_LABELS = Object.freeze({
        mild: 'Mild Discomfort',
        moderate: 'Moderate Pain',
        severe: 'Severe - Need Follow-up',
    });

    // --- 2. SAFE DOM BUILDER & UI HELPERS ---
    const el = (tag, options = {}, ...children) => {
        const node = document.createElement(tag);
        if (options.className) node.className = options.className;
        if (options.text !== undefined) node.textContent = String(options.text);
        if (options.type) node.type = options.type;
        if (options.id) node.id = options.id;
        if (options.value !== undefined) node.value = String(options.value);
        if (options.checked !== undefined) node.checked = Boolean(options.checked);
        if (options.disabled !== undefined) node.disabled = Boolean(options.disabled);
        if (options.dataset) {
            Object.entries(options.dataset).forEach(([k, v]) => {
                if (v !== undefined && v !== null && node.dataset) node.dataset[k] = String(v);
            });
        }
        if (options.attrs) {
            Object.entries(options.attrs).forEach(([k, v]) => {
                if (v !== undefined && v !== null) node.setAttribute(k, String(v));
            });
        }
        if (options.on) {
            Object.entries(options.on).forEach(([evt, handler]) => {
                node.addEventListener(evt, handler);
            });
        }
        children.flat().forEach((child) => {
            if (child === null || child === undefined || child === false) return;
            node.appendChild(
                typeof child === 'string' || typeof child === 'number'
                    ? document.createTextNode(String(child))
                    : child
            );
        });
        return node;
    };

    const getToastContainer = () => {
        let container = document.getElementById('toast-container');
        if (!container) {
            container = el('div', {
                id: 'toast-container',
                className: 'toast-container',
                attrs: { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'false' },
            });
            document.body.appendChild(container);
        }
        return container;
    };

    const showToast = (message, type = 'info') => {
        const container = getToastContainer();
        const closeBtn = el('button', {
            type: 'button',
            className: 'toast-close',
            text: '×',
            attrs: { 'aria-label': 'Dismiss notification' },
        });
        const toast = el('div', { className: `toast toast-${type}` }, el('span', { text: message }), closeBtn);

        let removed = false;
        const remove = () => {
            if (removed) return;
            removed = true;
            toast.remove();
        };

        closeBtn.addEventListener('click', remove);
        container.appendChild(toast);
        window.setTimeout(remove, 4000);
    };

    const showConfirm = ({
        title = 'Confirm Action',
        message = 'Are you sure you want to continue?',
        confirmLabel = 'Confirm',
        cancelLabel = 'Cancel',
        danger = false,
    } = {}) => new Promise((resolve) => {
        const prevFocus = document.activeElement;
        const titleId = `modal-title-${Date.now()}`;
        const descId = `modal-desc-${Date.now()}`;

        const cancelBtn = el('button', {
            type: 'button',
            className: 'btn-small btn-secondary',
            text: cancelLabel,
        });
        const confirmBtn = el('button', {
            type: 'button',
            className: `btn-small${danger ? ' btn-danger' : ''}`,
            text: confirmLabel,
        });

        const backdrop = el(
            'div',
            {
                className: 'modal-backdrop',
                attrs: { role: 'presentation' },
            },
            el(
                'div',
                {
                    className: 'modal-card',
                    attrs: {
                        role: 'alertdialog',
                        'aria-modal': 'true',
                        'aria-labelledby': titleId,
                        'aria-describedby': descId,
                    },
                },
                el('h2', { id: titleId, text: title }),
                el('p', { id: descId, text: message }),
                el('div', { className: 'modal-actions' }, cancelBtn, confirmBtn)
            )
        );

        let settled = false;
        const cleanup = (result) => {
            if (settled) return;
            settled = true;
            document.removeEventListener('keydown', onKeyDown);
            backdrop.remove();
            if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
            resolve(result);
        };

        const onKeyDown = (e) => {
            if (e.key === 'Escape') cleanup(false);
        };

        cancelBtn.addEventListener('click', () => cleanup(false));
        confirmBtn.addEventListener('click', () => cleanup(true));
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) cleanup(false);
        });
        document.addEventListener('keydown', onKeyDown);

        document.body.appendChild(backdrop);
        (danger ? cancelBtn : confirmBtn).focus();
    });

    const formatAllergyBanner = (bannerEl, allergies, hasPatient) => {
        if (!bannerEl) return;
        const clean = typeof allergies === 'string' ? allergies.trim() : '';
        if (!hasPatient) {
            bannerEl.className = 'allergy-banner';
            bannerEl.textContent = 'Allergies: None selected';
            return;
        }
        if (clean) {
            bannerEl.className = 'allergy-banner has-allergy';
            bannerEl.textContent = `⚠ Allergy Alert: ${clean}`;
        } else {
            bannerEl.className = 'allergy-banner';
            bannerEl.textContent = 'Allergies: None reported';
        }
    };

    const formatMedSchedule = (m) => {
        if (!m) return 'As directed';
        const parts = [];
        if (m.dose) parts.push(m.dose);
        if (m.frequency) parts.push(m.frequency);
        if (m.days) parts.push(`${m.days} day${Number(m.days) === 1 ? '' : 's'}`);
        if (m.qty) parts.push(`Qty: ${m.qty}`);
        return parts.length > 0 ? parts.join(' · ') : 'As directed';
    };

    const isPricedMed = (m) => m && m.unitPrice !== undefined && m.unitPrice !== null && Number.isFinite(Number(m.unitPrice));

    const printDocument = ({
        docType = 'Document',
        statusText = '',
        metaRows = [],
        allergies = '',
        notes = '',
        columns = [],
        rows = [],
        totalLabel = '',
        totalAmount = null,
        footerNote = 'MediFlow Healthcare Management — Prototype Demo Printout',
    } = {}) => {
        document.getElementById('print-sheet')?.remove();

        const headerRight = el(
            'div',
            { className: 'print-doc-meta' },
            el('div', { className: 'print-doc-type', text: docType }),
            statusText ? el('span', { className: 'print-stamp', text: statusText }) : null
        );

        const metaGrid = el(
            'div',
            { className: 'print-meta-grid' },
            metaRows.map(([label, val]) => el('div', {}, el('strong', { text: `${label}: ` }), String(val ?? '—')))
        );

        const tableHead = el(
            'thead',
            {},
            el('tr', {}, columns.map((col) => el('th', { text: col })))
        );
        const tableBody = el(
            'tbody',
            {},
            rows.map((cells) => el('tr', {}, cells.map((cell) => el('td', { text: String(cell ?? '—') }))))
        );

        const sheet = el(
            'section',
            { id: 'print-sheet', className: 'print-sheet', attrs: { 'aria-hidden': 'true' } },
            el(
                'div',
                { className: 'print-header' },
                el(
                    'div',
                    {},
                    el('div', { className: 'print-brand', text: '⚕️ MediFlow Clinic' }),
                    el('div', { className: 'print-brand-sub', text: `Printed: ${formatDateTime(new Date())}` })
                ),
                headerRight
            ),
            metaGrid,
            allergies && allergies.trim()
                ? el('div', { className: 'print-allergy', text: `Allergy Alert: ${allergies.trim()}` })
                : null,
            notes && notes.trim()
                ? el('div', { className: 'print-notes' }, el('strong', { text: 'Clinical Notes: ' }), notes.trim())
                : null,
            el('table', { className: 'print-table' }, tableHead, tableBody),
            totalAmount !== null
                ? el(
                    'div',
                    { className: 'print-total-row' },
                    el('span', { text: totalLabel || 'Total' }),
                    el('span', { text: formatMoney(totalAmount) })
                )
                : null,
            el('div', { className: 'print-footer', text: footerNote })
        );

        document.body.appendChild(sheet);

        const cleanup = () => {
            sheet.remove();
            window.removeEventListener('afterprint', cleanup);
        };
        window.addEventListener('afterprint', cleanup);

        if (typeof window.print === 'function') {
            window.print();
        }
    };

    // --- 3. SAFE LOCAL DATABASE HELPERS ---
    const getDB = (key, fallback = []) => {
        try {
            const raw = localStorage.getItem(key);
            if (raw === null) return Array.isArray(fallback) ? [...fallback] : fallback;
            const parsed = JSON.parse(raw);
            if (Array.isArray(fallback)) {
                return Array.isArray(parsed) ? parsed : [...fallback];
            }
            if (parsed === null || typeof parsed !== typeof fallback) return fallback;
            return parsed;
        } catch {
            return Array.isArray(fallback) ? [...fallback] : fallback;
        }
    };

    const setDB = (key, data) => {
        try {
            localStorage.setItem(key, JSON.stringify(data));
            return true;
        } catch {
            showToast('Unable to save changes: browser storage may be full or blocked.', 'error');
            return false;
        }
    };

    const initDatabase = () => {
        if (localStorage.getItem(STORAGE_KEYS.receptionQ) === null) setDB(STORAGE_KEYS.receptionQ, []);
        if (localStorage.getItem(STORAGE_KEYS.doctorQ) === null) setDB(STORAGE_KEYS.doctorQ, []);
        if (localStorage.getItem(STORAGE_KEYS.pharmacyQ) === null) setDB(STORAGE_KEYS.pharmacyQ, []);
        if (localStorage.getItem(STORAGE_KEYS.billingQ) === null) setDB(STORAGE_KEYS.billingQ, []);
        if (localStorage.getItem(STORAGE_KEYS.patientReports) === null) setDB(STORAGE_KEYS.patientReports, []);
        if (localStorage.getItem(STORAGE_KEYS.registeredPatients) === null) setDB(STORAGE_KEYS.registeredPatients, []);
        if (localStorage.getItem(STORAGE_KEYS.medReminders) === null) setDB(STORAGE_KEYS.medReminders, DEFAULT_REMINDERS);
        if (localStorage.getItem(STORAGE_KEYS.tokenCounter) === null) {
            localStorage.setItem(STORAGE_KEYS.tokenCounter, String(DEFAULT_TOKEN_BASE));
        }
        localStorage.setItem(STORAGE_KEYS.init, 'true');
    };
    initDatabase();

    const resetMediFlowDB = () => {
        MEDIFLOW_KEY_SET.forEach((key) => localStorage.removeItem(key));
        initDatabase();
    };

    const getRecordId = (record) => (record && (record.id || record.visitId || record.token)) || '';
    const getInvoiceKey = (invoice, fallbackIdx) => (invoice && invoice.id) || `legacy-${invoice?.token || 'inv'}-${invoice?.desc || 'item'}-${fallbackIdx}`;
    const createUniqueId = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const getCurrentTokenNumber = (recQ) => {
        const storedRaw = localStorage.getItem(STORAGE_KEYS.tokenCounter);
        const storedNum = Number.parseInt(storedRaw ?? '', 10);
        let highest = Number.isFinite(storedNum) && storedNum >= 0 ? storedNum : DEFAULT_TOKEN_BASE;
        recQ.forEach((item) => {
            const match = typeof item?.token === 'string' ? /^A-(\d+)$/.exec(item.token) : null;
            if (match) {
                const n = Number.parseInt(match[1], 10);
                if (Number.isFinite(n) && n > highest) highest = n;
            }
        });
        return highest;
    };

    const allocateNextToken = (recQ) => {
        const next = getCurrentTokenNumber(recQ) + 1;
        localStorage.setItem(STORAGE_KEYS.tokenCounter, String(next));
        return `A-${next}`;
    };

    const formatTime = (isoOrDate = new Date()) => {
        const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
        if (Number.isNaN(date.getTime())) return '—';
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    };

    const formatDateTime = (isoOrDate) => {
        const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
        if (Number.isNaN(date.getTime())) return '—';
        return date.toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    };

    const statusBadgeClass = (status) => {
        switch (status) {
            case 'Waiting': return 'waiting';
            case 'Consulted': return 'consulting';
            case 'Dispensed': return 'dispensed';
            case 'Completed':
            case 'Paid':
                return 'paid';
            default:
                return 'waiting';
        }
    };

    const updateReceptionStatus = (recQ, matchId, token, newStatus, extra = {}) => {
        const idx = recQ.findIndex(
            (r) => (matchId && getRecordId(r) === matchId) || (token && r.token === token)
        );
        if (idx > -1) {
            recQ[idx] = { ...recQ[idx], ...extra, status: newStatus };
            return true;
        }
        return false;
    };

    // --- 4. DIRTY-FORM UNSAVED CHANGES GUARD ---
    const dirtyForms = new Set();
    const registerDirtyTracking = (form) => {
        if (!form) return;
        const markDirty = () => dirtyForms.add(form.id || form);
        const clearDirty = () => dirtyForms.delete(form.id || form);
        form.addEventListener('input', markDirty);
        form.addEventListener('change', markDirty);
        form.addEventListener('reset', clearDirty);
        return clearDirty;
    };

    window.addEventListener('beforeunload', (e) => {
        if (dirtyForms.size > 0) {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    // --- 5. GLOBAL SIDEBAR ---
    const sidebarToggle = document.getElementById('toggle-sidebar');
    const sidebar = document.getElementById('sidebar');
    if (sidebarToggle && sidebar) {
        sidebarToggle.addEventListener('click', () => {
            const isCollapsed = sidebar.classList.toggle('collapsed');
            sidebarToggle.setAttribute('aria-expanded', String(!isCollapsed));
        });
    }

    // Track cross-tab refresh callbacks for the active page
    const storageRefreshers = [];
    window.addEventListener('storage', (e) => {
        if (e.key === null || MEDIFLOW_KEY_SET.has(e.key)) {
            storageRefreshers.forEach((fn) => fn());
        }
    });

    // --- 6. LOGIN & PATIENT REGISTRATION ---
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const loginView = document.getElementById('login-view');
    const registerView = document.getElementById('register-view');
    const ALLOWED_ROLES = new Set(['patient', 'reception', 'doctor', 'pharmacy', 'billing']);

    document.getElementById('show-register')?.addEventListener('click', (e) => {
        e.preventDefault();
        loginView.style.display = 'none';
        registerView.style.display = 'block';
    });

    document.getElementById('show-login')?.addEventListener('click', (e) => {
        e.preventDefault();
        registerView.style.display = 'none';
        loginView.style.display = 'block';
    });

    if (loginForm) {
        loginForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const role = document.getElementById('role').value;
            if (!ALLOWED_ROLES.has(role)) {
                showToast('Please select a valid dashboard portal.', 'error');
                return;
            }
            // Prototype navigation only: real authentication requires a backend service.
            window.location.href = `${role}.html`;
        });
    }

    if (registerForm) {
        registerForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const name = document.getElementById('reg-name').value.trim();
            const email = document.getElementById('reg-email').value.trim().toLowerCase();
            const phone = document.getElementById('reg-phone').value.trim();
            const password = document.getElementById('reg-password').value;

            if (name.length < 2) {
                showToast('Please enter your full name (at least 2 characters).', 'error');
                return;
            }
            if (!/^\d{10}$/.test(phone)) {
                showToast('Please enter a valid 10-digit mobile number.', 'error');
                return;
            }
            if (password.length < 8) {
                showToast('Password must be at least 8 characters long.', 'error');
                return;
            }

            const patients = getDB(STORAGE_KEYS.registeredPatients, []);
            if (patients.some((p) => p.email === email)) {
                showToast('An account with this email already exists in this demo browser.', 'warning');
                return;
            }

            // Intentionally do NOT store plaintext passwords in localStorage.
            patients.push({
                id: createUniqueId('pat'),
                name,
                email,
                phone,
                createdAt: new Date().toISOString(),
            });
            if (!setDB(STORAGE_KEYS.registeredPatients, patients)) return;

            registerForm.reset();
            registerView.style.display = 'none';
            loginView.style.display = 'block';
            document.getElementById('role').value = 'patient';
            const loginEmail = document.getElementById('email');
            if (loginEmail) loginEmail.value = email;
            showToast('Patient profile created (demo mode — password not stored). You can sign in now.', 'success');
        });
    }

    // --- 7. RECEPTION MODULE ---
    const queueBody = document.getElementById('queue-body');
    if (queueBody) {
        const regForm = document.getElementById('reg-form');
        const clearRegDirty = registerDirtyTracking(regForm);

        const renderReception = () => {
            const recQ = getDB(STORAGE_KEYS.receptionQ, []);
            const statRegistered = document.getElementById('stat-registered');
            const statCurrentToken = document.getElementById('stat-current-token');
            const statWaiting = document.getElementById('stat-waiting');

            const waitingCount = recQ.filter((p) => p.status === 'Waiting').length;
            const latestToken = recQ.length > 0 ? recQ[recQ.length - 1].token : '—';

            if (statRegistered) statRegistered.textContent = String(recQ.length);
            if (statCurrentToken) statCurrentToken.textContent = latestToken;
            if (statWaiting) statWaiting.textContent = String(waitingCount);

            const fragment = document.createDocumentFragment();
            if (recQ.length === 0) {
                fragment.appendChild(
                    el('tr', {}, el('td', { className: 'empty-state', text: 'No patients registered yet.', attrs: { colspan: '4' } }))
                );
            } else {
                recQ.forEach((p) => {
                    const statusText = p.status || 'Waiting';
                    const badgeClass = statusBadgeClass(statusText);
                    fragment.appendChild(
                        el(
                            'tr',
                            {},
                            el('td', {}, el('strong', { text: p.token || '—' })),
                            el('td', {}, p.name || 'Unnamed', el('span', { className: 'sub-text', text: p.phone || '—' })),
                            el('td', { text: p.time || '—' }),
                            el('td', {}, el('span', { className: `badge ${badgeClass}`, text: statusText }))
                        )
                    );
                });
            }
            queueBody.replaceChildren(fragment);
        };

        renderReception();
        storageRefreshers.push(renderReception);

        regForm?.addEventListener('submit', (e) => {
            e.preventDefault();

            const name = document.getElementById('patient-name').value.trim();
            const phone = document.getElementById('patient-phone').value.trim();
            const type = document.getElementById('consultation-type').value;
            const ageRaw = (document.getElementById('patient-age')?.value ?? '').trim();
            const sex = (document.getElementById('patient-sex')?.value ?? '').trim();
            const allergies = (document.getElementById('patient-allergies')?.value ?? '').trim();
            const complaint = (document.getElementById('patient-complaint')?.value ?? '').trim();
            const tempRaw = (document.getElementById('vital-temp')?.value ?? '').trim();
            const bpRaw = (document.getElementById('vital-bp')?.value ?? '').trim();
            const spo2Raw = (document.getElementById('vital-spo2')?.value ?? '').trim();

            if (name.length < 2) {
                showToast('Please enter a valid patient name (at least 2 characters).', 'error');
                return;
            }
            if (!/^\d{10}$/.test(phone)) {
                showToast('Please enter a valid 10-digit mobile number containing only digits.', 'error');
                return;
            }
            if (ageRaw !== '') {
                const ageNum = Number(ageRaw);
                if (!Number.isInteger(ageNum) || ageNum < 0 || ageNum > 120) {
                    showToast('Age must be a whole number between 0 and 120.', 'error');
                    return;
                }
            }
            if (tempRaw !== '') {
                const tempNum = Number(tempRaw);
                if (!Number.isFinite(tempNum) || tempNum < 90 || tempNum > 110) {
                    showToast('Temperature must be between 90°F and 110°F.', 'error');
                    return;
                }
            }
            if (bpRaw !== '' && !/^\d{2,3}\/\d{2,3}$/.test(bpRaw)) {
                showToast('Blood pressure must use systolic/diastolic format (e.g. 120/80).', 'error');
                return;
            }
            if (spo2Raw !== '') {
                const spo2Num = Number(spo2Raw);
                if (!Number.isFinite(spo2Num) || spo2Num < 50 || spo2Num > 100) {
                    showToast('SpO₂ must be between 50% and 100%.', 'error');
                    return;
                }
            }

            const ageSexParts = [];
            if (ageRaw !== '') ageSexParts.push(ageRaw);
            if (sex) ageSexParts.push(sex);
            const ageSexDisplay = ageSexParts.length > 0 ? ageSexParts.join(' / ') : 'Not recorded';
            const tempDisplay = tempRaw !== '' ? `${Number(tempRaw).toFixed(1)}°F` : 'Pending triage';
            const bpDisplay = bpRaw !== '' ? `${bpRaw} mmHg` : 'Pending triage';
            const spo2Display = spo2Raw !== '' ? `${Math.round(Number(spo2Raw))}%` : 'Pending triage';

            const recQ = getDB(STORAGE_KEYS.receptionQ, []);
            const docQ = getDB(STORAGE_KEYS.doctorQ, []);
            const token = allocateNextToken(recQ);
            const visitId = createUniqueId(token);
            const now = new Date();
            const typeLabel = type === 'specialist' ? 'Specialist' : 'General Checkup';

            recQ.push({
                id: visitId,
                token,
                name,
                phone,
                type,
                age: ageSexDisplay,
                allergies,
                complaint,
                temp: tempDisplay,
                bp: bpDisplay,
                spo2: spo2Display,
                time: formatTime(now),
                createdAt: now.toISOString(),
                status: 'Waiting',
            });

            docQ.push({
                id: visitId,
                token,
                name,
                type,
                age: ageSexDisplay,
                allergies,
                complaint: complaint || 'Not recorded',
                history: `Phone: ${phone} | Type: ${typeLabel}`,
                temp: tempDisplay,
                bp: bpDisplay,
                spo2: spo2Display,
            });

            if (!setDB(STORAGE_KEYS.receptionQ, recQ) || !setDB(STORAGE_KEYS.doctorQ, docQ)) return;

            regForm.reset();
            clearRegDirty?.();
            renderReception();
            showToast(`${name} registered and sent to Doctor queue. Token: ${token}`, 'success');
        });
    }

    // --- 8. DOCTOR MODULE ---
    const doctorQueueEl = document.getElementById('doctor-queue');
    if (doctorQueueEl) {
        let activeVisitId = null;
        let rxRowsDisabled = true;
        const prescriptionForm = document.getElementById('prescription-form');
        const medItemsContainer = document.getElementById('med-items-container');
        const addMedRowBtn = document.getElementById('add-med-row');
        const rxEstimateEl = document.getElementById('rx-estimate-total');
        const printRxBtn = document.getElementById('btn-print-rx');
        const medCatalogEl = document.getElementById('med-catalog');
        const clearDoctorDirty = registerDirtyTracking(prescriptionForm);

        // Populate catalog datalist safely
        if (medCatalogEl) {
            const catFrag = document.createDocumentFragment();
            MEDICATION_CATALOG.forEach((item) => {
                catFrag.appendChild(el('option', { value: item.name }));
            });
            medCatalogEl.replaceChildren(catFrag);
        }

        const medRowList = [];

        const getMedRowsData = () => medRowList.map((row) => {
            const name = row.nameInput.value.trim();
            const dose = row.doseInput.value.trim();
            const frequency = row.freqSelect.value;
            const daysRaw = row.daysInput.value.trim();
            const days = daysRaw === '' ? 3 : Number(daysRaw);
            const qtyRaw = row.qtyInput.value.trim();
            const qty = qtyRaw === '' ? 0 : Number(qtyRaw);
            const unitPriceRaw = row.priceInput.value.trim();
            const unitPrice = unitPriceRaw === '' ? 0 : Number(unitPriceRaw);
            const lineTotal = roundMoney((Number.isFinite(qty) && qty > 0 ? qty : 0) * (Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0));
            return { name, dose, frequency, days, qty, unitPrice: roundMoney(unitPrice), lineTotal };
        });

        const updateRxEstimate = () => {
            if (!rxEstimateEl) return;
            const total = getMedRowsData().reduce((sum, item) => sum + (item.name ? item.lineTotal : 0), 0);
            rxEstimateEl.textContent = formatMoney(total);
        };

        const syncMedRowControls = () => {
            const onlyOne = medRowList.length <= 1;
            medRowList.forEach((row) => {
                row.nameInput.disabled = rxRowsDisabled;
                row.doseInput.disabled = rxRowsDisabled;
                row.freqSelect.disabled = rxRowsDisabled;
                row.daysInput.disabled = rxRowsDisabled;
                row.qtyInput.disabled = rxRowsDisabled;
                row.priceInput.disabled = rxRowsDisabled;
                row.removeBtn.disabled = rxRowsDisabled || onlyOne;
            });
        };

        const addMedRow = (initial = {}) => {
            if (!medItemsContainer) return;
            let manualPrice = Boolean(initial.unitPrice !== undefined && initial.unitPrice !== '');

            const nameInput = el('input', {
                type: 'text',
                value: initial.name || '',
                disabled: rxRowsDisabled,
                attrs: { list: 'med-catalog', placeholder: 'e.g. Paracetamol 500mg' },
            });
            const doseInput = el('input', {
                type: 'text',
                value: initial.dose || '',
                disabled: rxRowsDisabled,
                attrs: { placeholder: 'e.g. 500mg' },
            });
            const freqSelect = el(
                'select',
                { disabled: rxRowsDisabled },
                RX_FREQUENCIES.map((freq) => el('option', { value: freq, text: freq }))
            );
            if (initial.frequency) freqSelect.value = initial.frequency;
            const daysInput = el('input', {
                type: 'number',
                value: initial.days ?? 3,
                disabled: rxRowsDisabled,
                attrs: { min: '1', max: '90', step: '1' },
            });
            const qtyInput = el('input', {
                type: 'number',
                value: initial.qty ?? 6,
                disabled: rxRowsDisabled,
                attrs: { min: '1', max: '500', step: '1' },
            });
            const priceInput = el('input', {
                type: 'number',
                value: initial.unitPrice ?? '',
                disabled: rxRowsDisabled,
                attrs: { min: '0', step: '0.01', placeholder: '0.00' },
            });

            const rowObj = { nameInput, doseInput, freqSelect, daysInput, qtyInput, priceInput, removeBtn: null, root: null };

            const removeBtn = el('button', {
                type: 'button',
                className: 'btn-small btn-secondary med-row-remove',
                text: '×',
                disabled: rxRowsDisabled,
                attrs: { 'aria-label': 'Remove medicine row' },
                on: {
                    click: () => {
                        if (medRowList.length <= 1) return;
                        const idx = medRowList.indexOf(rowObj);
                        if (idx > -1) medRowList.splice(idx, 1);
                        rowObj.root.remove();
                        syncMedRowControls();
                        updateRxEstimate();
                    },
                },
            });
            rowObj.removeBtn = removeBtn;

            nameInput.addEventListener('input', () => {
                const match = MEDICATION_CATALOG.find(
                    (item) => item.name.toLowerCase() === nameInput.value.trim().toLowerCase()
                );
                if (match) {
                    if (!doseInput.value.trim()) doseInput.value = match.dose;
                    if (!manualPrice) priceInput.value = match.unitPrice.toFixed(2);
                }
                updateRxEstimate();
            });
            priceInput.addEventListener('input', () => {
                manualPrice = priceInput.value.trim() !== '';
                updateRxEstimate();
            });
            qtyInput.addEventListener('input', updateRxEstimate);

            const rowUid = createUniqueId('medrow');
            const field = (lbl, input, key) => {
                const fieldId = `${rowUid}-${key}`;
                input.id = fieldId;
                return el('div', { className: 'med-field' }, el('label', { text: lbl, attrs: { for: fieldId } }), input);
            };
            const rowEl = el(
                'div',
                { className: 'med-builder-row' },
                field('Medicine', nameInput, 'name'),
                field('Dosage', doseInput, 'dose'),
                field('Frequency', freqSelect, 'freq'),
                field('Days', daysInput, 'days'),
                field('Qty', qtyInput, 'qty'),
                field('Unit ($)', priceInput, 'price'),
                removeBtn
            );
            rowObj.root = rowEl;
            medRowList.push(rowObj);
            medItemsContainer.appendChild(rowEl);
            syncMedRowControls();
            updateRxEstimate();
        };

        const resetMedRows = () => {
            medRowList.length = 0;
            if (medItemsContainer) medItemsContainer.replaceChildren();
            addMedRow();
        };
        resetMedRows();

        addMedRowBtn?.addEventListener('click', () => addMedRow());

        const updateDoctorUI = () => {
            const docQ = getDB(STORAGE_KEYS.doctorQ, []);
            const patient = activeVisitId ? docQ.find((p) => getRecordId(p) === activeVisitId) : null;

            const activeTokenBadge = document.getElementById('active-token');
            const complaintEl = document.getElementById('p-complaint');
            const allergyBanner = document.getElementById('p-allergies');
            const notesInput = document.getElementById('clinical-notes');
            const submitBtn = document.getElementById('btn-prescribe');

            if (!patient) {
                activeVisitId = null;
                rxRowsDisabled = true;
                document.getElementById('p-name').textContent = '—';
                document.getElementById('p-demographics').textContent = '—';
                document.getElementById('p-history').textContent = '—';
                if (complaintEl) complaintEl.textContent = '—';
                formatAllergyBanner(allergyBanner, '', false);
                document.getElementById('v-temp').textContent = '—';
                document.getElementById('v-bp').textContent = '—';
                document.getElementById('v-spo2').textContent = '—';
                activeTokenBadge.textContent = 'No Patient Selected';
                activeTokenBadge.className = 'badge waiting';
                notesInput.disabled = true;
                if (addMedRowBtn) addMedRowBtn.disabled = true;
                submitBtn.disabled = true;
                if (printRxBtn) printRxBtn.disabled = true;
                syncMedRowControls();
                return;
            }

            rxRowsDisabled = false;
            document.getElementById('p-name').textContent = patient.name || 'Unnamed';
            document.getElementById('p-demographics').textContent = patient.age || 'Not recorded';
            document.getElementById('p-history').textContent = patient.history || '—';
            if (complaintEl) complaintEl.textContent = patient.complaint || 'Not recorded';
            formatAllergyBanner(allergyBanner, patient.allergies, true);
            document.getElementById('v-temp').textContent = patient.temp || 'Pending triage';
            document.getElementById('v-bp').textContent = patient.bp || 'Pending triage';
            document.getElementById('v-spo2').textContent = patient.spo2 || 'Pending triage';
            activeTokenBadge.textContent = `Token: ${patient.token}`;
            activeTokenBadge.className = 'badge consulting';
            notesInput.disabled = false;
            if (addMedRowBtn) addMedRowBtn.disabled = false;
            submitBtn.disabled = false;
            if (printRxBtn) printRxBtn.disabled = false;
            syncMedRowControls();
        };

        const renderDoctorQueue = () => {
            const docQ = getDB(STORAGE_KEYS.doctorQ, []);
            const fragment = document.createDocumentFragment();

            if (docQ.length === 0) {
                fragment.appendChild(el('p', { className: 'empty-state', text: 'No patients waiting.' }));
            } else {
                docQ.forEach((p) => {
                    const visitId = getRecordId(p);
                    const isSelected = activeVisitId === visitId;
                    fragment.appendChild(
                        el(
                            'button',
                            {
                                type: 'button',
                                className: `queue-item${isSelected ? ' active' : ''}`,
                                attrs: { 'aria-pressed': String(isSelected) },
                                on: {
                                    click: () => {
                                        activeVisitId = visitId;
                                        renderDoctorQueue();
                                        updateDoctorUI();
                                    },
                                },
                            },
                            el('strong', { text: p.token || '—' }),
                            el('span', { text: p.name || 'Unnamed' })
                        )
                    );
                });
            }
            doctorQueueEl.replaceChildren(fragment);
        };

        const renderDoctorReports = () => {
            const reportsEl = document.getElementById('doctor-reports');
            const countBadge = document.getElementById('report-count');
            if (!reportsEl) return;

            const reports = getDB(STORAGE_KEYS.patientReports, []);
            const openCount = reports.filter((r) => !r.reviewed).length;
            if (countBadge) {
                countBadge.textContent = `${openCount} Open`;
                countBadge.className = `badge ${openCount > 0 ? 'severe' : 'consulting'}`;
            }

            const fragment = document.createDocumentFragment();
            if (reports.length === 0) {
                fragment.appendChild(el('p', { className: 'empty-state', text: 'No discomfort reports submitted yet.' }));
            } else {
                reports.slice().reverse().forEach((r) => {
                    const severity = r.painLevel || 'mild';
                    const severityLabel = PAIN_LABELS[severity] || severity;
                    const toggleBtn = el('button', {
                        type: 'button',
                        className: `btn-small${r.reviewed ? ' btn-secondary' : ''}`,
                        text: r.reviewed ? 'Reviewed' : 'Mark Reviewed',
                        disabled: Boolean(r.reviewed),
                        on: {
                            click: () => {
                                const latest = getDB(STORAGE_KEYS.patientReports, []);
                                const idx = latest.findIndex((item) => item.id === r.id);
                                if (idx > -1) {
                                    latest[idx] = { ...latest[idx], reviewed: true, reviewedAt: new Date().toISOString() };
                                    if (setDB(STORAGE_KEYS.patientReports, latest)) {
                                        showToast('Report marked as reviewed.', 'success');
                                        renderDoctorReports();
                                    }
                                }
                            },
                        },
                    });

                    fragment.appendChild(
                        el(
                            'div',
                            { className: `report-item severity-${severity}` },
                            el(
                                'div',
                                { className: 'report-header' },
                                el('div', {}, el('strong', { text: `${r.patientName || 'Patient'} · ` }), el('span', { className: `badge ${severity}`, text: severityLabel })),
                                toggleBtn
                            ),
                            el('p', { className: 'report-body', text: r.symptoms || '' }),
                            el('span', { className: 'report-meta', text: `Submitted ${formatDateTime(r.createdAt)}` })
                        )
                    );
                });
            }
            reportsEl.replaceChildren(fragment);
        };

        const refreshDoctor = () => {
            updateDoctorUI();
            renderDoctorQueue();
            renderDoctorReports();
        };

        refreshDoctor();
        storageRefreshers.push(refreshDoctor);

        printRxBtn?.addEventListener('click', () => {
            const docQ = getDB(STORAGE_KEYS.doctorQ, []);
            const patient = docQ.find((p) => getRecordId(p) === activeVisitId);
            if (!patient) {
                showToast('Select a patient before printing a prescription.', 'warning');
                return;
            }
            const notesText = document.getElementById('clinical-notes').value.trim();
            const meds = getMedRowsData().filter((m) => m.name);
            const total = roundMoney(meds.reduce((sum, m) => sum + m.lineTotal, 0));
            printDocument({
                docType: 'Prescription',
                statusText: patient.token,
                metaRows: [
                    ['Patient', patient.name || 'Unnamed'],
                    ['Token', patient.token],
                    ['Age / Sex', patient.age || 'Not recorded'],
                    ['Doctor', 'Dr. Smith'],
                    ['Complaint', patient.complaint || 'Not recorded'],
                    ['Vitals', `${patient.temp || '—'} | BP: ${patient.bp || '—'} | SpO₂: ${patient.spo2 || '—'}`],
                ],
                allergies: patient.allergies || '',
                notes: notesText || '—',
                columns: ['Medicine', 'Dosage', 'Frequency', 'Days', 'Qty', 'Est. Total'],
                rows: meds.length > 0
                    ? meds.map((m) => [m.name, m.dose || '—', m.frequency, m.days, m.qty, formatMoney(m.lineTotal)])
                    : [['No medicines added yet', '—', '—', '—', '—', '—']],
                totalLabel: 'Estimated Pharmacy Total',
                totalAmount: meds.length > 0 ? total : null,
                footerNote: 'Dr. Smith · MediFlow Clinic (Demo Prototype Prescription)',
            });
        });

        prescriptionForm?.addEventListener('submit', (e) => {
            e.preventDefault();

            const notesText = document.getElementById('clinical-notes').value.trim();
            if (!notesText) {
                showToast('Please enter clinical notes before submitting.', 'error');
                return;
            }

            const rawRows = getMedRowsData();
            const partialRow = rawRows.find((r) => !r.name && r.dose);
            if (partialRow) {
                showToast('Please enter a medicine name for every row with a dosage.', 'error');
                return;
            }
            const meds = rawRows.filter((r) => r.name);
            if (meds.length === 0) {
                showToast('Please add at least one prescribed medicine.', 'error');
                return;
            }
            const invalidMed = meds.find((r) => !Number.isFinite(r.qty) || r.qty < 1 || !Number.isFinite(r.unitPrice) || r.unitPrice < 0);
            if (invalidMed) {
                showToast(`Check quantity (>= 1) and unit price (>= 0) for "${invalidMed.name}".`, 'error');
                return;
            }

            const docQ = getDB(STORAGE_KEYS.doctorQ, []);
            const patientIdx = docQ.findIndex((p) => getRecordId(p) === activeVisitId);
            if (patientIdx === -1) {
                showToast('Selected patient is no longer in the queue. Queue refreshed.', 'warning');
                activeVisitId = null;
                refreshDoctor();
                return;
            }

            const patient = docQ[patientIdx];
            const visitId = getRecordId(patient);
            const pharQ = getDB(STORAGE_KEYS.pharmacyQ, []);
            const billQ = getDB(STORAGE_KEYS.billingQ, []);
            const recQ = getDB(STORAGE_KEYS.receptionQ, []);
            const consultationType = patient.type === 'specialist' ? 'specialist' : 'general';
            const consultationFee = CONSULTATION_FEES[consultationType];
            const consultationDesc = consultationType === 'specialist'
                ? 'Specialist Consultation'
                : 'General Consultation';
            const nowIso = new Date().toISOString();

            updateReceptionStatus(recQ, visitId, patient.token, 'Consulted', {
                clinicalNotes: notesText,
                prescribedMeds: meds,
                consultedAt: nowIso,
            });

            pharQ.push({
                id: visitId,
                token: patient.token,
                name: patient.name,
                age: patient.age || 'Not recorded',
                allergies: patient.allergies || '',
                doc: 'Dr. Smith',
                notes: notesText,
                meds,
                createdAt: nowIso,
            });

            billQ.push({
                id: createUniqueId(`${patient.token}-consult`),
                visitId,
                token: patient.token,
                name: patient.name,
                desc: consultationDesc,
                lineItems: [
                    {
                        label: consultationDesc,
                        qty: 1,
                        unitPrice: consultationFee,
                        lineTotal: consultationFee,
                    },
                ],
                amt: consultationFee,
                status: 'Pending',
                createdAt: nowIso,
            });

            docQ.splice(patientIdx, 1);
            activeVisitId = null;

            if (
                !setDB(STORAGE_KEYS.doctorQ, docQ) ||
                !setDB(STORAGE_KEYS.pharmacyQ, pharQ) ||
                !setDB(STORAGE_KEYS.billingQ, billQ) ||
                !setDB(STORAGE_KEYS.receptionQ, recQ)
            ) {
                return;
            }

            prescriptionForm.reset();
            resetMedRows();
            clearDoctorDirty?.();
            refreshDoctor();
            showToast(`Consultation complete (${meds.length} item${meds.length === 1 ? '' : 's'}). Sent to Pharmacy and billed ${formatMoney(consultationFee)}.`, 'success');
        });
    }

    // --- 9. PHARMACY MODULE ---
    const pharmacyQueueEl = document.getElementById('pharmacy-queue');
    if (pharmacyQueueEl) {
        let activeOrderId = null;
        let selectedOrderTokenId = null;
        let selectedMedIndices = new Set();

        const computePharmacyTotal = (order) => {
            if (!order) return 0;
            const meds = Array.isArray(order.meds) ? order.meds : [];
            const chosen = meds.filter((_, idx) => selectedMedIndices.has(idx));
            if (chosen.length === 0) return 0;
            const hasPricing = chosen.some(isPricedMed);
            if (!hasPricing) return PHARMACY_DEFAULT_FEE;
            return roundMoney(chosen.reduce((sum, m) => {
                if (!isPricedMed(m)) return sum;
                const qty = Number(m.qty || 1);
                return sum + roundMoney(Number(m.unitPrice) * qty);
            }, 0));
        };

        const updatePharmacyTotals = (order) => {
            const totalEl = document.getElementById('ph-order-total');
            const dispenseBtn = document.getElementById('btn-dispense');
            const printSlipBtn = document.getElementById('btn-print-slip');
            const hasSelection = Boolean(order) && selectedMedIndices.size > 0;
            if (totalEl) totalEl.textContent = formatMoney(computePharmacyTotal(order));
            if (dispenseBtn) dispenseBtn.disabled = !hasSelection;
            if (printSlipBtn) printSlipBtn.disabled = !order;
        };

        const updatePharmacyUI = () => {
            const pharQ = getDB(STORAGE_KEYS.pharmacyQ, []);
            const order = activeOrderId ? pharQ.find((o) => getRecordId(o) === activeOrderId) : null;

            const statusBadge = document.getElementById('pharmacy-status');
            const allergyBanner = document.getElementById('ph-allergies');
            const notesBox = document.getElementById('ph-notes');
            const mList = document.getElementById('medicine-list');

            if (!order) {
                activeOrderId = null;
                selectedOrderTokenId = null;
                selectedMedIndices = new Set();
                document.getElementById('ph-name').textContent = '—';
                document.getElementById('ph-token').textContent = '—';
                document.getElementById('ph-doc').textContent = '—';
                formatAllergyBanner(allergyBanner, '', false);
                if (notesBox) notesBox.textContent = 'Select an order to view clinical notes.';
                mList.replaceChildren(el('p', { className: 'empty-state', text: 'Select an order to view medicines.' }));
                statusBadge.textContent = 'No Order Selected';
                statusBadge.className = 'badge waiting';
                updatePharmacyTotals(null);
                return;
            }

            const meds = Array.isArray(order.meds) ? order.meds : [];
            const currentId = getRecordId(order);
            if (selectedOrderTokenId !== currentId) {
                selectedOrderTokenId = currentId;
                selectedMedIndices = new Set(meds.map((_, idx) => idx));
            } else {
                selectedMedIndices = new Set([...selectedMedIndices].filter((idx) => idx >= 0 && idx < meds.length));
            }

            document.getElementById('ph-name').textContent = order.name || 'Unnamed';
            document.getElementById('ph-token').textContent = order.token || '—';
            document.getElementById('ph-doc').textContent = order.doc || '—';
            formatAllergyBanner(allergyBanner, order.allergies, true);
            if (notesBox) notesBox.textContent = order.notes || 'No clinical notes recorded.';
            statusBadge.textContent = 'Preparing Order';
            statusBadge.className = 'badge consulting';

            const fragment = document.createDocumentFragment();
            if (meds.length === 0) {
                fragment.appendChild(el('p', { className: 'empty-state', text: 'No medicines listed for this order.' }));
            } else {
                meds.forEach((m, idx) => {
                    const priced = isPricedMed(m);
                    const qty = Number(m.qty || 1);
                    const lineTotal = priced ? roundMoney(Number(m.unitPrice) * qty) : null;
                    const checkbox = el('input', {
                        type: 'checkbox',
                        checked: selectedMedIndices.has(idx),
                        attrs: { 'aria-label': `Include ${m.name || 'medication'} in dispensing` },
                        on: {
                            change: () => {
                                if (checkbox.checked) selectedMedIndices.add(idx);
                                else selectedMedIndices.delete(idx);
                                updatePharmacyTotals(order);
                            },
                        },
                    });

                    const priceText = priced ? `${formatMoney(lineTotal)}` : 'Standard Fee';
                    const detailSub = priced
                        ? `${formatMedSchedule(m)} · ${formatMoney(m.unitPrice)} ea`
                        : (m.dose || 'As directed');

                    fragment.appendChild(
                        el(
                            'div',
                            { className: 'medicine-item medicine-item-check' },
                            el(
                                'label',
                                { className: 'med-check-label' },
                                checkbox,
                                el(
                                    'div',
                                    { className: 'medicine-details' },
                                    el('strong', { text: m.name || 'Medication' }),
                                    el('span', { text: detailSub })
                                )
                            ),
                            el('span', { className: 'med-line-price', text: priceText })
                        )
                    );
                });
            }
            mList.replaceChildren(fragment);
            updatePharmacyTotals(order);
        };

        const renderPharmacyQueue = () => {
            const pharQ = getDB(STORAGE_KEYS.pharmacyQ, []);
            const fragment = document.createDocumentFragment();

            if (pharQ.length === 0) {
                fragment.appendChild(el('p', { className: 'empty-state', text: 'No pending orders.' }));
            } else {
                pharQ.forEach((o) => {
                    const orderId = getRecordId(o);
                    const isSelected = activeOrderId === orderId;
                    fragment.appendChild(
                        el(
                            'button',
                            {
                                type: 'button',
                                className: `queue-item${isSelected ? ' active' : ''}`,
                                attrs: { 'aria-pressed': String(isSelected) },
                                on: {
                                    click: () => {
                                        activeOrderId = orderId;
                                        renderPharmacyQueue();
                                        updatePharmacyUI();
                                    },
                                },
                            },
                            el('strong', { text: o.token || '—' }),
                            el('span', { text: o.name || 'Unnamed' })
                        )
                    );
                });
            }
            pharmacyQueueEl.replaceChildren(fragment);
        };

        const refreshPharmacy = () => {
            updatePharmacyUI();
            renderPharmacyQueue();
        };

        refreshPharmacy();
        storageRefreshers.push(refreshPharmacy);

        document.getElementById('btn-print-slip')?.addEventListener('click', () => {
            const pharQ = getDB(STORAGE_KEYS.pharmacyQ, []);
            const order = pharQ.find((o) => getRecordId(o) === activeOrderId);
            if (!order) {
                showToast('Select an order before printing a slip.', 'warning');
                return;
            }
            const meds = Array.isArray(order.meds) ? order.meds : [];
            const chosen = meds.filter((_, idx) => selectedMedIndices.has(idx));
            const total = computePharmacyTotal(order);
            printDocument({
                docType: 'Dispensing Slip',
                statusText: order.token,
                metaRows: [
                    ['Patient', order.name || 'Unnamed'],
                    ['Token', order.token],
                    ['Prescribing Doctor', order.doc || '—'],
                    ['Age / Sex', order.age || 'Not recorded'],
                ],
                allergies: order.allergies || '',
                notes: order.notes || '',
                columns: ['Medicine', 'Schedule / Dose', 'Qty', 'Unit Price', 'Line Total'],
                rows: chosen.length > 0
                    ? chosen.map((m) => {
                        const priced = isPricedMed(m);
                        const qty = Number(m.qty || 1);
                        return [
                            m.name || 'Medication',
                            priced ? formatMedSchedule(m) : (m.dose || 'As directed'),
                            qty,
                            priced ? formatMoney(m.unitPrice) : '—',
                            priced ? formatMoney(Number(m.unitPrice) * qty) : 'Standard',
                        ];
                    })
                    : [['No items selected', '—', '—', '—', '—']],
                totalLabel: 'Pharmacy Total',
                totalAmount: chosen.length > 0 ? total : 0,
                footerNote: 'MediFlow Pharmacy — Prototype Demo Dispensing Slip',
            });
        });

        document.getElementById('btn-dispense')?.addEventListener('click', () => {
            const pharQ = getDB(STORAGE_KEYS.pharmacyQ, []);
            const orderIdx = pharQ.findIndex((o) => getRecordId(o) === activeOrderId);
            if (orderIdx === -1) {
                showToast('Selected order is no longer pending. Queue refreshed.', 'warning');
                activeOrderId = null;
                refreshPharmacy();
                return;
            }

            const order = pharQ[orderIdx];
            const meds = Array.isArray(order.meds) ? order.meds : [];
            const chosenMeds = meds.filter((_, idx) => selectedMedIndices.has(idx));
            if (chosenMeds.length === 0) {
                showToast('Select at least one medicine to dispense.', 'warning');
                return;
            }

            const visitId = getRecordId(order);
            const billQ = getDB(STORAGE_KEYS.billingQ, []);
            const recQ = getDB(STORAGE_KEYS.receptionQ, []);
            const reminders = getDB(STORAGE_KEYS.medReminders, []);
            const nowIso = new Date().toISOString();

            const hasPricing = chosenMeds.some(isPricedMed);
            const lineItems = hasPricing
                ? chosenMeds.map((m) => {
                    const qty = Number(m.qty || 1);
                    const unitPrice = roundMoney(Number(m.unitPrice || 0));
                    return {
                        label: m.dose ? `${m.name} (${m.dose})` : (m.name || 'Medication'),
                        qty,
                        unitPrice,
                        lineTotal: roundMoney(unitPrice * qty),
                    };
                })
                : [
                    {
                        label: 'Pharmacy Medications (Legacy Standard Fee)',
                        qty: 1,
                        unitPrice: PHARMACY_DEFAULT_FEE,
                        lineTotal: PHARMACY_DEFAULT_FEE,
                    },
                ];
            const pharmacyTotal = roundMoney(lineItems.reduce((sum, item) => sum + item.lineTotal, 0));

            billQ.push({
                id: createUniqueId(`${order.token}-rx`),
                visitId,
                token: order.token,
                name: order.name,
                desc: `Pharmacy Medications (${chosenMeds.length} item${chosenMeds.length === 1 ? '' : 's'})`,
                lineItems,
                amt: pharmacyTotal,
                status: 'Pending',
                createdAt: nowIso,
            });

            updateReceptionStatus(recQ, visitId, order.token, 'Dispensed', {
                dispensedMeds: chosenMeds,
                dispensedAt: nowIso,
            });

            chosenMeds.forEach((m) => {
                reminders.push({
                    id: createUniqueId(`${order.token}-med`),
                    name: `${m.name || 'Medication'} (${order.token})`,
                    schedule: isPricedMed(m) ? formatMedSchedule(m) : (m.dose || 'As directed'),
                    taken: false,
                    source: order.name || 'Prescription',
                });
            });

            pharQ.splice(orderIdx, 1);
            activeOrderId = null;
            selectedOrderTokenId = null;
            selectedMedIndices = new Set();

            if (
                !setDB(STORAGE_KEYS.pharmacyQ, pharQ) ||
                !setDB(STORAGE_KEYS.billingQ, billQ) ||
                !setDB(STORAGE_KEYS.receptionQ, recQ) ||
                !setDB(STORAGE_KEYS.medReminders, reminders)
            ) {
                return;
            }

            refreshPharmacy();
            showToast(`Dispensed ${chosenMeds.length} item${chosenMeds.length === 1 ? '' : 's'} for ${order.name}. Bill (${formatMoney(pharmacyTotal)}) sent to Billing.`, 'success');
        });
    }

    // --- 10. BILLING MODULE ---
    const billingBody = document.getElementById('billing-body');
    if (billingBody) {
        const renderBilling = () => {
            const billQ = getDB(STORAGE_KEYS.billingQ, []);
            const pendingInvoices = billQ.filter((b) => b.status === 'Pending');
            const paidInvoices = billQ.filter((b) => b.status === 'Paid');
            const totalRevenue = paidInvoices.reduce((sum, b) => sum + Number(b.amt || 0), 0);

            document.getElementById('pending-count').textContent = String(pendingInvoices.length);
            document.getElementById('total-revenue').textContent = `$${totalRevenue.toFixed(2)}`;
            document.getElementById('processed-count').textContent = String(paidInvoices.length);

            const fragment = document.createDocumentFragment();
            if (billQ.length === 0) {
                fragment.appendChild(
                    el('tr', {}, el('td', { className: 'empty-state', text: 'No invoices generated yet.', attrs: { colspan: '4' } }))
                );
            } else {
                billQ.forEach((b, i) => {
                    const invoiceKey = getInvoiceKey(b, i);
                    const amount = roundMoney(b.amt || 0);
                    const lineItems = Array.isArray(b.lineItems) && b.lineItems.length > 0
                        ? b.lineItems
                        : [{ label: b.desc || 'Service', qty: 1, unitPrice: amount, lineTotal: amount }];

                    const descCell = el('td', {}, el('div', { text: b.desc || 'Service' }));
                    if (Array.isArray(b.lineItems) && b.lineItems.length > 0) {
                        descCell.appendChild(
                            el(
                                'ul',
                                { className: 'invoice-item-list' },
                                b.lineItems.map((li) => el('li', {
                                    text: `${li.label} × ${li.qty} @ ${formatMoney(li.unitPrice)} = ${formatMoney(li.lineTotal)}`,
                                }))
                            )
                        );
                    }

                    const printBtn = el('button', {
                        type: 'button',
                        className: 'btn-small btn-secondary',
                        text: b.status === 'Paid' ? 'Print Receipt' : 'Print Invoice',
                        on: {
                            click: () => {
                                printDocument({
                                    docType: b.status === 'Paid' ? 'Payment Receipt' : 'Invoice',
                                    statusText: (b.status || 'Pending').toUpperCase(),
                                    metaRows: [
                                        ['Patient', b.name || 'Unnamed'],
                                        ['Token', b.token || '—'],
                                        ['Reference ID', b.id || b.token || '—'],
                                        [b.status === 'Paid' ? 'Paid At' : 'Issued At', formatDateTime(b.paidAt || b.createdAt || new Date())],
                                    ],
                                    columns: ['Item / Service', 'Qty', 'Unit Price', 'Amount'],
                                    rows: lineItems.map((li) => [
                                        li.label || b.desc || 'Service',
                                        li.qty ?? 1,
                                        formatMoney(li.unitPrice ?? amount),
                                        formatMoney(li.lineTotal ?? amount),
                                    ]),
                                    totalLabel: b.status === 'Paid' ? 'Total Paid' : 'Total Due',
                                    totalAmount: amount,
                                    footerNote: 'Thank you for choosing MediFlow Clinic. (Prototype Demo Receipt)',
                                });
                            },
                        },
                    });

                    const actions = el('div', { className: 'billing-actions' });
                    if (b.status === 'Pending') {
                        actions.appendChild(
                            el('button', {
                                type: 'button',
                                className: 'btn-small',
                                text: 'Process Payment',
                                on: {
                                    click: () => {
                                        const latestBillQ = getDB(STORAGE_KEYS.billingQ, []);
                                        const targetIdx = latestBillQ.findIndex((item, idx) => getInvoiceKey(item, idx) === invoiceKey);
                                        if (targetIdx === -1 || latestBillQ[targetIdx].status !== 'Pending') {
                                            showToast('Invoice was already updated. List refreshed.', 'warning');
                                            renderBilling();
                                            return;
                                        }

                                        const inv = latestBillQ[targetIdx];
                                        latestBillQ[targetIdx] = {
                                            ...inv,
                                            status: 'Paid',
                                            paidAt: new Date().toISOString(),
                                        };
                                        if (!setDB(STORAGE_KEYS.billingQ, latestBillQ)) return;

                                        // Advance reception status to Completed only when all workflow steps & invoices are done.
                                        const visitId = inv.visitId || '';
                                        const token = inv.token || '';
                                        const matchesVisit = (item) => (visitId && (item.visitId === visitId || item.id === visitId)) || (token && item.token === token);
                                        const remainingDocs = getDB(STORAGE_KEYS.doctorQ, []).some(matchesVisit);
                                        const remainingMeds = getDB(STORAGE_KEYS.pharmacyQ, []).some(matchesVisit);
                                        const remainingBills = latestBillQ.some((item) => matchesVisit(item) && item.status === 'Pending');

                                        if (!remainingDocs && !remainingMeds && !remainingBills) {
                                            const recQ = getDB(STORAGE_KEYS.receptionQ, []);
                                            if (updateReceptionStatus(recQ, visitId, token, 'Completed', { completedAt: new Date().toISOString() })) {
                                                setDB(STORAGE_KEYS.receptionQ, recQ);
                                            }
                                        }

                                        showToast(`Payment of ${formatMoney(inv.amt)} processed for ${inv.name}.`, 'success');
                                        renderBilling();
                                    },
                                },
                            })
                        );
                    } else {
                        actions.appendChild(el('span', { className: 'badge paid', text: 'Paid' }));
                    }
                    actions.appendChild(printBtn);

                    fragment.appendChild(
                        el(
                            'tr',
                            {},
                            el('td', {}, el('strong', { text: b.token || '—' }), el('span', { className: 'sub-text', text: b.name || 'Unnamed' })),
                            descCell,
                            el('td', {}, el('strong', { text: formatMoney(amount) })),
                            el('td', {}, actions)
                        )
                    );
                });
            }
            billingBody.replaceChildren(fragment);
        };

        renderBilling();
        storageRefreshers.push(renderBilling);

        document.getElementById('reset-db-btn')?.addEventListener('click', async () => {
            const confirmed = await showConfirm({
                title: 'Reset MediFlow Demo Data?',
                message: 'This clears all MediFlow queues, invoices, reminders, and reports in this browser. Other websites’ data will not be touched.',
                confirmLabel: 'Reset Data',
                cancelLabel: 'Cancel',
                danger: true,
            });
            if (!confirmed) return;

            resetMediFlowDB();
            renderBilling();
            showToast('MediFlow demo data has been reset.', 'info');
        });
    }

    // --- 11. PATIENT MODULE ---
    const patientRemindersEl = document.getElementById('patient-reminders');
    if (patientRemindersEl) {
        const discomfortForm = document.getElementById('discomfort-form');
        const clearPatientDirty = registerDirtyTracking(discomfortForm);
        const profileNameEl = document.getElementById('patient-profile-name');
        const reportHistoryEl = document.getElementById('patient-report-history');

        const renderPatientReminders = () => {
            const reminders = getDB(STORAGE_KEYS.medReminders, []);
            const fragment = document.createDocumentFragment();

            if (reminders.length === 0) {
                fragment.appendChild(el('p', { className: 'empty-state', text: 'No medication reminders for today.' }));
            } else {
                reminders.forEach((m) => {
                    const toggleBtn = el('button', {
                        type: 'button',
                        className: `btn-small${m.taken ? ' btn-secondary' : ''}`,
                        text: m.taken ? 'Undo' : 'Taken',
                        attrs: { 'aria-pressed': String(Boolean(m.taken)) },
                        on: {
                            click: () => {
                                const latest = getDB(STORAGE_KEYS.medReminders, []);
                                const idx = latest.findIndex((item) => item.id === m.id);
                                if (idx === -1) return;
                                const nextTaken = !latest[idx].taken;
                                latest[idx] = { ...latest[idx], taken: nextTaken };
                                if (setDB(STORAGE_KEYS.medReminders, latest)) {
                                    renderPatientReminders();
                                    showToast(
                                        nextTaken ? `Marked "${m.name}" as taken.` : `Marked "${m.name}" as pending.`,
                                        'success'
                                    );
                                }
                            },
                        },
                    });

                    fragment.appendChild(
                        el(
                            'div',
                            { className: `medicine-item${m.taken ? ' med-taken' : ''}` },
                            el(
                                'div',
                                { className: 'medicine-details' },
                                el('strong', { text: m.name || 'Medication' }),
                                el('span', { text: m.schedule || 'As directed' })
                            ),
                            el('div', { className: 'action-buttons' }, toggleBtn)
                        )
                    );
                });
            }
            patientRemindersEl.replaceChildren(fragment);
        };

        const renderPatientReports = () => {
            if (!reportHistoryEl) return;
            const reports = getDB(STORAGE_KEYS.patientReports, []);
            const fragment = document.createDocumentFragment();

            if (reports.length === 0) {
                fragment.appendChild(el('p', { className: 'empty-state', text: 'No reports submitted yet.' }));
            } else {
                reports.slice().reverse().forEach((r) => {
                    const severity = r.painLevel || 'mild';
                    fragment.appendChild(
                        el(
                            'div',
                            { className: `report-item severity-${severity}` },
                            el(
                                'div',
                                { className: 'report-header' },
                                el('span', { className: `badge ${severity}`, text: PAIN_LABELS[severity] || severity }),
                                el('span', { className: 'badge paid', text: r.reviewed ? 'Reviewed' : 'Sent' })
                            ),
                            el('p', { className: 'report-body', text: r.symptoms || '' }),
                            el('span', { className: 'report-meta', text: formatDateTime(r.createdAt) })
                        )
                    );
                });
            }
            reportHistoryEl.replaceChildren(fragment);
        };

        renderPatientReminders();
        renderPatientReports();
        storageRefreshers.push(() => {
            renderPatientReminders();
            renderPatientReports();
        });

        discomfortForm?.addEventListener('submit', (e) => {
            e.preventDefault();
            const painLevel = document.getElementById('pain-level').value;
            const symptoms = document.getElementById('symptom-desc').value.trim();

            if (!symptoms) {
                showToast('Please describe your symptoms before submitting.', 'error');
                return;
            }

            const reports = getDB(STORAGE_KEYS.patientReports, []);
            reports.push({
                id: createUniqueId('rpt'),
                patientName: (profileNameEl?.textContent || 'Robert Johnson').trim(),
                painLevel,
                symptoms,
                reviewed: false,
                createdAt: new Date().toISOString(),
            });

            if (!setDB(STORAGE_KEYS.patientReports, reports)) return;

            discomfortForm.reset();
            clearPatientDirty?.();
            renderPatientReports();
            showToast('Your discomfort report has been sent to the Doctor Dashboard.', 'success');
        });
    }
});
