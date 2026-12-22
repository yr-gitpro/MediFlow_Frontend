import {
    DEFAULT_REMINDERS,
    DEFAULT_TOKEN_BASE,
    MEDICATION_CATALOG,
    MEDIFLOW_KEY_SET,
    SCHEMA_VERSION,
    STORAGE_KEYS,
} from './constants.js';

/**
 * Storage adapter boundary: replace `localStorage` calls here when
 * connecting MediFlow to a real REST/GraphQL backend.
 */
export function getDB(key, fallback = [], storage = globalThis.localStorage) {
    try {
        const raw = storage.getItem(key);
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
}

export function setDB(key, data, { onError, storage = globalThis.localStorage } = {}) {
    try {
        storage.setItem(key, JSON.stringify(data));
        return true;
    } catch {
        onError?.('Unable to save changes: browser storage may be full or blocked.');
        return false;
    }
}

export function createDefaultInventory() {
    return MEDICATION_CATALOG.map((item) => ({ ...item }));
}

export function initDatabase(storage = globalThis.localStorage) {
    const ensure = (key, value) => {
        if (storage.getItem(key) === null) setDB(key, value, { storage });
    };

    ensure(STORAGE_KEYS.receptionQ, []);
    ensure(STORAGE_KEYS.doctorQ, []);
    ensure(STORAGE_KEYS.pharmacyQ, []);
    ensure(STORAGE_KEYS.billingQ, []);
    ensure(STORAGE_KEYS.appointments, []);
    ensure(STORAGE_KEYS.inventory, createDefaultInventory());
    ensure(STORAGE_KEYS.patientReports, []);
    ensure(STORAGE_KEYS.registeredPatients, []);
    ensure(STORAGE_KEYS.medReminders, DEFAULT_REMINDERS);

    if (storage.getItem(STORAGE_KEYS.tokenCounter) === null) {
        storage.setItem(STORAGE_KEYS.tokenCounter, String(DEFAULT_TOKEN_BASE));
    }
    storage.setItem(STORAGE_KEYS.schemaVersion, String(SCHEMA_VERSION));
    storage.setItem(STORAGE_KEYS.init, 'true');
}

export function resetMediFlowDB(storage = globalThis.localStorage) {
    MEDIFLOW_KEY_SET.forEach((key) => storage.removeItem(key));
    initDatabase(storage);
}

export function getRecordId(record) {
    return (record && (record.id || record.visitId || record.token)) || '';
}

export function getInvoiceKey(invoice, fallbackIdx = 0) {
    return (invoice && invoice.id) || `legacy-${invoice?.token || 'inv'}-${invoice?.desc || 'item'}-${fallbackIdx}`;
}

export function createUniqueId(prefix = 'id') {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function getCurrentTokenNumber(recQ = [], storage = globalThis.localStorage) {
    const storedRaw = storage.getItem(STORAGE_KEYS.tokenCounter);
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
}

export function allocateNextToken(recQ = [], storage = globalThis.localStorage) {
    const next = getCurrentTokenNumber(recQ, storage) + 1;
    storage.setItem(STORAGE_KEYS.tokenCounter, String(next));
    return `A-${next}`;
}

export function updateReceptionStatus(recQ, matchId, token, newStatus, extra = {}) {
    const idx = recQ.findIndex(
        (r) => (matchId && getRecordId(r) === matchId) || (token && r.token === token)
    );
    if (idx > -1) {
        recQ[idx] = { ...recQ[idx], ...extra, status: newStatus };
        return true;
    }
    return false;
}

export function exportBackupPayload(storage = globalThis.localStorage) {
    return {
        app: 'MediFlow',
        schemaVersion: SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        data: {
            receptionQ: getDB(STORAGE_KEYS.receptionQ, [], storage),
            doctorQ: getDB(STORAGE_KEYS.doctorQ, [], storage),
            pharmacyQ: getDB(STORAGE_KEYS.pharmacyQ, [], storage),
            billingQ: getDB(STORAGE_KEYS.billingQ, [], storage),
            appointments: getDB(STORAGE_KEYS.appointments, [], storage),
            inventory: getDB(STORAGE_KEYS.inventory, createDefaultInventory(), storage),
            medReminders: getDB(STORAGE_KEYS.medReminders, [], storage),
            patientReports: getDB(STORAGE_KEYS.patientReports, [], storage),
            registeredPatients: getDB(STORAGE_KEYS.registeredPatients, [], storage),
            tokenCounter: String(getCurrentTokenNumber(getDB(STORAGE_KEYS.receptionQ, [], storage), storage)),
        },
    };
}

const ARRAY_BACKUP_KEYS = [
    'receptionQ',
    'doctorQ',
    'pharmacyQ',
    'billingQ',
    'appointments',
    'inventory',
    'medReminders',
    'patientReports',
    'registeredPatients',
];

export function validateBackupPayload(payload) {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Backup file is not a valid JSON object.' };
    if (payload.app !== 'MediFlow') return { ok: false, error: 'Backup file does not belong to MediFlow.' };
    if (!payload.data || typeof payload.data !== 'object') return { ok: false, error: 'Backup file is missing the "data" section.' };

    for (const key of ARRAY_BACKUP_KEYS) {
        if (payload.data[key] !== undefined && !Array.isArray(payload.data[key])) {
            return { ok: false, error: `Invalid backup field "${key}": expected an array.` };
        }
    }
    if (payload.data.tokenCounter !== undefined) {
        const parsed = Number.parseInt(String(payload.data.tokenCounter), 10);
        if (!Number.isFinite(parsed) || parsed < 0) {
            return { ok: false, error: 'Invalid backup field "tokenCounter".' };
        }
    }
    return { ok: true };
}

export function importBackupPayload(payload, storage = globalThis.localStorage) {
    const check = validateBackupPayload(payload);
    if (!check.ok) return check;

    const d = payload.data;
    const mapping = [
        ['receptionQ', STORAGE_KEYS.receptionQ, []],
        ['doctorQ', STORAGE_KEYS.doctorQ, []],
        ['pharmacyQ', STORAGE_KEYS.pharmacyQ, []],
        ['billingQ', STORAGE_KEYS.billingQ, []],
        ['appointments', STORAGE_KEYS.appointments, []],
        ['inventory', STORAGE_KEYS.inventory, createDefaultInventory()],
        ['medReminders', STORAGE_KEYS.medReminders, []],
        ['patientReports', STORAGE_KEYS.patientReports, []],
        ['registeredPatients', STORAGE_KEYS.registeredPatients, []],
    ];

    for (const [dataKey, storageKey, fallback] of mapping) {
        if (d[dataKey] !== undefined) {
            setDB(storageKey, d[dataKey], { storage });
        } else if (storage.getItem(storageKey) === null) {
            setDB(storageKey, fallback, { storage });
        }
    }
    if (d.tokenCounter !== undefined) {
        storage.setItem(STORAGE_KEYS.tokenCounter, String(Number.parseInt(String(d.tokenCounter), 10)));
    }
    storage.setItem(STORAGE_KEYS.schemaVersion, String(SCHEMA_VERSION));
    storage.setItem(STORAGE_KEYS.init, 'true');
    return { ok: true };
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) before RFC-4180 CSV quoting.
 */
export function escapeCsvCell(value) {
    const str = String(value ?? '');
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
}

export function buildInvoicesCsv(invoices = []) {
    const header = ['Invoice ID', 'Token', 'Patient Name', 'Description', 'Line Items', 'Amount', 'Status', 'Payment Method', 'Created At', 'Paid At'];
    const rows = invoices.map((b) => {
        const itemsText = Array.isArray(b.lineItems)
            ? b.lineItems.map((li) => `${li.label} x${li.qty} @ $${Number(li.unitPrice || 0).toFixed(2)}`).join('; ')
            : '';
        return [
            b.id || '',
            b.token || '',
            b.name || '',
            b.desc || '',
            itemsText,
            Number(b.amt || 0).toFixed(2),
            b.status || 'Pending',
            b.paymentMethod || '',
            b.createdAt || '',
            b.paidAt || '',
        ].map(escapeCsvCell).join(',');
    });
    return [header.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}
