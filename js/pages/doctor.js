import {
    CONSULTATION_FEES,
    MEDICATION_CATALOG,
    PAIN_LABELS,
    RX_FREQUENCIES,
    STORAGE_KEYS,
} from '../constants.js';
import {
    calculateSuggestedQty,
    checkAllergyConflicts,
    createUniqueId,
    getDB,
    getRecordId,
    setDB,
    updateReceptionStatus,
} from '../store.js';
import {
    el,
    formatAllergyBanner,
    formatDateTime,
    formatMedSchedule,
    formatMoney,
    printDocument,
    roundMoney,
    showConfirm,
    showToast,
    statusBadgeClass,
} from '../ui.js';
import { getLiveClient, isCloudSessionActive } from '../supabase-sync.js';

export function initDoctorPage({ registerDirty, registerRefresher }) {
    const doctorQueueEl = document.getElementById('doctor-queue');
    if (!doctorQueueEl) return;

    let activeVisitId = null;
    let rxRowsDisabled = true;
    const saveOpts = { onError: (m) => showToast(m, 'error') };

    const docSearchInput = document.getElementById('doc-search');
    const prescriptionForm = document.getElementById('prescription-form');
    const medItemsContainer = document.getElementById('med-items-container');
    const addMedRowBtn = document.getElementById('add-med-row');
    const rxEstimateEl = document.getElementById('rx-estimate-total');
    const printRxBtn = document.getElementById('btn-print-rx');
    const medCatalogEl = document.getElementById('med-catalog');
    const clearDoctorDirty = registerDirty(prescriptionForm);

    const getCatalog = () => getDB(STORAGE_KEYS.inventory, MEDICATION_CATALOG);

    const populateCatalogDatalist = () => {
        if (!medCatalogEl) return;
        const catFrag = document.createDocumentFragment();
        getCatalog().forEach((item) => {
            catFrag.appendChild(el('option', { value: item.name }));
        });
        medCatalogEl.replaceChildren(catFrag);
    };
    populateCatalogDatalist();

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
        const lineTotal = roundMoney(
            (Number.isFinite(qty) && qty > 0 ? qty : 0) * (Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0)
        );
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
        let manualQty = Boolean(initial.qty !== undefined && initial.qty !== '');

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
            const match = getCatalog().find(
                (item) => item.name.toLowerCase() === nameInput.value.trim().toLowerCase()
            );
            if (match) {
                if (!doseInput.value.trim()) doseInput.value = match.dose || '';
                if (!manualPrice && match.unitPrice !== undefined) priceInput.value = Number(match.unitPrice).toFixed(2);
            }
            updateRxEstimate();
        });
        priceInput.addEventListener('input', () => {
            manualPrice = priceInput.value.trim() !== '';
            updateRxEstimate();
        });
        const applySuggestedQty = () => {
            if (!manualQty) {
                qtyInput.value = String(calculateSuggestedQty(freqSelect.value, daysInput.value));
            }
            updateRxEstimate();
        };
        freqSelect.addEventListener('change', applySuggestedQty);
        daysInput.addEventListener('input', applySuggestedQty);
        qtyInput.addEventListener('input', () => {
            manualQty = qtyInput.value.trim() !== '';
            updateRxEstimate();
        });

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
        const query = (docSearchInput?.value || '').trim().toLowerCase();
        const filtered = query
            ? docQ.filter((p) => [p.token, p.name, p.complaint].some((v) => String(v || '').toLowerCase().includes(query)))
            : docQ;

        const fragment = document.createDocumentFragment();
        if (filtered.length === 0) {
            fragment.appendChild(el('p', {
                className: 'empty-state',
                text: docQ.length === 0 ? 'No patients waiting.' : 'No waiting patients match search.',
            }));
        } else {
            filtered.forEach((p) => {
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
                    className: `btn-small compact-btn${r.reviewed ? ' btn-secondary' : ''}`,
                    text: r.reviewed ? 'Reopen' : 'Mark Reviewed',
                    on: {
                        click: async () => {
                            const latest = getDB(STORAGE_KEYS.patientReports, []);
                            const idx = latest.findIndex((item) => item.id === r.id);
                            if (idx > -1) {
                                const nextReviewed = !latest[idx].reviewed;
                                if (isCloudSessionActive()) {
                                    try {
                                        await getLiveClient().reviewReport(r.id, nextReviewed);
                                    } catch (err) {
                                        showToast(err?.message || 'Unable to update report in Supabase.', 'error');
                                        return;
                                    }
                                }
                                latest[idx] = {
                                    ...latest[idx],
                                    reviewed: nextReviewed,
                                    reviewedAt: nextReviewed ? new Date().toISOString() : null,
                                };
                                if (setDB(STORAGE_KEYS.patientReports, latest, saveOpts)) {
                                    showToast(nextReviewed ? 'Report marked as reviewed.' : 'Report reopened for follow-up.', 'info');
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
                        el('span', { className: 'report-meta', text: `Submitted ${formatDateTime(r.createdAt)}${r.reviewed ? ' · Reviewed' : ''}` })
                    )
                );
            });
        }
        reportsEl.replaceChildren(fragment);
    };

    const printVisitRx = (visit, notesText, meds) => {
        const total = roundMoney(meds.reduce((sum, m) => sum + roundMoney(Number(m.lineTotal ?? (Number(m.qty || 1) * Number(m.unitPrice || 0)))), 0));
        printDocument({
            docType: 'Prescription',
            statusText: visit.token,
            metaRows: [
                ['Patient', visit.name || 'Unnamed'],
                ['Token', visit.token],
                ['Age / Sex', visit.age || 'Not recorded'],
                ['Doctor', 'Dr. Smith'],
                ['Complaint', visit.complaint || 'Not recorded'],
                ['Vitals', `${visit.temp || '—'} | BP: ${visit.bp || '—'} | SpO₂: ${visit.spo2 || '—'}`],
            ],
            allergies: visit.allergies || '',
            notes: notesText || '—',
            columns: ['Medicine', 'Dosage', 'Frequency', 'Days', 'Qty', 'Est. Total'],
            rows: meds.length > 0
                ? meds.map((m) => [m.name, m.dose || '—', m.frequency || '—', m.days ?? '—', m.qty ?? 1, formatMoney(m.lineTotal ?? (Number(m.qty || 1) * Number(m.unitPrice || 0)))])
                : [['No medicines listed', '—', '—', '—', '—', '—']],
            totalLabel: 'Estimated Pharmacy Total',
            totalAmount: meds.length > 0 ? total : null,
            footerNote: 'Dr. Smith · MediFlow Clinic (Demo Prototype Prescription)',
        });
    };

    const renderConsultationHistory = () => {
        const historyEl = document.getElementById('doc-history-list');
        const countEl = document.getElementById('doc-history-count');
        if (!historyEl) return;

        const consulted = getDB(STORAGE_KEYS.receptionQ, []).filter((v) => v.clinicalNotes || (Array.isArray(v.prescribedMeds) && v.prescribedMeds.length > 0));
        if (countEl) countEl.textContent = `${consulted.length} Consulted`;

        const fragment = document.createDocumentFragment();
        if (consulted.length === 0) {
            fragment.appendChild(el('p', { className: 'empty-state', text: 'Completed consultations will appear here.' }));
        } else {
            consulted.slice().reverse().forEach((v) => {
                const meds = Array.isArray(v.prescribedMeds) ? v.prescribedMeds : [];
                fragment.appendChild(
                    el(
                        'div',
                        { className: 'report-item' },
                        el(
                            'div',
                            { className: 'report-header' },
                            el('strong', { text: `${v.token} · ${v.name}` }),
                            el(
                                'div',
                                { className: 'billing-actions' },
                                el('span', { className: `badge ${statusBadgeClass(v.status)}`, text: v.status }),
                                el('button', {
                                    type: 'button',
                                    className: 'btn-small btn-secondary compact-btn',
                                    text: 'Re-print Rx',
                                    on: { click: () => printVisitRx(v, v.clinicalNotes, meds) },
                                })
                            )
                        ),
                        el('p', { className: 'report-body', text: v.clinicalNotes || '—' }),
                        meds.length > 0
                            ? el('ul', { className: 'invoice-item-list' }, meds.map((m) => el('li', { text: `${m.name} — ${formatMedSchedule(m)}` })))
                            : null,
                        el('span', { className: 'report-meta', text: `Consulted ${formatDateTime(v.consultedAt || v.createdAt)} · Vitals: ${v.temp || '—'}, ${v.bp || '—'}, ${v.spo2 || '—'}` })
                    )
                );
            });
        }
        historyEl.replaceChildren(fragment);
    };

    const refreshDoctor = () => {
        populateCatalogDatalist();
        updateDoctorUI();
        renderDoctorQueue();
        renderDoctorReports();
        renderConsultationHistory();
    };

    refreshDoctor();
    registerRefresher(refreshDoctor);
    docSearchInput?.addEventListener('input', renderDoctorQueue);

    printRxBtn?.addEventListener('click', () => {
        const docQ = getDB(STORAGE_KEYS.doctorQ, []);
        const patient = docQ.find((p) => getRecordId(p) === activeVisitId);
        if (!patient) {
            showToast('Select a patient before printing a prescription.', 'warning');
            return;
        }
        const notesText = document.getElementById('clinical-notes').value.trim();
        const meds = getMedRowsData().filter((m) => m.name);
        printVisitRx(patient, notesText, meds);
    });

    prescriptionForm?.addEventListener('submit', async (e) => {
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
        const conflicts = checkAllergyConflicts(patient.allergies, meds);
        if (conflicts.length > 0) {
            const detail = conflicts.map((c) => `${c.medName} ↔ allergy "${c.allergy}" (${c.reason})`).join('; ');
            const proceed = await showConfirm({
                title: 'Potential Allergy Conflict!',
                message: `Warning for ${patient.name}: ${detail}. Proceed with prescribing anyway?`,
                confirmLabel: 'Prescribe Anyway',
                cancelLabel: 'Review Rx',
                danger: true,
            });
            if (!proceed) return;
        }
        const visitId = getRecordId(patient);
        const pharQ = getDB(STORAGE_KEYS.pharmacyQ, []);
        const billQ = getDB(STORAGE_KEYS.billingQ, []);
        const recQ = getDB(STORAGE_KEYS.receptionQ, []);
        const consultationType = patient.type === 'specialist' ? 'specialist' : 'general';
        const consultationFee = CONSULTATION_FEES[consultationType];
        const consultationDesc = consultationType === 'specialist' ? 'Specialist Consultation' : 'General Consultation';
        const nowIso = new Date().toISOString();

        if (isCloudSessionActive()) {
            try {
                const sb = getLiveClient();
                await sb.updateVisit(visitId, {
                    status: 'Consulted',
                    clinical_notes: notesText,
                    prescribed_meds: meds,
                    consulted_at: nowIso,
                });
                await sb.createConsultationInvoice(visitId);
            } catch (err) {
                showToast(err?.message || 'Unable to submit consultation to Supabase.', 'error');
                return;
            }
        }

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
            lineItems: [{ label: consultationDesc, qty: 1, unitPrice: consultationFee, lineTotal: consultationFee }],
            amt: consultationFee,
            status: 'Pending',
            createdAt: nowIso,
        });

        docQ.splice(patientIdx, 1);
        activeVisitId = null;

        if (
            !setDB(STORAGE_KEYS.doctorQ, docQ, saveOpts) ||
            !setDB(STORAGE_KEYS.pharmacyQ, pharQ, saveOpts) ||
            !setDB(STORAGE_KEYS.billingQ, billQ, saveOpts) ||
            !setDB(STORAGE_KEYS.receptionQ, recQ, saveOpts)
        ) {
            return;
        }

        prescriptionForm.reset();
        resetMedRows();
        clearDoctorDirty();
        refreshDoctor();
        showToast(`Consultation complete (${meds.length} item${meds.length === 1 ? '' : 's'}). Sent to Pharmacy and billed ${formatMoney(consultationFee)}.`, 'success');
    });
}
