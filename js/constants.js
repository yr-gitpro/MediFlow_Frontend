export const APP_VERSION = '2.1.0';
export const SCHEMA_VERSION = 2;

export const SESSION_KEY = 'mediflow_active_session';

export const STORAGE_KEYS = Object.freeze({
    init: 'mediflow_db_init',
    schemaVersion: 'mediflow_schema_version',
    theme: 'mediflow_theme',
    receptionQ: 'receptionQ',
    doctorQ: 'doctorQ',
    pharmacyQ: 'pharmacyQ',
    billingQ: 'billingQ',
    appointments: 'appointments',
    inventory: 'pharmacyInventory',
    tokenCounter: 'tokenCounter',
    medReminders: 'medReminders',
    patientReports: 'patientReports',
    registeredPatients: 'registeredPatients',
});

export const LEGACY_KEYS = Object.freeze(['billStats']);
export const MEDIFLOW_KEY_SET = new Set([
    ...Object.values(STORAGE_KEYS).filter((k) => k !== STORAGE_KEYS.theme),
    ...LEGACY_KEYS,
]);

export const CONSULTATION_FEES = Object.freeze({
    general: 125.00,
    specialist: 200.00,
});

export const PHARMACY_DEFAULT_FEE = 45.50;
export const DEFAULT_TOKEN_BASE = 40;

export const PAYMENT_METHODS = Object.freeze([
    'Cash',
    'Card',
    'UPI / Bank Transfer',
    'Insurance',
]);

export const MEDICATION_CATALOG = Object.freeze([
    { id: 'med-paracetamol', name: 'Paracetamol 500mg', dose: '500mg', unitPrice: 0.50, stock: 120, lowStockThreshold: 25 },
    { id: 'med-amoxicillin', name: 'Amoxicillin 500mg', dose: '500mg', unitPrice: 1.25, stock: 60, lowStockThreshold: 15 },
    { id: 'med-ibuprofen', name: 'Ibuprofen 400mg', dose: '400mg', unitPrice: 0.75, stock: 80, lowStockThreshold: 20 },
    { id: 'med-cetirizine', name: 'Cetirizine 10mg', dose: '10mg', unitPrice: 0.60, stock: 50, lowStockThreshold: 15 },
    { id: 'med-omeprazole', name: 'Omeprazole 20mg', dose: '20mg', unitPrice: 1.10, stock: 40, lowStockThreshold: 12 },
    { id: 'med-azithromycin', name: 'Azithromycin 250mg', dose: '250mg', unitPrice: 2.50, stock: 18, lowStockThreshold: 10 },
    { id: 'med-ors', name: 'ORS Sachet', dose: '1 sachet', unitPrice: 0.80, stock: 90, lowStockThreshold: 20 },
    { id: 'med-metformin', name: 'Metformin 500mg', dose: '500mg', unitPrice: 0.90, stock: 8, lowStockThreshold: 15 },
]);

export const RX_FREQUENCIES = Object.freeze([
    'Once daily',
    'Twice daily',
    'Three times daily',
    'Every 8 hours',
    'As needed',
]);

export const FREQUENCY_PER_DAY = Object.freeze({
    'Once daily': 1,
    'Twice daily': 2,
    'Three times daily': 3,
    'Every 8 hours': 3,
    'As needed': 1,
});

export const ALLERGY_DRUG_CLASSES = Object.freeze([
    { key: 'penicillin', label: 'Penicillin class', drugs: ['penicillin', 'amoxicillin', 'ampicillin', 'augmentin', 'piperacillin'] },
    { key: 'nsaid', label: 'NSAID / Aspirin class', drugs: ['nsaid', 'aspirin', 'ibuprofen', 'naproxen', 'diclofenac', 'ketorolac'] },
    { key: 'sulfa', label: 'Sulfonamide (Sulfa) class', drugs: ['sulfa', 'sulfonamide', 'sulfamethoxazole', 'cotrimoxazole', 'bactrim'] },
    { key: 'macrolide', label: 'Macrolide class', drugs: ['macrolide', 'azithromycin', 'clarithromycin', 'erythromycin'] },
    { key: 'cephalosporin', label: 'Cephalosporin class', drugs: ['cephalosporin', 'cephalexin', 'cefixime', 'ceftriaxone'] },
]);

export const ALLOWED_ROLES = new Set(['patient', 'reception', 'doctor', 'pharmacy', 'billing']);

export const DEFAULT_REMINDERS = Object.freeze([
    {
        id: 'demo-med-1',
        name: 'Paracetamol 500mg',
        schedule: 'After Breakfast - 09:00 AM',
        taken: false,
        source: 'Demo',
    },
]);

export const PAIN_LABELS = Object.freeze({
    mild: 'Mild Discomfort',
    moderate: 'Moderate Pain',
    severe: 'Severe - Need Follow-up',
});

export const VISIT_STATUSES = Object.freeze([
    'All',
    'Waiting',
    'Consulted',
    'Dispensed',
    'Completed',
    'Cancelled',
]);
