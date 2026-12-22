import { PAIN_LABELS, STORAGE_KEYS } from '../constants.js';
import { createUniqueId, getDB, setDB } from '../store.js';
import { el, formatDateTime, showToast } from '../ui.js';

export function initPatientPage({ registerDirty, registerRefresher }) {
    const patientRemindersEl = document.getElementById('patient-reminders');
    if (!patientRemindersEl) return;

    const discomfortForm = document.getElementById('discomfort-form');
    const clearPatientDirty = registerDirty(discomfortForm);
    const profileNameEl = document.getElementById('patient-profile-name');
    const reportHistoryEl = document.getElementById('patient-report-history');
    const saveOpts = { onError: (m) => showToast(m, 'error') };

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
                            if (setDB(STORAGE_KEYS.medReminders, latest, saveOpts)) {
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

    const refreshPatient = () => {
        renderPatientReminders();
        renderPatientReports();
    };

    refreshPatient();
    registerRefresher(refreshPatient);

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
