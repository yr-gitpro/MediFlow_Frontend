/**
 * Zero-dependency Supabase Auth + PostgREST + RPC adapter for MediFlow.
 *
 * Configure with either:
 *   <meta name="mediflow-supabase-url" content="https://YOUR-PROJECT.supabase.co">
 *   <meta name="mediflow-supabase-anon-key" content="YOUR-PUBLISHABLE-ANON-KEY">
 * or globals `globalThis.MEDIFLOW_SUPABASE_URL` / `globalThis.MEDIFLOW_SUPABASE_ANON_KEY`.
 *
 * Security rule: NEVER place a Supabase `service_role` key in browser code.
 */

const TOKEN_STORAGE_KEY = 'mediflow_supabase_session';

export class SupabaseError extends Error {
    constructor(message, status, payload = null) {
        super(message);
        this.name = 'SupabaseError';
        this.status = status;
        this.payload = payload;
    }
}

export function getSupabaseConfig(doc = globalThis.document) {
    const url = (
        (typeof globalThis.MEDIFLOW_SUPABASE_URL === 'string' && globalThis.MEDIFLOW_SUPABASE_URL)
        || doc?.querySelector?.('meta[name="mediflow-supabase-url"]')?.getAttribute?.('content')
        || ''
    ).trim().replace(/\/+$/, '');

    const anonKey = (
        (typeof globalThis.MEDIFLOW_SUPABASE_ANON_KEY === 'string' && globalThis.MEDIFLOW_SUPABASE_ANON_KEY)
        || doc?.querySelector?.('meta[name="mediflow-supabase-anon-key"]')?.getAttribute?.('content')
        || ''
    ).trim();

    return { url, anonKey };
}

export function isSupabaseEnabled(doc = globalThis.document) {
    const { url, anonKey } = getSupabaseConfig(doc);
    return Boolean(url && anonKey);
}

