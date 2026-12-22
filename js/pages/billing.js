import { STORAGE_KEYS } from '../constants.js';
import {
    buildInvoicesCsv,
    exportBackupPayload,
    getDB,
    getInvoiceKey,
    importBackupPayload,
    resetMediFlowDB,
    seedSampleClinicDay,
    setDB,
    updateReceptionStatus,
    validateBackupPayload,
} from '../store.js';
import {
    el,
    formatDateTime,
    formatMoney,
    printDocument,
    roundMoney,
    showConfirm,
    showToast,
    triggerFileDownload,
} from '../ui.js';
import { getLiveClient, isCloudSessionActive } from '../supabase-sync.js';

export function initBillingPage({ registerRefresher }) {
    const billingBody = document.getElementById('billing-body');
    if (!billingBody) return;

    const searchInput = document.getElementById('bill-search');
    const statusFilter = document.getElementById('bill-status-filter');
    const paymentMethodSelect = document.getElementById('payment-method');
    const importInput = document.getElementById('import-backup-input');
    const saveOpts = { onError: (m) => showToast(m, 'error') };

    if (isCloudSessionActive()) {
        ['load-sample-btn', 'import-backup-btn', 'reset-db-btn'].forEach((id) => {
            const btn = document.getElementById(id);
            if (btn) btn.style.display = 'none';
        });
    }

    const renderBilling = () => {
        const billQ = getDB(STORAGE_KEYS.billingQ, []);
        const pendingInvoices = billQ.filter((b) => b.status === 'Pending');
        const paidInvoices = billQ.filter((b) => b.status === 'Paid');
        const totalRevenue = paidInvoices.reduce((sum, b) => sum + Number(b.amt || 0), 0);

        document.getElementById('pending-count').textContent = String(pendingInvoices.length);
        document.getElementById('total-revenue').textContent = formatMoney(totalRevenue);
        document.getElementById('processed-count').textContent = String(paidInvoices.length);

        // Render pure-CSS revenue breakdown bars
        const analyticsEl = document.getElementById('revenue-analytics');
        if (analyticsEl) {
            const byMethod = new Map();
            paidInvoices.forEach((b) => {
                const method = b.paymentMethod || 'Unspecified';
                byMethod.set(method, roundMoney((byMethod.get(method) || 0) + Number(b.amt || 0)));
            });
            const consultTotal = roundMoney(paidInvoices.filter((b) => String(b.desc || '').toLowerCase().includes('consultation')).reduce((s, b) => s + Number(b.amt || 0), 0));
            const rxTotal = roundMoney(totalRevenue - consultTotal);
            const maxVal = Math.max(1, totalRevenue);

            const makeBar = (label, amt, cls) => {
                const pct = totalRevenue > 0 ? Math.max(3, Math.round((amt / maxVal) * 100)) : 0;
                const fill = el('div', { className: `bar-fill ${cls}` });
                fill.style.width = `${pct}%`;
                return el(
                    'div',
                    { className: 'bar-row' },
                    el('div', { className: 'bar-meta' }, el('span', { text: label }), el('strong', { text: formatMoney(amt) })),
                    el('div', { className: 'bar-track' }, fill)
                );
            };

            const methodRows = [...byMethod.entries()].sort((a, b) => b[1] - a[1]);
            analyticsEl.replaceChildren(
                el(
                    'div',
                    { className: 'analytics-grid' },
                    el(
                        'div',
                        { className: 'analytics-col' },
                        el('h4', { className: 'section-subheading analytics-heading', text: 'By Department' }),
                        makeBar('Consultations', consultTotal, 'bar-orange'),
                        makeBar('Pharmacy Medications', rxTotal, 'bar-blue')
                    ),
                    el(
                        'div',
                        { className: 'analytics-col' },
                        el('h4', { className: 'section-subheading analytics-heading', text: 'By Payment Method' }),
                        methodRows.length === 0
                            ? el('p', { className: 'empty-state', text: 'Process a payment to see method breakdown.' })
                            : methodRows.map(([m, amt]) => makeBar(m, amt, 'bar-green'))
                    )
                )
            );
        }

        const query = (searchInput?.value || '').trim().toLowerCase();
        const statusVal = statusFilter?.value || 'All';
        const filtered = billQ
            .map((b, originalIdx) => ({ b, originalIdx }))
            .filter(({ b }) => {
                if (statusVal !== 'All' && (b.status || 'Pending') !== statusVal) return false;
                if (!query) return true;
                return [b.token, b.name, b.desc, b.paymentMethod].some((v) => String(v || '').toLowerCase().includes(query));
            });

        const fragment = document.createDocumentFragment();
        if (filtered.length === 0) {
            fragment.appendChild(
                el('tr', {}, el('td', {
                    className: 'empty-state',
                    text: billQ.length === 0 ? 'No invoices generated yet.' : 'No invoices match the current search/filter.',
                    attrs: { colspan: '4' },
                }))
            );
        } else {
            filtered.forEach(({ b, originalIdx }) => {
                const invoiceKey = getInvoiceKey(b, originalIdx);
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
                if (b.paymentMethod) {
                    descCell.appendChild(el('span', { className: 'sub-text', text: `Paid via ${b.paymentMethod}` }));
                }

                const printBtn = el('button', {
                    type: 'button',
                    className: 'btn-small btn-secondary compact-btn',
                    text: b.status === 'Paid' ? 'Print Receipt' : 'Print Invoice',
                    on: {
                        click: () => {
                            const metaRows = [
                                ['Patient', b.name || 'Unnamed'],
                                ['Token', b.token || '—'],
                                ['Reference ID', b.id || b.token || '—'],
                                [b.status === 'Paid' ? 'Paid At' : 'Issued At', formatDateTime(b.paidAt || b.createdAt || new Date())],
                            ];
                            if (b.paymentMethod) metaRows.push(['Payment Method', b.paymentMethod]);

                            printDocument({
                                docType: b.status === 'Paid' ? 'Payment Receipt' : 'Invoice',
                                statusText: (b.status || 'Pending').toUpperCase(),
                                metaRows,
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
                            className: 'btn-small compact-btn',
                            text: 'Process Payment',
                            on: {
                                click: async () => {
                                    const latestBillQ = getDB(STORAGE_KEYS.billingQ, []);
                                    const targetIdx = latestBillQ.findIndex((item, idx) => getInvoiceKey(item, idx) === invoiceKey);
                                    if (targetIdx === -1 || latestBillQ[targetIdx].status !== 'Pending') {
                                        showToast('Invoice was already updated. List refreshed.', 'warning');
                                        renderBilling();
                                        return;
                                    }

                                    const method = paymentMethodSelect?.value || 'Cash';
                                    const inv = latestBillQ[targetIdx];
                                    const paidAt = new Date().toISOString();
                                    if (isCloudSessionActive()) {
                                        try {
                                            await getLiveClient().payInvoice(inv.id, method);
                                        } catch (err) {
                                            showToast(err?.message || 'Unable to process payment in Supabase.', 'error');
                                            return;
                                        }
                                    }
                                    latestBillQ[targetIdx] = {
                                        ...inv,
                                        status: 'Paid',
                                        paymentMethod: method,
                                        paidAt,
                                    };
                                    if (!setDB(STORAGE_KEYS.billingQ, latestBillQ, saveOpts)) return;

                                    const visitId = inv.visitId || '';
                                    const token = inv.token || '';
                                    const matchesVisit = (item) => (visitId && (item.visitId === visitId || item.id === visitId)) || (token && item.token === token);
                                    const remainingDocs = getDB(STORAGE_KEYS.doctorQ, []).some(matchesVisit);
                                    const remainingMeds = getDB(STORAGE_KEYS.pharmacyQ, []).some(matchesVisit);
                                    const remainingBills = latestBillQ.some((item) => matchesVisit(item) && item.status === 'Pending');

                                    if (!remainingDocs && !remainingMeds && !remainingBills) {
                                        if (isCloudSessionActive() && visitId) {
                                            try {
                                                await getLiveClient().updateVisit(visitId, { status: 'Completed', completed_at: paidAt });
                                            } catch {
                                                // invoice is already settled; status sync will retry on refresh
                                            }
                                        }
                                        const recQ = getDB(STORAGE_KEYS.receptionQ, []);
                                        if (updateReceptionStatus(recQ, visitId, token, 'Completed', { completedAt: paidAt })) {
                                            setDB(STORAGE_KEYS.receptionQ, recQ, saveOpts);
                                        }
                                    }

                                    showToast(`Payment of ${formatMoney(inv.amt)} (${method}) processed for ${inv.name}.`, 'success');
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
    registerRefresher(renderBilling);
    searchInput?.addEventListener('input', renderBilling);
    statusFilter?.addEventListener('change', renderBilling);

    document.getElementById('export-csv-btn')?.addEventListener('click', () => {
        const invoices = getDB(STORAGE_KEYS.billingQ, []);
        if (invoices.length === 0) {
            showToast('No invoices available to export.', 'warning');
            return;
        }
        const csv = buildInvoicesCsv(invoices);
        triggerFileDownload(`mediflow-invoices-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
        showToast(`Exported ${invoices.length} invoice${invoices.length === 1 ? '' : 's'} to CSV.`, 'success');
    });

    document.getElementById('export-backup-btn')?.addEventListener('click', () => {
        const backup = exportBackupPayload();
        triggerFileDownload(
            `mediflow-backup-${new Date().toISOString().slice(0, 10)}.json`,
            JSON.stringify(backup, null, 2),
            'application/json;charset=utf-8'
        );
        showToast('MediFlow JSON backup downloaded.', 'success');
    });

    document.getElementById('import-backup-btn')?.addEventListener('click', () => {
        importInput?.click();
    });

    importInput?.addEventListener('change', async () => {
        const file = importInput.files?.[0];
        importInput.value = '';
        if (!file) return;

        try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            const validation = validateBackupPayload(parsed);
            if (!validation.ok) {
                showToast(validation.error, 'error');
                return;
            }
            const confirmed = await showConfirm({
                title: 'Restore MediFlow Backup?',
                message: `Restore data from "${file.name}" (exported ${formatDateTime(parsed.exportedAt)})? This replaces current MediFlow demo records in this browser.`,
                confirmLabel: 'Restore Backup',
                cancelLabel: 'Cancel',
                danger: true,
            });
            if (!confirmed) return;

            const result = importBackupPayload(parsed);
            if (!result.ok) {
                showToast(result.error, 'error');
                return;
            }
            renderBilling();
            showToast('Backup restored successfully.', 'success');
        } catch {
            showToast('Unable to read backup file: invalid JSON.', 'error');
        }
    });

    document.getElementById('load-sample-btn')?.addEventListener('click', async () => {
        const existing = getDB(STORAGE_KEYS.receptionQ, []).length;
        if (existing > 0) {
            const ok = await showConfirm({
                title: 'Load Sample Clinic Day?',
                message: 'Replace current demo records with 6 sample visits, 2 appointments, symptom reports, and billing records?',
                confirmLabel: 'Load Sample Data',
                cancelLabel: 'Cancel',
            });
            if (!ok) return;
        }
        seedSampleClinicDay();
        renderBilling();
        showToast('Sample clinic day loaded across all portals.', 'success');
    });

    document.getElementById('print-summary-btn')?.addEventListener('click', () => {
        const billQ = getDB(STORAGE_KEYS.billingQ, []);
        const paid = billQ.filter((b) => b.status === 'Paid');
        const pending = billQ.filter((b) => b.status === 'Pending');
        const totalPaid = roundMoney(paid.reduce((s, b) => s + Number(b.amt || 0), 0));
        const totalPending = roundMoney(pending.reduce((s, b) => s + Number(b.amt || 0), 0));
        printDocument({
            docType: 'Daily Billing Summary',
            statusText: new Date().toISOString().slice(0, 10),
            metaRows: [
                ['Paid Invoices', paid.length],
                ['Pending Invoices', pending.length],
                ['Collected Revenue', formatMoney(totalPaid)],
                ['Outstanding Balance', formatMoney(totalPending)],
            ],
            columns: ['Token', 'Patient', 'Service', 'Method', 'Status', 'Amount'],
            rows: billQ.length > 0
                ? billQ.map((b) => [b.token, b.name, b.desc, b.paymentMethod || '—', b.status, formatMoney(b.amt)])
                : [['—', 'No invoices recorded', '—', '—', '—', '$0.00']],
            totalLabel: 'Total Collected',
            totalAmount: totalPaid,
            footerNote: 'MediFlow Billing — End-of-Day Summary Report',
        });
    });

    document.getElementById('reset-db-btn')?.addEventListener('click', async () => {
        const confirmed = await showConfirm({
            title: 'Reset MediFlow Demo Data?',
            message: 'This clears all MediFlow queues, invoices, appointments, inventory, reminders, and reports in this browser. Other websites’ data will not be touched.',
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
