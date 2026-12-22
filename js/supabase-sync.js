import { STORAGE_KEYS } from './constants.js';
import { getSession, setDB } from './store.js';
import {
    createSupabaseClient,
    getAuthMode,
    isSupabaseEnabled,
    readStoredSupabaseSession,
} from './supabase-client.js';

let cachedClient = null;
let liveProfile = null;

export function getLiveClient() {
    if (!isSupabaseEnabled()) return null;
    if (!cachedClient) cachedClient = createSupabaseClient();
    return cachedClient;
}

export function isCloudSessionActive() {
    return isSupabaseEnabled() && getAuthMode() === 'cloud' && Boolean(readStoredSupabaseSession());
}

export function getLiveProfile() {
    return liveProfile;
}

// --- Row mappers (PostgreSQL snake_case <-> MediFlow UI shape) ---
export function mapVisitRow(row) {
    return {
        id: row.id,
        token: row.token,
        name: row.patient_name,
        phone: row.patient_phone,
        patientUserId: row.patient_user_id || null,
        type: row.consultation_type || 'general',
        age: row.age_sex || 'Not recorded',
        allergies: row.allergies || '',
        complaint: row.complaint || 'Not recorded',
        temp: row.temp || 'Pending triage',
        bp: row.bp || 'Pending triage',
        spo2: row.spo2 || 'Pending triage',
        clinicalNotes: row.clinical_notes || '',
        prescribedMeds: Array.isArray(row.prescribed_meds) ? row.prescribed_meds : [],
        dispensedMeds: Array.isArray(row.dispensed_meds) ? row.dispensed_meds : [],
        status: row.status || 'Waiting',
        createdAt: row.created_at,
        time: row.created_at ? new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—',
        consultedAt: row.consulted_at || undefined,
        dispensedAt: row.dispensed_at || undefined,
        completedAt: row.completed_at || undefined,
        cancelledAt: row.cancelled_at || undefined,
    };
}

export function mapAppointmentRow(row) {
    return {
        id: row.id,
        name: row.patient_name,
        phone: row.patient_phone,
        date: row.appointment_date,
        time: String(row.appointment_time || '').slice(0, 5),
        type: row.consultation_type || 'general',
        reason: row.reason || '',
        status: row.status || 'Scheduled',
        createdAt: row.created_at,
    };
}

export function mapInventoryRow(row) {
    return {
        id: row.id,
        name: row.name,
        dose: row.dose || 'Standard',
        unitPrice: Number(row.unit_price || 0),
        stock: Number(row.stock || 0),
        lowStockThreshold: Number(row.low_stock_threshold ?? 15),
    };
}

export function mapInvoiceRow(row) {
    return {
        id: row.id,
        visitId: row.visit_id || '',
        token: row.token,
        name: row.patient_name,
        phone: row.patient_phone || '',
        desc: row.description || 'Service',
        lineItems: Array.isArray(row.line_items) ? row.line_items : [],
        amt: Number(row.amount || 0),
        status: row.status || 'Pending',
        paymentMethod: row.payment_method || undefined,
        createdAt: row.created_at,
        paidAt: row.paid_at || undefined,
    };
}

export function mapReminderRow(row) {
    return {
        id: row.id,
        name: row.name,
        schedule: row.schedule,
        taken: Boolean(row.taken),
        source: row.patient_name,
        phone: row.patient_phone || '',
    };
}

export function mapReportRow(row) {
    return {
        id: row.id,
        patientName: row.patient_name,
        phone: row.patient_phone || '',
        painLevel: row.pain_level,
        symptoms: row.symptoms,
        reviewed: Boolean(row.reviewed),
        createdAt: row.created_at,
        reviewedAt: row.reviewed_at || undefined,
    };
}

/**
 * Hydrates MediFlow's local view cache from Supabase PostgreSQL according to the
 * signed-in user's RLS-enforced role. Returns the authenticated profile or null.
 */
export async function syncFromSupabase(roleOverride = '') {
    if (!isCloudSessionActive()) return null;
    const sb = getLiveClient();
    const session = getSession();
    const user = await sb.getUser();
    const profile = await sb.getProfile(user.id);
    if (!profile) throw new Error('User profile not found in Supabase.');
    liveProfile = profile;
    const role = roleOverride || profile.role || session?.role || 'patient';

    const visits = (await sb.listVisits()).map(mapVisitRow);
    setDB(STORAGE_KEYS.receptionQ, visits);

    const doctorQ = visits
        .filter((v) => v.status === 'Waiting')
        .map((v) => ({
            id: v.id,
            token: v.token,
            name: v.name,
            phone: v.phone,
            type: v.type,
            age: v.age,
            allergies: v.allergies,
            complaint: v.complaint,
            history: `Phone: ${v.phone} | Type: ${v.type === 'specialist' ? 'Specialist' : 'General Checkup'}`,
            temp: v.temp,
            bp: v.bp,
            spo2: v.spo2,
        }));
    setDB(STORAGE_KEYS.doctorQ, doctorQ);

    const pharmacyQ = visits
        .filter((v) => v.status === 'Consulted' && v.prescribedMeds.length > 0)
        .map((v) => ({
            id: v.id,
            token: v.token,
            name: v.name,
            phone: v.phone,
            patientUserId: v.patientUserId,
            age: v.age,
            allergies: v.allergies,
            doc: 'Clinic Doctor',
            notes: v.clinicalNotes,
            meds: v.prescribedMeds,
            createdAt: v.consultedAt || v.createdAt,
        }));
    setDB(STORAGE_KEYS.pharmacyQ, pharmacyQ);

    if (role === 'reception' || role === 'doctor') {
        const appts = (await sb.listAppointments()).map(mapAppointmentRow);
        setDB(STORAGE_KEYS.appointments, appts);
    }
    if (role === 'pharmacy' || role === 'doctor') {
        const inv = (await sb.listInventory()).map(mapInventoryRow);
        setDB(STORAGE_KEYS.inventory, inv);
    }
    if (role === 'billing' || role === 'patient') {
        const invoices = (await sb.listInvoices()).map(mapInvoiceRow);
        setDB(STORAGE_KEYS.billingQ, invoices);
    }
    if (role === 'doctor' || role === 'patient') {
        const reports = (await sb.listReports()).map(mapReportRow);
        setDB(STORAGE_KEYS.patientReports, reports);
    }
    if (role === 'patient') {
        const reminders = (await sb.listReminders()).map(mapReminderRow);
        setDB(STORAGE_KEYS.medReminders, reminders);
    }

    return profile;
}

export async function runCloudAction(fn, onError) {
    if (!isCloudSessionActive()) return { mode: 'demo' };
    try {
        const data = await fn(getLiveClient(), liveProfile);
        return { mode: 'cloud', ok: true, data };
    } catch (err) {
        onError?.(err?.message || 'Cloud sync failed. Please try again.');
        return { mode: 'cloud', ok: false, error: err };
    }
}