export function createSupabaseClient({
    url = getSupabaseConfig().url,
    anonKey = getSupabaseConfig().anonKey,
    fetchImpl = globalThis.fetch,
    sessionStore = globalThis.sessionStorage,
} = {}) {
    if (!url || !anonKey) {
        throw new Error('Supabase URL and anon/publishable key are required.');
    }
    if (typeof fetchImpl !== 'function') {
        throw new Error('A fetch implementation is required to use createSupabaseClient.');
    }
    // Reject obvious misuse of a JWT carrying service_role claims in client code.
    if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(anonKey)) {
        try {
            const payloadB64 = anonKey.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
            const claims = JSON.parse(globalThis.atob ? globalThis.atob(payloadB64) : Buffer.from(payloadB64, 'base64').toString('utf8'));
            if (claims?.role === 'service_role') {
                throw new Error('Refusing to initialize browser client with a privileged service_role key.');
            }
        } catch (err) {
            if (err.message?.includes('service_role')) throw err;
        }
    }

    const baseUrl = url.replace(/\/+$/, '');

    const readSession = () => {
        try {
            const raw = sessionStore?.getItem?.(TOKEN_STORAGE_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    };

    const writeSession = (session) => {
        try {
            if (!sessionStore) return;
            if (!session) sessionStore.removeItem(TOKEN_STORAGE_KEY);
            else sessionStore.setItem(TOKEN_STORAGE_KEY, JSON.stringify(session));
        } catch {
            // ignore storage errors
        }
    };

    async function request(path, { method = 'GET', body, auth = true, prefer } = {}) {
        const session = readSession();
        const token = auth && session?.access_token ? session.access_token : anonKey;
        const headers = {
            apikey: anonKey,
            Authorization: `Bearer ${token}`,
        };
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        if (prefer) headers.Prefer = prefer;

        const res = await fetchImpl(`${baseUrl}${path}`, {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });

        let payload = null;
        const contentType = res.headers?.get?.('content-type') || '';
        if (contentType.includes('application/json')) {
            payload = await res.json();
        }
        if (!res.ok) {
            const msg = payload?.error_description || payload?.msg || payload?.message || payload?.error || `Supabase HTTP ${res.status}`;
            throw new SupabaseError(msg, res.status, payload);
        }
        return payload;
    }

    return {
        url: baseUrl,
        getSession: readSession,

        // --- Supabase Auth ---
        async signUp({ email, password, name, phone }) {
            const data = await request('/auth/v1/signup', {
                method: 'POST',
                auth: false,
                body: { email, password, data: { name, phone } },
            });
            if (data?.access_token) writeSession(data);
            return data;
        },

        async signInWithPassword({ email, password }) {
            const data = await request('/auth/v1/token?grant_type=password', {
                method: 'POST',
                auth: false,
                body: { email, password },
            });
            if (data?.access_token) writeSession(data);
            return data;
        },

        async signOut() {
            try {
                if (readSession()?.access_token) {
                    await request('/auth/v1/logout', { method: 'POST' });
                }
            } finally {
                writeSession(null);
            }
            return { ok: true };
        },

        getUser: () => request('/auth/v1/user'),

        async getProfile(userId) {
            const rows = await request(`/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=*`);
            return Array.isArray(rows) ? (rows[0] || null) : null;
        },

        // --- Visits & Atomic Token Allocation ---
        listVisits: () => request('/rest/v1/visits?select=*&order=created_at.desc'),

        async createVisit(visit) {
            const token = await request('/rest/v1/rpc/next_visit_token', { method: 'POST', body: {} });
            const rows = await request('/rest/v1/visits', {
                method: 'POST',
                prefer: 'return=representation',
                body: { ...visit, token, status: 'Waiting' },
            });
            return Array.isArray(rows) ? rows[0] : rows;
        },

        async updateVisit(visitId, patch) {
            const rows = await request(`/rest/v1/visits?id=eq.${encodeURIComponent(visitId)}`, {
                method: 'PATCH',
                prefer: 'return=representation',
                body: patch,
            });
            return Array.isArray(rows) ? rows[0] : rows;
        },

        // --- Inventory ---
        listInventory: () => request('/rest/v1/inventory?select=*&order=name.asc'),
        dispenseInventory: (itemId, qty) => request('/rest/v1/rpc/dispense_inventory', {
            method: 'POST',
            body: { p_item_id: itemId, p_qty: qty },
        }),

        // --- Invoices ---
        listInvoices: () => request('/rest/v1/invoices?select=*&order=created_at.desc'),
        createConsultationInvoice: (visitId) => request('/rest/v1/rpc/create_consultation_invoice', {
            method: 'POST',
            body: { p_visit_id: visitId },
        }),

        async payInvoice(invoiceId, paymentMethod) {
            const rows = await request(`/rest/v1/invoices?id=eq.${encodeURIComponent(invoiceId)}`, {
                method: 'PATCH',
                prefer: 'return=representation',
                body: { status: 'Paid', payment_method: paymentMethod, paid_at: new Date().toISOString() },
            });
            return Array.isArray(rows) ? rows[0] : rows;
        },

        // --- Medication Reminders ---
        listReminders: () => request('/rest/v1/med_reminders?select=*&order=created_at.desc'),
        toggleReminder: (reminderId, taken) => request(`/rest/v1/med_reminders?id=eq.${encodeURIComponent(reminderId)}`, {
            method: 'PATCH',
            prefer: 'return=representation',
            body: { taken: Boolean(taken) },
        }),

        // --- Discomfort Reports ---
        listReports: () => request('/rest/v1/patient_reports?select=*&order=created_at.desc'),
        async createReport({ patientUserId, patientName, patientPhone, painLevel, symptoms }) {
            const rows = await request('/rest/v1/patient_reports', {
                method: 'POST',
                prefer: 'return=representation',
                body: {
                    patient_user_id: patientUserId,
                    patient_name: patientName,
                    patient_phone: patientPhone || null,
                    pain_level: painLevel,
                    symptoms,
                },
            });
            return Array.isArray(rows) ? rows[0] : rows;
        },

        async reviewReport(reportId, reviewed) {
            const rows = await request(`/rest/v1/patient_reports?id=eq.${encodeURIComponent(reportId)}`, {
                method: 'PATCH',
                prefer: 'return=representation',
                body: { reviewed: Boolean(reviewed), reviewed_at: reviewed ? new Date().toISOString() : null },
            });
            return Array.isArray(rows) ? rows[0] : rows;
        },

        // --- Audit Log (staff read-only) ---
        listAuditLog: (limit = 100) => request(`/rest/v1/audit_log?select=*&order=created_at.desc&limit=${encodeURIComponent(limit)}`),
    };
}
