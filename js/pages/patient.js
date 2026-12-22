import { PAIN_LABELS, STORAGE_KEYS } from '../constants.js';
import { createUniqueId, getDB, setDB } from '../store.js';
import {
    el,
    formatDateTime,
    formatMedSchedule,
    formatMoney,
    printDocument,
    roundMoney,
    showToast,
    statusBadgeClass,
} from '../ui.js';

export function initPatientPage({ registerDirty, registerRefresher }) {
    const patientRemindersEl = document.getElementById('patient-reminders');
    if (!patientRemindersEl) return;

    const discomfortForm = document.getElementById('discomfort-form');
    const clearPatientDirty = registerDirty(discomfortForm);
    const reminderFilter = document.getElementById('reminder-filter');
    const profileNameEl = document.getElementById('patient-profile-name');
    const reportHistoryEl = document.getElementById('patient-report-history');
    const visitsEl = document.getElementById('patient-visits');
    const visitCountEl = document.getElementById('patient-visit-count');
    const invoicesEl = document.getElementById('patient-invoices');
    const invoiceCountEl = document.getElementById('patient-invoice-count');
    const saveOpts = { onError: (m) => showToast(m, 'error') };

    const renderPatientReminders = () => {
        const reminders = getDB(STORAGE_KEYS.medReminders, []);
        const filterVal = reminderFilter?.value || 'All';
        const filtered = reminders.filter((m) => {
            if (filterVal === 'Pending') return !m.taken;
            if (filterVal === 'Taken') return Boolean(m.taken);
            return true;
        });

        const fragment = document.createDocumentFragment();
        if (filtered.length === 0) {
            fragment.appendChild(el('p', {
                className: 'empty-state',
                text: reminders.length === 0 ? 'No medication reminders for today.' : 'No reminders match this filter.',
            }));
        } else {
            filtered.forEach((m) => {
                const toggleBtn = el('button', {
                    type: 'button',
                    className: `btn-small compact-btn${m.taken ? ' btn-secondary' : ''}`,
                    text: m.taken ? 'Undo' : 'Taken',
                    attrs: { 'aria-pressed': String(Boolean(m.taken)) },
                    on: {
                        click: () => {
                            const latest = getDB(STORAGE_KEYS.medReminders, []);
                            const idx = latest.findIndex((item) => item.id === m.id);
                            if (idx === -1) return;
                            const nextTaken = !latest[idx].taken;
                            latest[idx] = { ...latest[idx], taken: nextTaken };
                            if (setDB(STORAGE_KEYS.medReminders, latest, saveOpts)) {
                                renderPatientReminders();
                                showToast(nextTaken ? `Marked "${m.name}" as taken.` : `Marked "${m.name}" as pending.`, 'success');
                            }
                        },
                    },
                });
                const removeBtn = el('button', {
                    type: 'button',
                    className: 'btn-small btn-secondary compact-btn',
                    text: 'Remove',
                    attrs: { 'aria-label': `Remove reminder ${m.name}` },
                    on: {
                        click: () => {
                            const latest = getDB(STORAGE_KEYS.medReminders, []).filter((item) => item.id !== m.id);
                            if (setDB(STORAGE_KEYS.medReminders, latest, saveOpts)) {
                                renderPatientReminders();
                                showToast('Reminder removed.', 'info');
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
                        el('div', { className: 'action-buttons' }, toggleBtn, removeBtn)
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

    const renderPatientVisits = () => {
        if (!visitsEl) return;
        const visits = getDB(STORAGE_KEYS.receptionQ, []).filter((v) => v.status !== 'Cancelled');
        if (visitCountEl) visitCountEl.textContent = `${visits.length} Visit${visits.length === 1 ? '' : 's'}`;

        const fragment = document.createDocumentFragment();
        if (visits.length === 0) {
            fragment.appendChild(el('p', { className: 'empty-state', text: 'No clinic visits recorded yet.' }));
        } else {
            visits.slice().reverse().forEach((v) => {
                const meds = Array.isArray(v.dispensedMeds) && v.dispensedMeds.length > 0
                    ? v.dispensedMeds
                    : (Array.isArray(v.prescribedMeds) ? v.prescribedMeds : []);

                const actions = el('div', { className: 'billing-actions' }, el('span', { className: `badge ${statusBadgeClass(v.status)}`, text: v.status || 'Waiting' }));
                if (meds.length > 0) {
                    actions.appendChild(
                        el('button', {
                            type: 'button',
                            className: 'btn-small btn-secondary compact-btn',
                            text: 'Print Rx',
                            on: {
                                click: () => {
                                    printDocument({
                                        docType: 'Prescription Copy',
                                        statusText: v.token,
                                        metaRows: [
                                            ['Patient', v.name || 'Unnamed'],
                                            ['Token', v.token],
                                            ['Age / Sex', v.age || 'Not recorded'],
                                            ['Vitals', `${v.temp || '—'} | BP: ${v.bp || '—'} | SpO₂: ${v.spo2 || '—'}`],
                                        ],
                                        allergies: v.allergies || '',
                                        notes: v.clinicalNotes || '',
                                        columns: ['Medicine', 'Schedule'],
                                        rows: meds.map((m) => [m.name, formatMedSchedule(m)]),
                                        footerNote: 'MediFlow Patient Portal — Prototype Prescription Copy',
                                    });
                                },
                            },
                        })
                    );
                }

                fragment.appendChild(
                    el(
                        'div',
                        { className: 'report-item' },
                        el('div', { className: 'report-header' }, el('strong', { text: `${v.token} · ${v.name}` }), actions),
                        v.clinicalNotes ? el('p', { className: 'report-body', text: v.clinicalNotes }) : null,
                        meds.length > 0
                            ? el('ul', { className: 'invoice-item-list' }, meds.map((m) => el('li', { text: `${m.name} — ${formatMedSchedule(m)}` })))
                            : null,
                        el('span', { className: 'report-meta', text: `Registered ${formatDateTime(v.createdAt)}${v.complaint ? ` · ${v.complaint}` : ''}` })
                    )
                );
            });
        }
        visitsEl.replaceChildren(fragment);
    };

    const renderPatientInvoices = () => {
        if (!invoicesEl) return;
        const bills = getDB(STORAGE_KEYS.billingQ, []);
        const pendingCount = bills.filter((b) => b.status === 'Pending').length;
        if (invoiceCountEl) {
            invoiceCountEl.textContent = `${pendingCount} Pending`;
            invoiceCountEl.className = `badge ${pendingCount > 0 ? 'waiting' : 'consulting'}`;
        }

        const fragment = document.createDocumentFragment();
        if (bills.length === 0) {
            fragment.appendChild(el('tr', {}, el('td', { className: 'empty-state', text: 'No invoices available yet.', attrs: { colspan: '4' } })));
        } else {
            bills.slice().reverse().forEach((b) => {
                const amount = roundMoney(b.amt || 0);
                const lineItems = Array.isArray(b.lineItems) && b.lineItems.length > 0
                    ? b.lineItems
                    : [{ label: b.desc || 'Service', qty: 1, unitPrice: amount, lineTotal: amount }];
                fragment.appendChild(
                    el(
                        'tr',
                        {},
                        el('td', {}, el('strong', { text: b.token || '—' })),
                        el('td', { text: b.desc || 'Service' }),
                        el('td', {}, el('strong', { text: formatMoney(amount) })),
                        el(
                            'td',
                            {},
                            el(
                                'div',
                                { className: 'billing-actions' },
                                el('span', { className: `badge ${b.status === 'Paid' ? 'paid' : 'waiting'}`, text: b.status || 'Pending' }),
                                el('button', {
                                    type: 'button',
                                    className: 'btn-small btn-secondary compact-btn',
                                    text: b.status === 'Paid' ? 'Receipt' : 'Invoice',
                                    on: {
                                        click: () => printDocument({
                                            docType: b.status === 'Paid' ? 'Payment Receipt' : 'Invoice',
                                            statusText: (b.status || 'Pending').toUpperCase(),
                                            metaRows: [
                                                ['Patient', b.name || 'Unnamed'],
                                                ['Token', b.token || '—'],
                                                ['Reference ID', b.id || b.token || '—'],
                                                [b.status === 'Paid' ? 'Paid At' : 'Issued At', formatDateTime(b.paidAt || b.createdAt || new Date())],
                                            ],
                                            columns: ['Item / Service', 'Qty', 'Unit Price', 'Amount'],
                                            rows: lineItems.map((li) => [li.label || b.desc, li.qty ?? 1, formatMoney(li.unitPrice ?? amount), formatMoney(li.lineTotal ?? amount)]),
                                            totalLabel: b.status === 'Paid' ? 'Total Paid' : 'Total Due',
                                            totalAmount: amount,
                                        }),
                                    },
                                })
                            )
                        )
                    )
                );
            });
        }
        invoicesEl.replaceChildren(fragment);
    };

    const refreshPatient = () => {
        renderPatientReminders();
        renderPatientReports();
        renderPatientVisits();
        renderPatientInvoices();
    };

    refreshPatient();
    registerRefresher(refreshPatient);
    reminderFilter?.addEventListener('change', renderPatientReminders);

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

        if (!setDB(STORAGE_KEYS.patientReports, reports, saveOpts)) return;

        discomfortForm.reset();
        clearPatientDirty();
        renderPatientReports();
        showToast('Your discomfort report has been sent to the Doctor Dashboard.', 'success');
    });
}
