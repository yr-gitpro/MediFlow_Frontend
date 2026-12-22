import { STORAGE_KEYS } from '../constants.js';
import {
    getDB,
    getInvoiceKey,
    resetMediFlowDB,
    setDB,
    updateReceptionStatus,
} from '../store.js';
import {
    el,
    formatDateTime,
    formatMoney,
    printDocument,
    roundMoney,
    showConfirm,
    showToast,
} from '../ui.js';

export function initBillingPage({ registerRefresher }) {
    const billingBody = document.getElementById('billing-body');
    if (!billingBody) return;

    const saveOpts = { onError: (m) => showToast(m, 'error') };

    const renderBilling = () => {
        const billQ = getDB(STORAGE_KEYS.billingQ, []);
        const pendingInvoices = billQ.filter((b) => b.status === 'Pending');
        const paidInvoices = billQ.filter((b) => b.status === 'Paid');
        const totalRevenue = paidInvoices.reduce((sum, b) => sum + Number(b.amt || 0), 0);

        document.getElementById('pending-count').textContent = String(pendingInvoices.length);
        document.getElementById('total-revenue').textContent = formatMoney(totalRevenue);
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
                                    if (!setDB(STORAGE_KEYS.billingQ, latestBillQ, saveOpts)) return;

                                    const visitId = inv.visitId || '';
                                    const token = inv.token || '';
                                    const matchesVisit = (item) => (visitId && (item.visitId === visitId || item.id === visitId)) || (token && item.token === token);
                                    const remainingDocs = getDB(STORAGE_KEYS.doctorQ, []).some(matchesVisit);
                                    const remainingMeds = getDB(STORAGE_KEYS.pharmacyQ, []).some(matchesVisit);
                                    const remainingBills = latestBillQ.some((item) => matchesVisit(item) && item.status === 'Pending');

                                    if (!remainingDocs && !remainingMeds && !remainingBills) {
                                        const recQ = getDB(STORAGE_KEYS.receptionQ, []);
                                        if (updateReceptionStatus(recQ, visitId, token, 'Completed', { completedAt: new Date().toISOString() })) {
                                            setDB(STORAGE_KEYS.receptionQ, recQ, saveOpts);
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
    registerRefresher(renderBilling);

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
