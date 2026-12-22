import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../backend/server.mjs';
import { createApiClient } from '../js/api-client.js';

const STAFF_PASS = 'StaffSecret#2026';
const PATIENT_PASS = 'PatientPass#2026';

function createCookieJarFetch() {
    const jar = new Map();
    return async (url, options = {}) => {
        const headers = { ...(options.headers || {}) };
        if (jar.size > 0) {
            headers.Cookie = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
        }
        const res = await fetch(url, { ...options, headers });
        const setCookie = res.headers.get('set-cookie');
        if (setCookie) {
            const firstPart = setCookie.split(';')[0];
            const idx = firstPart.indexOf('=');
            if (idx > 0) {
                const name = firstPart.slice(0, idx).trim();
                const value = firstPart.slice(idx + 1).trim();
                if (!value || /Max-Age=0/i.test(setCookie)) jar.delete(name);
                else jar.set(name, value);
            }
        }
        return res;
    };
}

describe('optional backend API & client adapter', () => {
    let tmpDir;
    let dataFile;
    let auditFile;
    let server;
    let baseUrl;

    before(async () => {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mediflow-backend-test-'));
        dataFile = path.join(tmpDir, 'db.json');
        auditFile = path.join(tmpDir, 'audit.jsonl');
        server = createServer({
            dataFile,
            auditFile,
            secureCookies: false,
            allowedOrigins: ['http://localhost:8000'],
            seedStaffPassword: STAFF_PASS,
        });
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
    });

    after(async () => {
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('serves health check and rejects unauthenticated protected routes', async () => {
        const api = createApiClient({ baseUrl, fetchImpl: createCookieJarFetch() });
        const health = await api.health();
        assert.equal(health.status, 'ok');
        assert.equal(health.app, 'MediFlow');

        await assert.rejects(() => api.me(), (err) => err.status === 401);
        await assert.rejects(() => api.getBilling(), (err) => err.status === 401);
    });

    it('registers patients safely with scrypt hashing and forces patient role', async () => {
        const api = createApiClient({ baseUrl, fetchImpl: createCookieJarFetch() });
        const { user } = await api.register({
            name: 'Ananya Rao',
            email: 'ananya@example.com',
            phone: '9876543210',
            password: PATIENT_PASS,
            role: 'doctor', // must be ignored by server
        });
        assert.equal(user.role, 'patient');
        assert.equal(user.passwordHash, undefined);
        assert.equal(user.passwordSalt, undefined);

        // Verify persisted file contains no plaintext passwords
        const rawDb = fs.readFileSync(dataFile, 'utf8');
        assert.equal(rawDb.includes(PATIENT_PASS), false);
        assert.equal(rawDb.includes(STAFF_PASS), false);
        assert.equal(rawDb.includes('passwordHash'), true);

        // Duplicate email rejected
        await assert.rejects(
            () => api.register({ name: 'Duplicate', email: 'ananya@example.com', phone: '9876543210', password: PATIENT_PASS }),
            (err) => err.status === 409
        );
    });

    it('enforces RBAC and executes an end-to-end cross-role visit workflow', async () => {
        const patientApi = createApiClient({ baseUrl, fetchImpl: createCookieJarFetch() });
        await assert.rejects(
            () => patientApi.login({ email: 'ananya@example.com', password: 'WrongPassword!' }),
            (err) => err.status === 401
        );
        await patientApi.login({ email: 'ananya@example.com', password: PATIENT_PASS });

        // Patient blocked from staff endpoints
        await assert.rejects(() => patientApi.getBilling(), (err) => err.status === 403);
        await assert.rejects(() => patientApi.getInventory(), (err) => err.status === 403);
        await assert.rejects(() => patientApi.getAuditLog(), (err) => err.status === 403);
        await assert.rejects(
            () => patientApi.createVisit({ name: 'Unauthorized', phone: '9999999999' }),
            (err) => err.status === 403
        );

        // Reception creates visit and updates vitals
        const receptionApi = createApiClient({ baseUrl, fetchImpl: createCookieJarFetch() });
        await receptionApi.login({ email: 'reception@mediflow.local', password: STAFF_PASS });
        const { visit } = await receptionApi.createVisit({
            name: 'Ananya Rao',
            phone: '9876543210',
            type: 'specialist',
            allergies: 'Penicillin',
            complaint: 'Recurring migraine',
        });
        assert.match(visit.token, /^A-\d+$/);
        assert.equal(visit.status, 'Waiting');

        await receptionApi.updateVisitVitals(visit.id, { temp: '99.1°F', bp: '122/80 mmHg' });

        // Doctor completes consultation and server recomputes specialist fee ($200)
        const doctorApi = createApiClient({ baseUrl, fetchImpl: createCookieJarFetch() });
        await doctorApi.login({ email: 'doctor@mediflow.local', password: STAFF_PASS });
        const { visit: consulted } = await doctorApi.updateVisitStatus(visit.id, {
            status: 'Consulted',
            clinicalNotes: 'Prescribed Paracetamol',
            prescribedMeds: [{ name: 'Paracetamol 500mg', qty: 6 }],
        });
        assert.equal(consulted.status, 'Consulted');

        const { invoice } = await doctorApi.createInvoice({
            visitId: visit.id,
            token: visit.token,
            name: visit.name,
            phone: visit.phone,
            consultationType: 'specialist',
        });
        assert.equal(invoice.amt, 200);

        // Pharmacy adjusts inventory and dispenses
        const pharmacyApi = createApiClient({ baseUrl, fetchImpl: createCookieJarFetch() });
        await pharmacyApi.login({ email: 'pharmacy@mediflow.local', password: STAFF_PASS });
        const { inventory } = await pharmacyApi.getInventory();
        const para = inventory.find((m) => m.id === 'med-paracetamol');
        const { item: updatedItem } = await pharmacyApi.updateInventoryItem(para.id, { stockDelta: -6 });
        assert.equal(updatedItem.stock, para.stock - 6);
        await pharmacyApi.updateVisitStatus(visit.id, { status: 'Dispensed' });

        // Billing settles invoice and completes visit
        const billingApi = createApiClient({ baseUrl, fetchImpl: createCookieJarFetch() });
        await billingApi.login({ email: 'billing@mediflow.local', password: STAFF_PASS });
        const { invoice: paid } = await billingApi.payInvoice(invoice.id, 'Card');
        assert.equal(paid.status, 'Paid');
        assert.equal(paid.paymentMethod, 'Card');
        const { visit: completed } = await billingApi.updateVisitStatus(visit.id, { status: 'Completed' });
        assert.equal(completed.status, 'Completed');

        // Patient sees own scoped visit & submits discomfort report
        const patientState = await patientApi.getState();
        assert.equal(patientState.receptionQ.length, 1);
        assert.equal(patientState.receptionQ[0].token, visit.token);
        const { report } = await patientApi.createReport({ painLevel: 'mild', symptoms: 'Headache reduced slightly.' });
        const { report: reviewed } = await doctorApi.updateReport(report.id, true);
        assert.equal(reviewed.reviewed, true);

        // Audit log contains workflow events and zero secrets
        const { entries } = await doctorApi.getAuditLog(50);
        assert(entries.length >= 6);
        const serializedAudit = JSON.stringify(entries);
        assert.equal(serializedAudit.includes(STAFF_PASS), false);
        assert.equal(serializedAudit.includes(PATIENT_PASS), false);

        // Logout invalidates session
        await patientApi.logout();
        await assert.rejects(() => patientApi.me(), (err) => err.status === 401);
    });
});
