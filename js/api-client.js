/**
 * Pluggable REST API adapter for connecting MediFlow's frontend to backend/server.mjs
 * (or any compatible server implementing the same routes).
 *
 * GitHub Pages runs in browser-local demo mode by default unless a page provides:
 *   <meta name="mediflow-api-url" content="http://127.0.0.1:8787">
 * or sets `globalThis.MEDIFLOW_API_URL` before bootstrapping.
 */

export class ApiError extends Error {
    constructor(message, status, payload = null) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.payload = payload;
    }
}

export function getConfiguredApiUrl(doc = globalThis.document) {
    if (typeof globalThis.MEDIFLOW_API_URL === 'string' && globalThis.MEDIFLOW_API_URL.trim()) {
        return globalThis.MEDIFLOW_API_URL.trim().replace(/\/+$/, '');
    }
    const meta = doc?.querySelector?.('meta[name="mediflow-api-url"]');
    const content = meta?.getAttribute?.('content') || '';
    return content.trim().replace(/\/+$/, '');
}

export function isBackendEnabled(doc = globalThis.document) {
    return Boolean(getConfiguredApiUrl(doc));
}

export function createApiClient({ baseUrl = getConfiguredApiUrl(), fetchImpl = globalThis.fetch } = {}) {
    if (!baseUrl) {
        throw new Error('MediFlow API baseUrl is not configured.');
    }
    if (typeof fetchImpl !== 'function') {
        throw new Error('A fetch implementation is required to use createApiClient.');
    }

    const normalizedBase = baseUrl.replace(/\/+$/, '');

    async function request(path, { method = 'GET', body } = {}) {
        const headers = {};
        if (body !== undefined) {
            headers['Content-Type'] = 'application/json';
        }
        const response = await fetchImpl(`${normalizedBase}${path}`, {
            method,
            headers,
            credentials: 'include',
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });

        let payload = null;
        const contentType = response.headers?.get?.('content-type') || '';
        if (contentType.includes('application/json')) {
            payload = await response.json();
        }
        if (!response.ok) {
            throw new ApiError(payload?.error || `Request failed with HTTP ${response.status}`, response.status, payload);
        }
        return payload;
    }

    return {
        baseUrl: normalizedBase,
        health: () => request('/api/health'),
        register: (data) => request('/api/auth/register', { method: 'POST', body: data }),
        login: (credentials) => request('/api/auth/login', { method: 'POST', body: credentials }),
        logout: () => request('/api/auth/logout', { method: 'POST' }),
        me: () => request('/api/auth/me'),
        getState: () => request('/api/state'),
        createVisit: (visit) => request('/api/visits', { method: 'POST', body: visit }),
        updateVisitVitals: (visitId, updates) => request(`/api/visits/${encodeURIComponent(visitId)}/vitals`, { method: 'PATCH', body: updates }),
        updateVisitStatus: (visitId, updates) => request(`/api/visits/${encodeURIComponent(visitId)}/status`, { method: 'PATCH', body: updates }),
        getAppointments: () => request('/api/appointments'),
        createAppointment: (appointment) => request('/api/appointments', { method: 'POST', body: appointment }),
        getInventory: () => request('/api/inventory'),
        addInventoryItem: (item) => request('/api/inventory', { method: 'POST', body: item }),
        updateInventoryItem: (itemId, updates) => request(`/api/inventory/${encodeURIComponent(itemId)}`, { method: 'PATCH', body: updates }),
        getBilling: () => request('/api/billing'),
        createInvoice: (invoice) => request('/api/billing', { method: 'POST', body: invoice }),
        payInvoice: (invoiceId, paymentMethod) => request(`/api/billing/${encodeURIComponent(invoiceId)}/pay`, { method: 'PATCH', body: { paymentMethod } }),
        getReports: () => request('/api/reports'),
        createReport: (report) => request('/api/reports', { method: 'POST', body: report }),
        updateReport: (reportId, reviewed) => request(`/api/reports/${encodeURIComponent(reportId)}`, { method: 'PATCH', body: { reviewed } }),
        getAuditLog: (limit = 100) => request(`/api/audit?limit=${encodeURIComponent(limit)}`),
    };
}
