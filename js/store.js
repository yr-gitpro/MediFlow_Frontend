import {
    ALLERGY_DRUG_CLASSES,
    DEFAULT_REMINDERS,
    DEFAULT_TOKEN_BASE,
    FREQUENCY_PER_DAY,
    MEDICATION_CATALOG,
    MEDIFLOW_KEY_SET,
    SCHEMA_VERSION,
    SESSION_KEY,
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

// --- Session Helpers (Demo Mode scoping via sessionStorage) ---
export function getSession(sessionStore = globalThis.sessionStorage) {
    try {
        if (!sessionStore) return null;
        const raw = sessionStore.getItem(SESSION_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

export function setSession(session, sessionStore = globalThis.sessionStorage) {
    try {
        if (!sessionStore) return false;
        sessionStore.setItem(SESSION_KEY, JSON.stringify(session));
        return true;
    } catch {
        return false;
    }
}

export function clearSession(sessionStore = globalThis.sessionStorage) {
    try {
        sessionStore?.removeItem(SESSION_KEY);
    } catch {
        // ignore storage errors
    }
}

// --- Clinical Decision Helpers ---
export function calculateSuggestedQty(frequency, days) {
    const perDay = FREQUENCY_PER_DAY[frequency] ?? 1;
    const d = Number(days);
    if (!Number.isFinite(d) || d < 1) return 1;
    return Math.max(1, Math.min(500, Math.round(perDay * d)));
}

export function checkAllergyConflicts(allergiesText, meds = []) {
    const raw = String(allergiesText || '').trim().toLowerCase();
    if (!raw || raw === 'none' || raw === 'nka' || raw === 'nkda') return [];

    const tokens = raw.split(/[,;/|]+/).map((t) => t.trim()).filter((t) => t.length >= 3);
    const conflicts = [];
    const seen = new Set();

    for (const med of meds) {
        const medName = String(med?.name || '').trim();
        const medLower = medName.toLowerCase();
        if (!medLower) continue;

        for (const allergy of tokens) {
            if (medLower.includes(allergy)) {
                const key = `${medLower}|${allergy}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    conflicts.push({ medName, allergy, reason: 'Direct name match' });
                }
                continue;
            }
            for (const cls of ALLERGY_DRUG_CLASSES) {
                const allergyMatchesClass = allergy.includes(cls.key) || cls.drugs.some((d) => allergy.includes(d));
                const medMatchesClass = cls.drugs.some((d) => medLower.includes(d));
                if (allergyMatchesClass && medMatchesClass) {
                    const key = `${medLower}|${cls.key}`;
                    if (!seen.has(key)) {
                        seen.add(key);
                        conflicts.push({ medName, allergy, reason: cls.label });
                    }
                }
            }
        }
    }
    return conflicts;
}

export function updatePatientVitals(recQ, docQ, visitId, token, updates = {}) {
    const matches = (item) => (visitId && getRecordId(item) === visitId) || (token && item.token === token);
    let updated = false;
    const rIdx = recQ.findIndex(matches);
    if (rIdx > -1) {
        recQ[rIdx] = { ...recQ[rIdx], ...updates };
        updated = true;
    }
    const dIdx = docQ.findIndex(matches);
    if (dIdx > -1) {
        docQ[dIdx] = {
            ...docQ[dIdx],
            ...updates,
            complaint: updates.complaint || docQ[dIdx].complaint || 'Not recorded',
        };
        updated = true;
    }
    return updated;
}

// --- Sample Clinic Day Seeder (One-click Demo Experience) ---
export function seedSampleClinicDay(storage = globalThis.localStorage) {
    const now = Date.now();
    const minsAgo = (m) => new Date(now - m * 60000).toISOString();
    const fmt = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const today = new Date(now).toISOString().slice(0, 10);
    const tomorrow = new Date(now + 86400000).toISOString().slice(0, 10);

    const med1 = [{ name: 'Paracetamol 500mg', dose: '500mg', frequency: 'Twice daily', days: 3, qty: 6, unitPrice: 0.50, lineTotal: 3.00 }];
    const med2 = [
        { name: 'Cetirizine 10mg', dose: '10mg', frequency: 'Once daily', days: 5, qty: 5, unitPrice: 0.60, lineTotal: 3.00 },
        { name: 'ORS Sachet', dose: '1 sachet', frequency: 'Twice daily', days: 2, qty: 4, unitPrice: 0.80, lineTotal: 3.20 },
    ];
    const med3 = [{ name: 'Ibuprofen 400mg', dose: '400mg', frequency: 'Twice daily', days: 4, qty: 8, unitPrice: 0.75, lineTotal: 6.00 }];

    const recQ = [
        {
            id: 'A-41-sample', token: 'A-41', name: 'Ananya Rao', phone: '9876543210', type: 'general',
            age: '29 / F', allergies: '', complaint: 'Mild fever & fatigue', temp: '100.2°F', bp: '118/76 mmHg', spo2: '99%',
            time: fmt(minsAgo(110)), createdAt: minsAgo(110), consultedAt: minsAgo(90), dispensedAt: minsAgo(75), completedAt: minsAgo(60),
            clinicalNotes: 'Viral pyrexia suspected. Hydration and rest advised.', prescribedMeds: med1, dispensedMeds: med1, status: 'Completed',
        },
        {
            id: 'A-42-sample', token: 'A-42', name: 'Vikram Menon', phone: '9812345670', type: 'specialist',
            age: '52 / M', allergies: 'Sulfa', complaint: 'Seasonal allergy & dehydration', temp: '98.8°F', bp: '128/82 mmHg', spo2: '98%',
            time: fmt(minsAgo(80)), createdAt: minsAgo(80), consultedAt: minsAgo(60), dispensedAt: minsAgo(40),
            clinicalNotes: 'Allergic rhinitis. Avoid sulfonamides.', prescribedMeds: med2, dispensedMeds: med2, status: 'Dispensed',
        },
        {
            id: 'A-43-sample', token: 'A-43', name: 'Priya Sharma', phone: '9900112233', type: 'general',
            age: '36 / F', allergies: '', complaint: 'Lower back strain', temp: '98.4°F', bp: '120/78 mmHg', spo2: '99%',
            time: fmt(minsAgo(50)), createdAt: minsAgo(50), consultedAt: minsAgo(30),
            clinicalNotes: 'Acute lumbar sprain. Short NSAID course.', prescribedMeds: med3, status: 'Consulted',
        },
        {
            id: 'A-44-sample', token: 'A-44', name: 'Arjun Patel', phone: '9123456789', type: 'general',
            age: '41 / M', allergies: 'Penicillin', complaint: 'Sore throat & cough', temp: '101.0°F', bp: '124/80 mmHg', spo2: '97%',
            time: fmt(minsAgo(22)), createdAt: minsAgo(22), status: 'Waiting',
        },
        {
            id: 'A-45-sample', token: 'A-45', name: 'Kavya Iyer', phone: '9445566778', type: 'specialist',
            age: 'Not recorded', allergies: '', complaint: 'Migraine follow-up', temp: 'Pending triage', bp: 'Pending triage', spo2: 'Pending triage',
            time: fmt(minsAgo(10)), createdAt: minsAgo(10), status: 'Waiting',
        },
        {
            id: 'A-46-sample', token: 'A-46', name: 'Suresh Nair', phone: '9001122334', type: 'general',
            age: '48 / M', allergies: '', complaint: 'Routine check', temp: 'Pending triage', bp: 'Pending triage', spo2: 'Pending triage',
            time: fmt(minsAgo(95)), createdAt: minsAgo(95), cancelledAt: minsAgo(88), status: 'Cancelled',
        },
    ];

    const docQ = [
        { id: 'A-44-sample', token: 'A-44', name: 'Arjun Patel', type: 'general', age: '41 / M', allergies: 'Penicillin', complaint: 'Sore throat & cough', history: 'Phone: 9123456789 | Type: General Checkup', temp: '101.0°F', bp: '124/80 mmHg', spo2: '97%' },
        { id: 'A-45-sample', token: 'A-45', name: 'Kavya Iyer', type: 'specialist', age: 'Not recorded', allergies: '', complaint: 'Migraine follow-up', history: 'Phone: 9445566778 | Type: Specialist', temp: 'Pending triage', bp: 'Pending triage', spo2: 'Pending triage' },
    ];

    const pharQ = [
        { id: 'A-43-sample', token: 'A-43', name: 'Priya Sharma', age: '36 / F', allergies: '', doc: 'Dr. Smith', notes: 'Acute lumbar sprain. Short NSAID course.', meds: med3, createdAt: minsAgo(30) },
    ];

    const billingQ = [
        { id: 'inv-41-c', visitId: 'A-41-sample', token: 'A-41', name: 'Ananya Rao', desc: 'General Consultation', lineItems: [{ label: 'General Consultation', qty: 1, unitPrice: 125, lineTotal: 125 }], amt: 125, status: 'Paid', paymentMethod: 'UPI / Bank Transfer', createdAt: minsAgo(90), paidAt: minsAgo(62) },
        { id: 'inv-41-r', visitId: 'A-41-sample', token: 'A-41', name: 'Ananya Rao', desc: 'Pharmacy Medications (1 item)', lineItems: [{ label: 'Paracetamol 500mg (500mg)', qty: 6, unitPrice: 0.50, lineTotal: 3.00 }], amt: 3.00, status: 'Paid', paymentMethod: 'Card', createdAt: minsAgo(75), paidAt: minsAgo(60) },
        { id: 'inv-42-c', visitId: 'A-42-sample', token: 'A-42', name: 'Vikram Menon', desc: 'Specialist Consultation', lineItems: [{ label: 'Specialist Consultation', qty: 1, unitPrice: 200, lineTotal: 200 }], amt: 200, status: 'Paid', paymentMethod: 'Insurance', createdAt: minsAgo(60), paidAt: minsAgo(45) },
        { id: 'inv-42-r', visitId: 'A-42-sample', token: 'A-42', name: 'Vikram Menon', desc: 'Pharmacy Medications (2 items)', lineItems: [{ label: 'Cetirizine 10mg (10mg)', qty: 5, unitPrice: 0.60, lineTotal: 3.00 }, { label: 'ORS Sachet (1 sachet)', qty: 4, unitPrice: 0.80, lineTotal: 3.20 }], amt: 6.20, status: 'Pending', createdAt: minsAgo(40) },
        { id: 'inv-43-c', visitId: 'A-43-sample', token: 'A-43', name: 'Priya Sharma', desc: 'General Consultation', lineItems: [{ label: 'General Consultation', qty: 1, unitPrice: 125, lineTotal: 125 }], amt: 125, status: 'Pending', createdAt: minsAgo(30) },
    ];

    const appointments = [
        { id: 'appt-s1', name: 'Rohan Desai', phone: '9887766554', date: today, time: '15:30', type: 'general', reason: 'Blood pressure review', status: 'Scheduled', createdAt: minsAgo(120) },
        { id: 'appt-s2', name: 'Neha Verma', phone: '9776655443', date: tomorrow, time: '10:00', type: 'specialist', reason: 'Cardiology checkup', status: 'Scheduled', createdAt: minsAgo(115) },
    ];

    const medReminders = [
        { id: 'rem-s1', name: 'Paracetamol 500mg (A-41)', schedule: '500mg · Twice daily · 3 days · Qty: 6', taken: true, source: 'Ananya Rao', phone: '9876543210' },
        { id: 'rem-s2', name: 'Cetirizine 10mg (A-42)', schedule: '10mg · Once daily · 5 days · Qty: 5', taken: false, source: 'Vikram Menon', phone: '9812345670' },
        { id: 'rem-s3', name: 'ORS Sachet (A-42)', schedule: '1 sachet · Twice daily · 2 days · Qty: 4', taken: false, source: 'Vikram Menon', phone: '9812345670' },
    ];

    const patientReports = [
        { id: 'rpt-s1', patientName: 'Ananya Rao', painLevel: 'mild', symptoms: 'Temperature down to 99.1°F after morning dose.', reviewed: true, createdAt: minsAgo(48), reviewedAt: minsAgo(35) },
        { id: 'rpt-s2', patientName: 'Vikram Menon', painLevel: 'severe', symptoms: 'Mild rash on forearm after taking evening tablet.', reviewed: false, createdAt: minsAgo(15) },
    ];

    const registeredPatients = [
        { id: 'pat-ananya', name: 'Ananya Rao', email: 'ananya@example.com', phone: '9876543210', createdAt: minsAgo(200) },
        { id: 'pat-vikram', name: 'Vikram Menon', email: 'vikram@example.com', phone: '9812345670', createdAt: minsAgo(180) },
    ];

    setDB(STORAGE_KEYS.receptionQ, recQ, { storage });
    setDB(STORAGE_KEYS.doctorQ, docQ, { storage });
    setDB(STORAGE_KEYS.pharmacyQ, pharQ, { storage });
    setDB(STORAGE_KEYS.billingQ, billingQ, { storage });
    setDB(STORAGE_KEYS.appointments, appointments, { storage });
    setDB(STORAGE_KEYS.inventory, createDefaultInventory(), { storage });
    setDB(STORAGE_KEYS.medReminders, medReminders, { storage });
    setDB(STORAGE_KEYS.patientReports, patientReports, { storage });
    setDB(STORAGE_KEYS.registeredPatients, registeredPatients, { storage });
    storage.setItem(STORAGE_KEYS.tokenCounter, '46');
    storage.setItem(STORAGE_KEYS.schemaVersion, String(SCHEMA_VERSION));
    storage.setItem(STORAGE_KEYS.init, 'true');
}
