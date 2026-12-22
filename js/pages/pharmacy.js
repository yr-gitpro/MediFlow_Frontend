import { PHARMACY_DEFAULT_FEE, STORAGE_KEYS } from '../constants.js';
import {
    createUniqueId,
    getDB,
    getRecordId,
    setDB,
    updateReceptionStatus,
} from '../store.js';
import {
    el,
    formatAllergyBanner,
    formatMedSchedule,
    formatMoney,
    isPricedMed,
    printDocument,
    roundMoney,
    showToast,
} from '../ui.js';

export function initPharmacyPage({ registerRefresher }) {
    const pharmacyQueueEl = document.getElementById('pharmacy-queue');
    if (!pharmacyQueueEl) return;

    let activeOrderId = null;
    let selectedOrderTokenId = null;
    let selectedMedIndices = new Set();
    const saveOpts = { onError: (m) => showToast(m, 'error') };

    const computePharmacyTotal = (order) => {
        if (!order) return 0;
        const meds = Array.isArray(order.meds) ? order.meds : [];
        const chosen = meds.filter((_, idx) => selectedMedIndices.has(idx));
        if (chosen.length === 0) return 0;
        if (!chosen.some(isPricedMed)) return PHARMACY_DEFAULT_FEE;
        return roundMoney(chosen.reduce((sum, m) => {
            if (!isPricedMed(m)) return sum;
            return sum + roundMoney(Number(m.unitPrice) * Number(m.qty || 1));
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
                                el('span', {
                                    text: priced
                                        ? `${formatMedSchedule(m)} · ${formatMoney(m.unitPrice)} ea`
                                        : (m.dose || 'As directed'),
                                })
                            )
                        ),
                        el('span', { className: 'med-line-price', text: priced ? formatMoney(lineTotal) : 'Standard Fee' })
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
    registerRefresher(refreshPharmacy);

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
            : [{ label: 'Pharmacy Medications (Legacy Standard Fee)', qty: 1, unitPrice: PHARMACY_DEFAULT_FEE, lineTotal: PHARMACY_DEFAULT_FEE }];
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
            !setDB(STORAGE_KEYS.pharmacyQ, pharQ, saveOpts) ||
            !setDB(STORAGE_KEYS.billingQ, billQ, saveOpts) ||
            !setDB(STORAGE_KEYS.receptionQ, recQ, saveOpts) ||
            !setDB(STORAGE_KEYS.medReminders, reminders, saveOpts)
        ) {
            return;
        }

        refreshPharmacy();
        showToast(`Dispensed ${chosenMeds.length} item${chosenMeds.length === 1 ? '' : 's'} for ${order.name}. Bill (${formatMoney(pharmacyTotal)}) sent to Billing.`, 'success');
    });
}
