import { STORAGE_KEYS } from '../constants.js';
import {
    allocateNextToken,
    createUniqueId,
    getDB,
    getRecordId,
    setDB,
    updatePatientVitals,
    updateReceptionStatus,
} from '../store.js';
import { el, formatTime, printDocument, showConfirm, showEditVitalsModal, showToast, statusBadgeClass } from '../ui.js';
import { getLiveClient, isCloudSessionActive, mapAppointmentRow, mapVisitRow } from '../supabase-sync.js';

export function initReceptionPage({ registerDirty, registerRefresher }) {
    const queueBody = document.getElementById('queue-body');
    if (!queueBody) return;

    const regForm = document.getElementById('reg-form');
    const apptForm = document.getElementById('appt-form');
    const searchInput = document.getElementById('rec-search');
    const statusFilter = document.getElementById('rec-status-filter');
    const apptListEl = document.getElementById('appt-list');
    const apptCountEl = document.getElementById('appt-count');
    const clearRegDirty = registerDirty(regForm);
    const clearApptDirty = registerDirty(apptForm);
    const saveOpts = { onError: (m) => showToast(m, 'error') };

    const checkInPatient = async ({
        name,
        phone,
        type = 'general',
        age = 'Not recorded',
        allergies = '',
        complaint = '',
        temp = 'Pending triage',
        bp = 'Pending triage',
        spo2 = 'Pending triage',
    }) => {
        if (isCloudSessionActive()) {
            try {
                const sb = getLiveClient();
                const row = await sb.createVisit({
                    patient_name: name,
                    patient_phone: phone,
                    consultation_type: type === 'specialist' ? 'specialist' : 'general',
                    age_sex: age,
                    allergies,
                    complaint: complaint || 'Not recorded',
                    temp,
                    bp,
                    spo2,
                });
                const mapped = mapVisitRow(row);
                const recQ = getDB(STORAGE_KEYS.receptionQ, []);
                const docQ = getDB(STORAGE_KEYS.doctorQ, []);
                recQ.push(mapped);
                docQ.push({
                    id: mapped.id,
                    token: mapped.token,
                    name: mapped.name,
                    type: mapped.type,
                    age: mapped.age,
                    allergies: mapped.allergies,
                    complaint: mapped.complaint,
                    history: `Phone: ${mapped.phone} | Type: ${mapped.type === 'specialist' ? 'Specialist' : 'General Checkup'}`,
                    temp: mapped.temp,
                    bp: mapped.bp,
                    spo2: mapped.spo2,
                });
                setDB(STORAGE_KEYS.receptionQ, recQ, saveOpts);
                setDB(STORAGE_KEYS.doctorQ, docQ, saveOpts);
                return { token: mapped.token, visitId: mapped.id };
            } catch (err) {
                showToast(err?.message || 'Unable to register patient in Supabase.', 'error');
                return null;
            }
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
            age,
            allergies,
            complaint,
            temp,
            bp,
            spo2,
            time: formatTime(now),
            createdAt: now.toISOString(),
            status: 'Waiting',
        });

        docQ.push({
            id: visitId,
            token,
            name,
            type,
            age,
            allergies,
            complaint: complaint || 'Not recorded',
            history: `Phone: ${phone} | Type: ${typeLabel}`,
            temp,
            bp,
            spo2,
        });

        if (!setDB(STORAGE_KEYS.receptionQ, recQ, saveOpts) || !setDB(STORAGE_KEYS.doctorQ, docQ, saveOpts)) {
            return null;
        }
        return { token, visitId };
    };

    const renderReception = () => {
        const recQ = getDB(STORAGE_KEYS.receptionQ, []);
        const statRegistered = document.getElementById('stat-registered');
        const statCurrentToken = document.getElementById('stat-current-token');
        const statWaiting = document.getElementById('stat-waiting');

        const activeVisits = recQ.filter((p) => p.status !== 'Cancelled');
        const waitingCount = recQ.filter((p) => p.status === 'Waiting').length;
        const latestToken = activeVisits.length > 0 ? activeVisits[activeVisits.length - 1].token : '—';

        if (statRegistered) statRegistered.textContent = String(activeVisits.length);
        if (statCurrentToken) statCurrentToken.textContent = latestToken;
        if (statWaiting) statWaiting.textContent = String(waitingCount);

        const query = (searchInput?.value || '').trim().toLowerCase();
        const statusVal = statusFilter?.value || 'All';
        const filtered = recQ.filter((p) => {
            if (statusVal !== 'All' && (p.status || 'Waiting') !== statusVal) return false;
            if (!query) return true;
            return [p.token, p.name, p.phone].some((v) => String(v || '').toLowerCase().includes(query));
        });

        const fragment = document.createDocumentFragment();
        if (filtered.length === 0) {
            fragment.appendChild(
                el('tr', {}, el('td', {
                    className: 'empty-state',
                    text: recQ.length === 0 ? 'No patients registered yet.' : 'No patients match the current search/filter.',
                    attrs: { colspan: '4' },
                }))
            );
        } else {
            filtered.forEach((p) => {
                const statusText = p.status || 'Waiting';
                const badgeClass = statusBadgeClass(statusText);
                const actionWrap = el('div', { className: 'billing-actions' }, el('span', { className: `badge ${badgeClass}`, text: statusText }));

                if (statusText === 'Waiting') {
                    actionWrap.appendChild(
                        el('button', {
                            type: 'button',
                            className: 'btn-small btn-secondary compact-btn',
                            text: 'Vitals',
                            attrs: { 'aria-label': `Edit triage vitals for ${p.name}` },
                            on: {
                                click: async () => {
                                    const updates = await showEditVitalsModal(p);
                                    if (!updates) return;
                                    const visitId = getRecordId(p);
                                    if (isCloudSessionActive()) {
                                        try {
                                            await getLiveClient().updateVisit(visitId, {
                                                age_sex: updates.age,
                                                temp: updates.temp,
                                                bp: updates.bp,
                                                spo2: updates.spo2,
                                                allergies: updates.allergies,
                                                complaint: updates.complaint || 'Not recorded',
                                            });
                                        } catch (err) {
                                            showToast(err?.message || 'Unable to update vitals in Supabase.', 'error');
                                            return;
                                        }
                                    }
                                    const latestRec = getDB(STORAGE_KEYS.receptionQ, []);
                                    const latestDoc = getDB(STORAGE_KEYS.doctorQ, []);
                                    updatePatientVitals(latestRec, latestDoc, visitId, p.token, updates);
                                    if (setDB(STORAGE_KEYS.receptionQ, latestRec, saveOpts) && setDB(STORAGE_KEYS.doctorQ, latestDoc, saveOpts)) {
                                        showToast(`Updated triage vitals for ${p.token}.`, 'success');
                                        renderReception();
                                    }
                                },
                            },
                        })
                    );
                    actionWrap.appendChild(
                        el('button', {
                            type: 'button',
                            className: 'btn-small btn-secondary compact-btn',
                            text: 'Ticket',
                            attrs: { 'aria-label': `Print token ticket for ${p.token}` },
                            on: {
                                click: () => printDocument({
                                    docType: 'Queue Token Ticket',
                                    statusText: p.token,
                                    metaRows: [
                                        ['Patient', p.name || 'Unnamed'],
                                        ['Mobile', p.phone || '—'],
                                        ['Visit Type', p.type === 'specialist' ? 'Specialist ($200)' : 'General Checkup ($125)'],
                                        ['Arrival Time', p.time || '—'],
                                    ],
                                    allergies: p.allergies || '',
                                    columns: ['Token Number', 'Current Status', 'Vitals Summary'],
                                    rows: [[p.token, statusText, `${p.temp || '—'} · BP ${p.bp || '—'} · SpO₂ ${p.spo2 || '—'}`]],
                                    footerNote: 'Please wait until your token is called by the Doctor.',
                                }),
                            },
                        })
                    );
                    actionWrap.appendChild(
                        el('button', {
                            type: 'button',
                            className: 'btn-small btn-secondary compact-btn',
                            text: 'Cancel',
                            on: {
                                click: async () => {
                                    const ok = await showConfirm({
                                        title: `Cancel visit ${p.token}?`,
                                        message: `Remove ${p.name} from the waiting queue and mark token ${p.token} as Cancelled?`,
                                        confirmLabel: 'Cancel Visit',
                                        cancelLabel: 'Keep Waiting',
                                        danger: true,
                                    });
                                    if (!ok) return;

                                    const latestRec = getDB(STORAGE_KEYS.receptionQ, []);
                                    const visitId = getRecordId(p);
                                    const cancelledAt = new Date().toISOString();
                                    if (isCloudSessionActive()) {
                                        try {
                                            await getLiveClient().updateVisit(visitId, { status: 'Cancelled', cancelled_at: cancelledAt });
                                        } catch (err) {
                                            showToast(err?.message || 'Unable to cancel visit in Supabase.', 'error');
                                            return;
                                        }
                                    }
                                    const docQ = getDB(STORAGE_KEYS.doctorQ, []).filter((d) => getRecordId(d) !== visitId && d.token !== p.token);
                                    const pharQ = getDB(STORAGE_KEYS.pharmacyQ, []).filter((o) => getRecordId(o) !== visitId && o.token !== p.token);
                                    updateReceptionStatus(latestRec, visitId, p.token, 'Cancelled', { cancelledAt });
                                    if (
                                        setDB(STORAGE_KEYS.receptionQ, latestRec, saveOpts) &&
                                        setDB(STORAGE_KEYS.doctorQ, docQ, saveOpts) &&
                                        setDB(STORAGE_KEYS.pharmacyQ, pharQ, saveOpts)
                                    ) {
                                        showToast(`Visit ${p.token} cancelled.`, 'info');
                                        renderReception();
                                    }
                                },
                            },
                        })
                    );
                }

                fragment.appendChild(
                    el(
                        'tr',
                        {},
                        el('td', {}, el('strong', { text: p.token || '—' })),
                        el('td', {}, p.name || 'Unnamed', el('span', { className: 'sub-text', text: p.phone || '—' })),
                        el('td', { text: p.time || '—' }),
                        el('td', {}, actionWrap)
                    )
                );
            });
        }
        queueBody.replaceChildren(fragment);
    };

    const renderAppointments = () => {
        if (!apptListEl) return;
        const appts = getDB(STORAGE_KEYS.appointments, []);
        const upcoming = appts.filter((a) => a.status === 'Scheduled');
        if (apptCountEl) {
            apptCountEl.textContent = `${upcoming.length} Upcoming`;
            apptCountEl.className = `badge ${upcoming.length > 0 ? 'waiting' : 'consulting'}`;
        }

        const fragment = document.createDocumentFragment();
        if (appts.length === 0) {
            fragment.appendChild(el('p', { className: 'empty-state', text: 'No appointments scheduled yet.' }));
        } else {
            appts.slice().sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)).forEach((a) => {
                const status = a.status || 'Scheduled';
                const badgeClass = status === 'Scheduled' ? 'waiting' : (status === 'Checked In' ? 'consulting' : 'severe');
                const buttons = el('div', { className: 'billing-actions' }, el('span', { className: `badge ${badgeClass}`, text: status }));

                if (status === 'Scheduled') {
                    buttons.appendChild(
                        el('button', {
                            type: 'button',
                            className: 'btn-small compact-btn',
                            text: 'Check In',
                            on: {
                                click: async () => {
                                    const res = await checkInPatient({
                                        name: a.name,
                                        phone: a.phone,
                                        type: a.type || 'general',
                                        complaint: a.reason || '',
                                    });
                                    if (!res) return;
                                    if (isCloudSessionActive()) {
                                        try {
                                            await getLiveClient().updateAppointment(a.id, { status: 'Checked In', checked_in_visit_id: res.visitId });
                                        } catch (err) {
                                            showToast(err?.message || 'Visit created, but appointment status sync failed.', 'warning');
                                        }
                                    }
                                    const latest = getDB(STORAGE_KEYS.appointments, []);
                                    const idx = latest.findIndex((item) => item.id === a.id);
                                    if (idx > -1) {
                                        latest[idx] = { ...latest[idx], status: 'Checked In', token: res.token };
                                        setDB(STORAGE_KEYS.appointments, latest, saveOpts);
                                    }
                                    showToast(`${a.name} checked in with token ${res.token}.`, 'success');
                                    renderReception();
                                    renderAppointments();
                                },
                            },
                        })
                    );
                    buttons.appendChild(
                        el('button', {
                            type: 'button',
                            className: 'btn-small btn-secondary compact-btn',
                            text: 'Cancel',
                            on: {
                                click: async () => {
                                    if (isCloudSessionActive()) {
                                        try {
                                            await getLiveClient().updateAppointment(a.id, { status: 'Cancelled' });
                                        } catch (err) {
                                            showToast(err?.message || 'Unable to cancel appointment in Supabase.', 'error');
                                            return;
                                        }
                                    }
                                    const latest = getDB(STORAGE_KEYS.appointments, []);
                                const idx = latest.findIndex((item) => item.id === a.id);
                                if (idx > -1) {
                                    latest[idx] = { ...latest[idx], status: 'Cancelled' };
                                        if (setDB(STORAGE_KEYS.appointments, latest, saveOpts)) {
                                            showToast(`Appointment for ${a.name} cancelled.`, 'info');
                                            renderAppointments();
                                        }
                                    }
                                },
                            },
                        })
                    );
                }

                fragment.appendChild(
                    el(
                        'div',
                        { className: 'report-item' },
                        el(
                            'div',
                            { className: 'report-header' },
                            el('strong', { text: `${a.name} · ${a.date} ${a.time}` }),
                            buttons
                        ),
                        el('span', {
                            className: 'report-meta',
                            text: `${a.type === 'specialist' ? 'Specialist' : 'General Checkup'} · ${a.phone}${a.reason ? ` · ${a.reason}` : ''}${a.token ? ` · Token: ${a.token}` : ''}`,
                        })
                    )
                );
            });
        }
        apptListEl.replaceChildren(fragment);
    };

    const refreshAll = () => {
        renderReception();
        renderAppointments();
    };

    refreshAll();
    registerRefresher(refreshAll);
    searchInput?.addEventListener('input', renderReception);
    statusFilter?.addEventListener('change', renderReception);

    regForm?.addEventListener('submit', async (e) => {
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

        const res = await checkInPatient({
            name,
            phone,
            type,
            age: ageSexParts.length > 0 ? ageSexParts.join(' / ') : 'Not recorded',
            allergies,
            complaint,
            temp: tempRaw !== '' ? `${Number(tempRaw).toFixed(1)}°F` : 'Pending triage',
            bp: bpRaw !== '' ? `${bpRaw} mmHg` : 'Pending triage',
            spo2: spo2Raw !== '' ? `${Math.round(Number(spo2Raw))}%` : 'Pending triage',
        });
        if (!res) return;

        regForm.reset();
        clearRegDirty();
        renderReception();
        showToast(`${name} registered and sent to Doctor queue. Token: ${res.token}`, 'success');
    });

    apptForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('appt-name').value.trim();
        const phone = document.getElementById('appt-phone').value.trim();
        const date = document.getElementById('appt-date').value;
        const time = document.getElementById('appt-time').value;
        const type = document.getElementById('appt-type').value;
        const reason = document.getElementById('appt-reason').value.trim();

        if (name.length < 2) {
            showToast('Please enter a valid patient name.', 'error');
            return;
        }
        if (!/^\d{10}$/.test(phone)) {
            showToast('Please enter a valid 10-digit mobile number.', 'error');
            return;
        }
        if (!date || !time) {
            showToast('Please choose both date and time for the appointment.', 'error');
            return;
        }

        const appts = getDB(STORAGE_KEYS.appointments, []);
        if (isCloudSessionActive()) {
            try {
                const row = await getLiveClient().createAppointment({
                    patient_name: name,
                    patient_phone: phone,
                    appointment_date: date,
                    appointment_time: time,
                    consultation_type: type === 'specialist' ? 'specialist' : 'general',
                    reason,
                    status: 'Scheduled',
                });
                appts.push(mapAppointmentRow(row));
            } catch (err) {
                showToast(err?.message || 'Unable to book appointment in Supabase.', 'error');
                return;
            }
        } else {
            appts.push({
                id: createUniqueId('appt'),
                name,
                phone,
                date,
                time,
                type,
                reason,
                status: 'Scheduled',
                createdAt: new Date().toISOString(),
            });
        }
        if (!setDB(STORAGE_KEYS.appointments, appts, saveOpts)) return;

        apptForm.reset();
        clearApptDirty();
        renderAppointments();
        showToast(`Appointment booked for ${name} on ${date} at ${time}.`, 'success');
    });
}
