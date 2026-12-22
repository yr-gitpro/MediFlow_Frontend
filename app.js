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
        if (options.disabled !== undefined) node.disabled = Boolean(options.disabled);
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

            if (name.length < 2) {
                showToast('Please enter a valid patient name (at least 2 characters).', 'error');
                return;
            }
            if (!/^\d{10}$/.test(phone)) {
                showToast('Please enter a valid 10-digit mobile number containing only digits.', 'error');
                return;
            }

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
                time: formatTime(now),
                createdAt: now.toISOString(),
                status: 'Waiting',
            });

            docQ.push({
                id: visitId,
                token,
                name,
                type,
                age: 'Not recorded',
                history: `Phone: ${phone} | Type: ${typeLabel}`,
                temp: 'Pending triage',
                bp: 'Pending triage',
                spo2: 'Pending triage',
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
        const prescriptionForm = document.getElementById('prescription-form');
        const clearDoctorDirty = registerDirtyTracking(prescriptionForm);

        const updateDoctorUI = () => {
            const docQ = getDB(STORAGE_KEYS.doctorQ, []);
            const patient = activeVisitId ? docQ.find((p) => getRecordId(p) === activeVisitId) : null;

            const activeTokenBadge = document.getElementById('active-token');
            const notesInput = document.getElementById('clinical-notes');
            const medsInput = document.getElementById('medicines');
            const submitBtn = document.getElementById('btn-prescribe');

            if (!patient) {
                activeVisitId = null;
                document.getElementById('p-name').textContent = '—';
                document.getElementById('p-demographics').textContent = '—';
                document.getElementById('p-history').textContent = '—';
                document.getElementById('v-temp').textContent = '—';
                document.getElementById('v-bp').textContent = '—';
                document.getElementById('v-spo2').textContent = '—';
                activeTokenBadge.textContent = 'No Patient Selected';
                activeTokenBadge.className = 'badge waiting';
                notesInput.disabled = true;
                medsInput.disabled = true;
                submitBtn.disabled = true;
                return;
            }

            document.getElementById('p-name').textContent = patient.name || 'Unnamed';
            document.getElementById('p-demographics').textContent = patient.age || 'Not recorded';
            document.getElementById('p-history').textContent = patient.history || '—';
            document.getElementById('v-temp').textContent = patient.temp || 'Pending triage';
            document.getElementById('v-bp').textContent = patient.bp || 'Pending triage';
            document.getElementById('v-spo2').textContent = patient.spo2 || 'Pending triage';
            activeTokenBadge.textContent = `Token: ${patient.token}`;
            activeTokenBadge.className = 'badge consulting';
            notesInput.disabled = false;
            medsInput.disabled = false;
            submitBtn.disabled = false;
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

        prescriptionForm?.addEventListener('submit', (e) => {
            e.preventDefault();

            const notesText = document.getElementById('clinical-notes').value.trim();
            const medsText = document.getElementById('medicines').value.trim();
            if (!notesText || !medsText) {
                showToast('Please fill out both clinical notes and digital prescription.', 'error');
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
                consultedAt: nowIso,
            });

            pharQ.push({
                id: visitId,
                token: patient.token,
                name: patient.name,
                doc: 'Dr. Smith',
                notes: notesText,
                meds: [{ name: 'Prescribed Regimen', dose: medsText }],
                createdAt: nowIso,
            });

            billQ.push({
                id: createUniqueId(`${patient.token}-consult`),
                visitId,
                token: patient.token,
                name: patient.name,
                desc: consultationDesc,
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
            clearDoctorDirty?.();
            refreshDoctor();
            showToast(`Consultation complete. Sent to Pharmacy and billed $${consultationFee.toFixed(2)}.`, 'success');
        });
    }

    // --- 9. PHARMACY MODULE ---
    const pharmacyQueueEl = document.getElementById('pharmacy-queue');
    if (pharmacyQueueEl) {
        let activeOrderId = null;

        const updatePharmacyUI = () => {
            const pharQ = getDB(STORAGE_KEYS.pharmacyQ, []);
            const order = activeOrderId ? pharQ.find((o) => getRecordId(o) === activeOrderId) : null;

            const statusBadge = document.getElementById('pharmacy-status');
            const notesBox = document.getElementById('ph-notes');
            const mList = document.getElementById('medicine-list');
            const dispenseBtn = document.getElementById('btn-dispense');

            if (!order) {
                activeOrderId = null;
                document.getElementById('ph-name').textContent = '—';
                document.getElementById('ph-token').textContent = '—';
                document.getElementById('ph-doc').textContent = '—';
                if (notesBox) notesBox.textContent = 'Select an order to view clinical notes.';
                mList.replaceChildren(el('p', { className: 'empty-state', text: 'Select an order to view medicines.' }));
                statusBadge.textContent = 'No Order Selected';
                statusBadge.className = 'badge waiting';
                dispenseBtn.disabled = true;
                return;
            }

            document.getElementById('ph-name').textContent = order.name || 'Unnamed';
            document.getElementById('ph-token').textContent = order.token || '—';
            document.getElementById('ph-doc').textContent = order.doc || '—';
            if (notesBox) notesBox.textContent = order.notes || 'No clinical notes recorded.';
            statusBadge.textContent = 'Preparing Order';
            statusBadge.className = 'badge consulting';

            const fragment = document.createDocumentFragment();
            const meds = Array.isArray(order.meds) ? order.meds : [];
            if (meds.length === 0) {
                fragment.appendChild(el('p', { className: 'empty-state', text: 'No medicines listed for this order.' }));
            } else {
                meds.forEach((m) => {
                    fragment.appendChild(
                        el(
                            'div',
                            { className: 'medicine-item' },
                            el(
                                'div',
                                { className: 'medicine-details' },
                                el('strong', { text: m.name || 'Medication' }),
                                el('span', { text: m.dose || '—' })
                            )
                        )
                    );
                });
            }
            mList.replaceChildren(fragment);
            dispenseBtn.disabled = false;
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
            const visitId = getRecordId(order);
            const billQ = getDB(STORAGE_KEYS.billingQ, []);
            const recQ = getDB(STORAGE_KEYS.receptionQ, []);
            const reminders = getDB(STORAGE_KEYS.medReminders, []);
            const nowIso = new Date().toISOString();

            billQ.push({
                id: createUniqueId(`${order.token}-rx`),
                visitId,
                token: order.token,
                name: order.name,
                desc: 'Pharmacy Medications',
                amt: PHARMACY_DEFAULT_FEE,
                status: 'Pending',
                createdAt: nowIso,
            });

            updateReceptionStatus(recQ, visitId, order.token, 'Dispensed', {
                dispensedAt: nowIso,
            });

            (Array.isArray(order.meds) ? order.meds : []).forEach((m) => {
                reminders.push({
                    id: createUniqueId(`${order.token}-med`),
                    name: `${m.name || 'Medication'} (${order.token})`,
                    schedule: m.dose || 'As directed',
                    taken: false,
                    source: order.name || 'Prescription',
                });
            });

            pharQ.splice(orderIdx, 1);
            activeOrderId = null;

            if (
                !setDB(STORAGE_KEYS.pharmacyQ, pharQ) ||
                !setDB(STORAGE_KEYS.billingQ, billQ) ||
                !setDB(STORAGE_KEYS.receptionQ, recQ) ||
                !setDB(STORAGE_KEYS.medReminders, reminders)
            ) {
                return;
            }

            refreshPharmacy();
            showToast(`Medicines dispensed for ${order.name}. Bill ($${PHARMACY_DEFAULT_FEE.toFixed(2)}) sent to Billing.`, 'success');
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
                    const amount = Number(b.amt || 0);
                    const actionCell = el('td');

                    if (b.status === 'Pending') {
                        actionCell.appendChild(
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

                                        showToast(`Payment of $${Number(inv.amt || 0).toFixed(2)} processed for ${inv.name}.`, 'success');
                                        renderBilling();
                                    },
                                },
                            })
                        );
                    } else {
                        actionCell.appendChild(el('span', { className: 'badge paid', text: 'Paid' }));
                    }

                    fragment.appendChild(
                        el(
                            'tr',
                            {},
                            el('td', {}, el('strong', { text: b.token || '—' }), el('span', { className: 'sub-text', text: b.name || 'Unnamed' })),
                            el('td', { text: b.desc || 'Service' }),
                            el('td', {}, el('strong', { text: `$${amount.toFixed(2)}` })),
                            actionCell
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
