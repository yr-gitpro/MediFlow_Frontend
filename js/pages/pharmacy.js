import { PHARMACY_DEFAULT_FEE, STORAGE_KEYS } from '../constants.js';
import {
    checkAllergyConflicts,
    createDefaultInventory,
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
    showConfirm,
    showToast,
} from '../ui.js';
import { getLiveClient, isCloudSessionActive, mapInventoryRow } from '../supabase-sync.js';

export function initPharmacyPage({ registerDirty, registerRefresher }) {
    const pharmacyQueueEl = document.getElementById('pharmacy-queue');
    if (!pharmacyQueueEl) return;

    let activeOrderId = null;
    let selectedOrderTokenId = null;
    let selectedMedIndices = new Set();
    const saveOpts = { onError: (m) => showToast(m, 'error') };

    const phSearchInput = document.getElementById('ph-search');
    const invForm = document.getElementById('inv-form');
    const clearInvDirty = registerDirty(invForm);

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
        const query = (phSearchInput?.value || '').trim().toLowerCase();
        const filtered = query
            ? pharQ.filter((o) => [o.token, o.name].some((v) => String(v || '').toLowerCase().includes(query)))
            : pharQ;

        const fragment = document.createDocumentFragment();
        if (filtered.length === 0) {
            fragment.appendChild(el('p', {
                className: 'empty-state',
                text: pharQ.length === 0 ? 'No pending orders.' : 'No orders match search.',
            }));
        } else {
            filtered.forEach((o) => {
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

    const renderInventory = () => {
        const invBody = document.getElementById('inventory-body');
        const lowBadge = document.getElementById('low-stock-badge');
        if (!invBody) return;

        const inventory = getDB(STORAGE_KEYS.inventory, createDefaultInventory());
        const lowCount = inventory.filter((item) => Number(item.stock || 0) <= Number(item.lowStockThreshold || 0)).length;
        if (lowBadge) {
            lowBadge.textContent = lowCount > 0 ? `${lowCount} Low / Out` : 'All Stocked';
            lowBadge.className = `badge ${lowCount > 0 ? 'severe' : 'consulting'}`;
        }

        const fragment = document.createDocumentFragment();
        if (inventory.length === 0) {
            fragment.appendChild(el('tr', {}, el('td', { className: 'empty-state', text: 'No catalog medicines configured.', attrs: { colspan: '5' } })));
        } else {
            inventory.forEach((item) => {
                const stock = Number(item.stock || 0);
                const threshold = Number(item.lowStockThreshold || 0);
                const statusText = stock <= 0 ? 'Out of Stock' : (stock <= threshold ? 'Low Stock' : 'In Stock');
                const badgeClass = stock <= 0 ? 'severe' : (stock <= threshold ? 'waiting' : 'consulting');

                const restockBy = async (delta) => {
                    const latest = getDB(STORAGE_KEYS.inventory, createDefaultInventory());
                    const idx = latest.findIndex((x) => (item.id && x.id === item.id) || x.name.toLowerCase() === item.name.toLowerCase());
                    if (idx === -1) return;
                    const nextStock = Math.max(0, Number(latest[idx].stock || 0) + delta);
                    if (isCloudSessionActive()) {
                        try {
                            await getLiveClient().updateInventoryItem(item.id, { stock: nextStock });
                        } catch (err) {
                            showToast(err?.message || 'Unable to restock item in Supabase.', 'error');
                            return;
                        }
                    }
                    latest[idx] = { ...latest[idx], stock: nextStock };
                    if (setDB(STORAGE_KEYS.inventory, latest, saveOpts)) {
                        showToast(`Restocked ${item.name} (+${delta}).`, 'success');
                        renderInventory();
                    }
                };

                fragment.appendChild(
                    el(
                        'tr',
                        {},
                        el('td', {}, el('strong', { text: item.name }), el('span', { className: 'sub-text', text: item.dose || 'Standard' })),
                        el('td', { text: formatMoney(item.unitPrice) }),
                        el('td', {}, el('strong', { text: String(stock) })),
                        el('td', {}, el('span', { className: `badge ${badgeClass}`, text: statusText })),
                        el(
                            'td',
                            {},
                            el(
                                'div',
                                { className: 'billing-actions' },
                                el('button', { type: 'button', className: 'btn-small btn-secondary compact-btn', text: '+10', on: { click: () => restockBy(10) } }),
                                el('button', { type: 'button', className: 'btn-small btn-secondary compact-btn', text: '+25', on: { click: () => restockBy(25) } })
                            )
                        )
                    )
                );
            });
        }
        invBody.replaceChildren(fragment);
    };

    const refreshPharmacy = () => {
        updatePharmacyUI();
        renderPharmacyQueue();
        renderInventory();
    };

    refreshPharmacy();
    registerRefresher(refreshPharmacy);
    phSearchInput?.addEventListener('input', renderPharmacyQueue);

    invForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('inv-name').value.trim();
        const dose = document.getElementById('inv-dose').value.trim();
        const unitPrice = roundMoney(Number(document.getElementById('inv-price').value));
        const stock = Number.parseInt(document.getElementById('inv-stock').value, 10);
        const lowStockThreshold = Number.parseInt(document.getElementById('inv-threshold').value, 10);

        if (name.length < 2) {
            showToast('Please enter a medicine name.', 'error');
            return;
        }
        if (!Number.isFinite(unitPrice) || unitPrice < 0 || !Number.isFinite(stock) || stock < 0 || !Number.isFinite(lowStockThreshold) || lowStockThreshold < 0) {
            showToast('Price, stock, and threshold must be non-negative numbers.', 'error');
            return;
        }

        const inventory = getDB(STORAGE_KEYS.inventory, createDefaultInventory());
        if (inventory.some((i) => i.name.toLowerCase() === name.toLowerCase())) {
            showToast(`"${name}" already exists in the inventory catalog.`, 'warning');
            return;
        }

        if (isCloudSessionActive()) {
            try {
                const row = await getLiveClient().addInventoryItem({
                    id: createUniqueId('med'),
                    name,
                    dose: dose || 'Standard',
                    unit_price: unitPrice,
                    stock,
                    low_stock_threshold: lowStockThreshold,
                });
                inventory.push(mapInventoryRow(row));
            } catch (err) {
                showToast(err?.message || 'Unable to add medicine to Supabase.', 'error');
                return;
            }
        } else {
            inventory.push({
                id: createUniqueId('med'),
                name,
                dose: dose || 'Standard',
                unitPrice,
                stock,
                lowStockThreshold,
            });
        }
        if (!setDB(STORAGE_KEYS.inventory, inventory, saveOpts)) return;

        invForm.reset();
        clearInvDirty();
        renderInventory();
        showToast(`Added "${name}" to catalog inventory.`, 'success');
    });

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

    document.getElementById('btn-dispense')?.addEventListener('click', async () => {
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

        const conflicts = checkAllergyConflicts(order.allergies, chosenMeds);
        if (conflicts.length > 0) {
            const detail = conflicts.map((c) => `${c.medName} ↔ allergy "${c.allergy}" (${c.reason})`).join('; ');
            const proceed = await showConfirm({
                title: 'Allergy Warning Before Dispensing',
                message: `Potential conflict for ${order.name}: ${detail}. Confirm dispensing anyway?`,
                confirmLabel: 'Dispense Anyway',
                cancelLabel: 'Hold Order',
                danger: true,
            });
            if (!proceed) return;
        }

        const visitId = getRecordId(order);
        const billQ = getDB(STORAGE_KEYS.billingQ, []);
        const recQ = getDB(STORAGE_KEYS.receptionQ, []);
        const reminders = getDB(STORAGE_KEYS.medReminders, []);
        const inventory = getDB(STORAGE_KEYS.inventory, createDefaultInventory());
        const nowIso = new Date().toISOString();

        // Auto-decrement matching inventory items (atomic RPC in Supabase mode)
        const lowWarnings = [];
        if (isCloudSessionActive()) {
            try {
                const sb = getLiveClient();
                for (const m of chosenMeds) {
                    const idx = inventory.findIndex((item) => item.name.toLowerCase() === String(m.name || '').toLowerCase());
                    if (idx > -1) {
                        const qty = Math.max(1, Number(m.qty || 1));
                        const updatedRow = await sb.dispenseInventory(inventory[idx].id, qty);
                        inventory[idx] = mapInventoryRow(updatedRow);
                        if (inventory[idx].stock <= Number(inventory[idx].lowStockThreshold || 0)) {
                            lowWarnings.push(`${m.name} (${inventory[idx].stock} left)`);
                        }
                    }
                }
            } catch (err) {
                showToast(err?.message || 'Dispensing stopped: check stock in Supabase.', 'error');
                return;
            }
        } else {
            chosenMeds.forEach((m) => {
                const idx = inventory.findIndex((item) => item.name.toLowerCase() === String(m.name || '').toLowerCase());
                if (idx > -1) {
                    const qty = Number(m.qty || 1);
                    const prevStock = Number(inventory[idx].stock || 0);
                    const nextStock = Math.max(0, prevStock - qty);
                    inventory[idx] = { ...inventory[idx], stock: nextStock };
                    if (prevStock < qty) lowWarnings.push(`${m.name} (shortage, clamped to 0)`);
                    else if (nextStock <= Number(inventory[idx].lowStockThreshold || 0)) lowWarnings.push(`${m.name} (${nextStock} left)`);
                }
            });
        }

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

        if (isCloudSessionActive()) {
            try {
                const sb = getLiveClient();
                await sb.createInvoice({
                    visit_id: visitId,
                    token: order.token,
                    patient_user_id: order.patientUserId || null,
                    patient_name: order.name,
                    patient_phone: order.phone || null,
                    description: `Pharmacy Medications (${chosenMeds.length} item${chosenMeds.length === 1 ? '' : 's'})`,
                    line_items: lineItems,
                    amount: pharmacyTotal,
                    status: 'Pending',
                });
                await sb.createReminders(
                    chosenMeds.map((m) => ({
                        visit_id: visitId,
                        patient_user_id: order.patientUserId || null,
                        patient_name: order.name || 'Prescription',
                        patient_phone: order.phone || null,
                        name: `${m.name || 'Medication'} (${order.token})`,
                        schedule: isPricedMed(m) ? formatMedSchedule(m) : (m.dose || 'As directed'),
                        taken: false,
                    }))
                );
                await sb.updateVisit(visitId, {
                    status: 'Dispensed',
                    dispensed_meds: chosenMeds,
                    dispensed_at: nowIso,
                });
            } catch (err) {
                showToast(err?.message || 'Unable to save dispensed order to Supabase.', 'error');
                return;
            }
        }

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
            !setDB(STORAGE_KEYS.medReminders, reminders, saveOpts) ||
            !setDB(STORAGE_KEYS.inventory, inventory, saveOpts)
        ) {
            return;
        }

        refreshPharmacy();
        showToast(`Dispensed ${chosenMeds.length} item${chosenMeds.length === 1 ? '' : 's'} for ${order.name}. Bill (${formatMoney(pharmacyTotal)}) sent to Billing.`, 'success');
        if (lowWarnings.length > 0) {
            showToast(`Stock alert: ${lowWarnings.join(', ')}`, 'warning');
        }
    });
}
