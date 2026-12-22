import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    CONSULTATION_FEES,
    DEFAULT_TOKEN_BASE,
    MEDICATION_CATALOG,
    PAYMENT_METHODS,
    SCHEMA_VERSION,
} from '../js/constants.js';

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const SESSION_COOKIE_NAME = 'mediflow_session';
const STAFF_ROLES = new Set(['reception', 'doctor', 'pharmacy', 'billing']);
const VALID_VISIT_STATUSES = new Set(['Waiting', 'Consulted', 'Dispensed', 'Completed', 'Cancelled']);
const VALID_PAIN_LEVELS = new Set(['mild', 'moderate', 'severe']);

const STAFF_SEED_ACCOUNTS = [
    { id: 'staff-reception', name: 'Reception Desk', email: 'reception@mediflow.local', phone: '9000000001', role: 'reception' },
    { id: 'staff-doctor', name: 'Dr. Smith', email: 'doctor@mediflow.local', phone: '9000000002', role: 'doctor' },
    { id: 'staff-pharmacy', name: 'Clinic Pharmacy', email: 'pharmacy@mediflow.local', phone: '9000000003', role: 'pharmacy' },
    { id: 'staff-billing', name: 'Billing Counter', email: 'billing@mediflow.local', phone: '9000000004', role: 'billing' },
];

export function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
    return { salt, hash };
}

export function verifyPassword(password, salt, expectedHash) {
    if (typeof password !== 'string' || typeof salt !== 'string' || typeof expectedHash !== 'string') {
        return false;
    }
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
}

function hashSessionToken(token) {
    return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function sanitizeUser(user) {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        role: user.role,
        createdAt: user.createdAt,
    };
}

function createInitialState() {
    return {
        app: 'MediFlow',
        schemaVersion: SCHEMA_VERSION,
        tokenCounter: DEFAULT_TOKEN_BASE,
        users: [],
        receptionQ: [],
        doctorQ: [],
        pharmacyQ: [],
        billingQ: [],
        appointments: [],
        inventory: MEDICATION_CATALOG.map((item) => ({ ...item })),
        medReminders: [],
        patientReports: [],
    };
}

function atomicWriteJson(filePath, data) {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
}

function loadState(filePath) {
    if (!filePath || !fs.existsSync(filePath)) return createInitialState();
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    const base = createInitialState();
    return {
        ...base,
        ...parsed,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        receptionQ: Array.isArray(parsed.receptionQ) ? parsed.receptionQ : [],
        doctorQ: Array.isArray(parsed.doctorQ) ? parsed.doctorQ : [],
        pharmacyQ: Array.isArray(parsed.pharmacyQ) ? parsed.pharmacyQ : [],
        billingQ: Array.isArray(parsed.billingQ) ? parsed.billingQ : [],
        appointments: Array.isArray(parsed.appointments) ? parsed.appointments : [],
        inventory: Array.isArray(parsed.inventory) ? parsed.inventory : base.inventory,
        medReminders: Array.isArray(parsed.medReminders) ? parsed.medReminders : [],
        patientReports: Array.isArray(parsed.patientReports) ? parsed.patientReports : [],
        tokenCounter: Number.isFinite(parsed.tokenCounter) ? parsed.tokenCounter : DEFAULT_TOKEN_BASE,
    };
}

function parseCookies(cookieHeader) {
    const out = {};
    if (!cookieHeader) return out;
    for (const part of String(cookieHeader).split(';')) {
        const idx = part.indexOf('=');
        if (idx === -1) continue;
        const key = part.slice(0, idx).trim();
        const val = part.slice(idx + 1).trim();
        if (key) out[key] = decodeURIComponent(val);
    }
    return out;
}

function roundMoney(value) {
    return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function cleanText(value, maxLen = 300) {
    return String(value ?? '').trim().slice(0, maxLen);
}

function makeId(prefix) {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
}

function matchesPatient(record, user) {
    if (!record || !user) return false;
    if (record.userId && record.userId === user.id) return true;
    const phone = String(user.phone || '').trim();
    if (phone && String(record.phone || '').trim() === phone) return true;
    const userName = String(user.name || '').trim().toLowerCase();
    const recName = String(record.name || record.patientName || record.source || '').trim().toLowerCase();
    return Boolean(userName && recName && userName === recName);
}

function applySecurityHeaders(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
}

function applyCorsHeaders(req, res, allowedOrigins) {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    }
}

function sendJson(res, status, payload) {
    const body = JSON.stringify(payload);
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(body);
}

function readJsonBody(req) {
    return new Promise((resolve, reject) => {
        let total = 0;
        const chunks = [];
        let aborted = false;

        req.on('data', (chunk) => {
            total += chunk.length;
            if (total > MAX_BODY_BYTES) {
                aborted = true;
                const err = new Error('Request body exceeds 1 MB limit.');
                err.status = 413;
                reject(err);
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });

        req.on('end', () => {
            if (aborted) return;
            if (total === 0) {
                resolve({});
                return;
            }
            try {
                const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    const err = new Error('JSON body must be an object.');
                    err.status = 400;
                    reject(err);
                    return;
                }
                resolve(parsed);
            } catch {
                const err = new Error('Malformed JSON request body.');
                err.status = 400;
                reject(err);
            }
        });

        req.on('error', (err) => {
            if (!aborted) reject(err);
        });
    });
}

function createAuditLogger(auditFile) {
    const memoryEntries = [];
    const append = (entry) => {
        const record = { timestamp: new Date().toISOString(), ...entry };
        memoryEntries.push(record);
        if (memoryEntries.length > 500) memoryEntries.shift();
        if (auditFile) {
            fs.mkdirSync(path.dirname(auditFile), { recursive: true });
            fs.appendFileSync(auditFile, `${JSON.stringify(record)}\n`, { encoding: 'utf8', mode: 0o600 });
        }
    };
    const readRecent = (limit = 100) => {
        const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
        if (auditFile && fs.existsSync(auditFile)) {
            const lines = fs.readFileSync(auditFile, 'utf8').trim().split('\n').filter(Boolean);
            return lines.slice(-safeLimit).map((line) => JSON.parse(line)).reverse();
        }
        return [...memoryEntries].slice(-safeLimit).reverse();
    };
    return { append, readRecent };
}

export function createServer(options = {}) {
    const dataFile = options.dataFile ?? path.join(process.cwd(), 'backend', 'data', 'mediflow-db.json');
    const auditFile = options.auditFile === null
        ? null
        : (options.auditFile ?? path.join(path.dirname(dataFile), 'audit.jsonl'));
    const secureCookies = options.secureCookies ?? (process.env.NODE_ENV === 'production');
    const rawOrigins = options.allowedOrigins
        ?? (process.env.ALLOWED_ORIGINS || process.env.ALLOWED_ORIGIN || 'http://localhost:8000,http://127.0.0.1:8000,http://localhost:4173,http://127.0.0.1:4173')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    const allowedOrigins = new Set(rawOrigins);

    const state = loadState(dataFile);
    const sessions = new Map(); // sha256(token) -> { userId, role, expiresAt }
    const audit = createAuditLogger(auditFile);

    const persist = () => {
        if (dataFile) atomicWriteJson(dataFile, state);
    };

    const seedStaffAccounts = (password) => {
        let seeded = 0;
        for (const acct of STAFF_SEED_ACCOUNTS) {
            if (state.users.some((u) => u.email === acct.email)) continue;
            const { salt, hash } = hashPassword(password);
            state.users.push({
                ...acct,
                passwordSalt: salt,
                passwordHash: hash,
                createdAt: new Date().toISOString(),
            });
            seeded += 1;
        }
        if (seeded > 0) persist();
        return seeded;
    };

    if (options.seedStaffPassword) {
        seedStaffAccounts(options.seedStaffPassword);
    }

    const getAuthUser = (req) => {
        const cookies = parseCookies(req.headers.cookie);
        const token = cookies[SESSION_COOKIE_NAME];
        if (!token) return null;
        const tokenHash = hashSessionToken(token);
        const session = sessions.get(tokenHash);
        if (!session) return null;
        if (Date.now() > session.expiresAt) {
            sessions.delete(tokenHash);
            return null;
        }
        const user = state.users.find((u) => u.id === session.userId);
        if (!user) {
            sessions.delete(tokenHash);
            return null;
        }
        return { user, tokenHash };
    };

    const requireAuth = (req, res) => {
        const auth = getAuthUser(req);
        if (!auth) {
            sendJson(res, 401, { error: 'Authentication required.' });
            return null;
        }
        return auth;
    };

    const requireRoles = (req, res, allowed) => {
        const auth = requireAuth(req, res);
        if (!auth) return null;
        if (!allowed.includes(auth.user.role)) {
            sendJson(res, 403, { error: 'Forbidden: insufficient role permissions.' });
            return null;
        }
        return auth;
    };

    const setSessionCookie = (res, rawToken) => {
        const parts = [
            `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
            'HttpOnly',
            'SameSite=Lax',
            'Path=/',
            `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
        ];
        if (secureCookies) parts.push('Secure');
        res.setHeader('Set-Cookie', parts.join('; '));
    };

    const clearSessionCookie = (res) => {
        const parts = [
            `${SESSION_COOKIE_NAME}=`,
            'HttpOnly',
            'SameSite=Lax',
            'Path=/',
            'Max-Age=0',
        ];
        if (secureCookies) parts.push('Secure');
        res.setHeader('Set-Cookie', parts.join('; '));
    };

    const nextToken = () => {
        state.tokenCounter += 1;
        return `A-${state.tokenCounter}`;
    };

    const server = http.createServer(async (req, res) => {
        applySecurityHeaders(res);
        applyCorsHeaders(req, res, allowedOrigins);

        if (req.method === 'OPTIONS') {
            res.statusCode = 204;
            res.end();
            return;
        }

        const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
        const pathname = reqUrl.pathname;
        const method = req.method || 'GET';

        // Reject cross-origin state-changing requests from disallowed Origins
        if ((method === 'POST' || method === 'PATCH') && req.headers.origin && !allowedOrigins.has(req.headers.origin)) {
            sendJson(res, 403, { error: 'Origin not allowed.' });
            return;
        }

        try {
            if (method === 'GET' && pathname === '/api/health') {
                sendJson(res, 200, {
                    status: 'ok',
                    app: 'MediFlow',
                    schemaVersion: SCHEMA_VERSION,
                    mode: 'backend',
                });
                return;
            }

            // --- Authentication ---
            if (method === 'POST' && pathname === '/api/auth/register') {
                const body = await readJsonBody(req);
                const name = cleanText(body.name, 120);
                const email = cleanText(body.email, 160).toLowerCase();
                const phone = cleanText(body.phone, 20);
                const password = typeof body.password === 'string' ? body.password : '';

                if (name.length < 2) {
                    sendJson(res, 400, { error: 'Name must be at least 2 characters.' });
                    return;
                }
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                    sendJson(res, 400, { error: 'A valid email address is required.' });
                    return;
                }
                if (!/^\d{10}$/.test(phone)) {
                    sendJson(res, 400, { error: 'Phone must be a 10-digit mobile number.' });
                    return;
                }
                if (password.length < 8) {
                    sendJson(res, 400, { error: 'Password must be at least 8 characters.' });
                    return;
                }
                if (state.users.some((u) => u.email === email)) {
                    sendJson(res, 409, { error: 'An account with this email already exists.' });
                    return;
                }

                // Public registration always creates a patient account (prevents role escalation).
                const { salt, hash } = hashPassword(password);
                const user = {
                    id: makeId('pat'),
                    name,
                    email,
                    phone,
                    role: 'patient',
                    passwordSalt: salt,
                    passwordHash: hash,
                    createdAt: new Date().toISOString(),
                };
                state.users.push(user);
                persist();
                audit.append({
                    actorId: user.id,
                    actorRole: 'patient',
                    action: 'auth.register',
                    resource: 'user',
                    resourceId: user.id,
                });
                sendJson(res, 201, { user: sanitizeUser(user) });
                return;
            }

            if (method === 'POST' && pathname === '/api/auth/login') {
                const body = await readJsonBody(req);
                const email = cleanText(body.email, 160).toLowerCase();
                const password = typeof body.password === 'string' ? body.password : '';

                const user = state.users.find((u) => u.email === email);
                if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
                    sendJson(res, 401, { error: 'Invalid email or password.' });
                    return;
                }

                const rawToken = crypto.randomBytes(32).toString('base64url');
                sessions.set(hashSessionToken(rawToken), {
                    userId: user.id,
                    role: user.role,
                    expiresAt: Date.now() + SESSION_TTL_MS,
                });
                setSessionCookie(res, rawToken);
                audit.append({
                    actorId: user.id,
                    actorRole: user.role,
                    action: 'auth.login',
                    resource: 'session',
                    resourceId: user.id,
                });
                sendJson(res, 200, { user: sanitizeUser(user) });
                return;
            }

            if (method === 'POST' && pathname === '/api/auth/logout') {
                const auth = getAuthUser(req);
                if (auth) {
                    sessions.delete(auth.tokenHash);
                    audit.append({
                        actorId: auth.user.id,
                        actorRole: auth.user.role,
                        action: 'auth.logout',
                        resource: 'session',
                        resourceId: auth.user.id,
                    });
                }
                clearSessionCookie(res);
                sendJson(res, 200, { ok: true });
                return;
            }

            if (method === 'GET' && pathname === '/api/auth/me') {
                const auth = requireAuth(req, res);
                if (!auth) return;
                sendJson(res, 200, { user: sanitizeUser(auth.user) });
                return;
            }

            // --- Role-scoped state snapshot ---
            if (method === 'GET' && pathname === '/api/state') {
                const auth = requireAuth(req, res);
                if (!auth) return;
                const { user } = auth;
                if (user.role === 'patient') {
                    sendJson(res, 200, {
                        role: user.role,
                        receptionQ: state.receptionQ.filter((v) => matchesPatient(v, user)),
                        billingQ: state.billingQ.filter((b) => matchesPatient(b, user)),
                        medReminders: state.medReminders.filter((r) => matchesPatient(r, user)),
                        patientReports: state.patientReports.filter((r) => matchesPatient(r, user)),
                    });
                    return;
                }
                sendJson(res, 200, {
                    role: user.role,
                    receptionQ: state.receptionQ,
                    doctorQ: STAFF_ROLES.has(user.role) ? state.doctorQ : [],
                    pharmacyQ: user.role === 'pharmacy' || user.role === 'doctor' ? state.pharmacyQ : [],
                    billingQ: user.role === 'billing' ? state.billingQ : [],
                    appointments: user.role === 'reception' || user.role === 'doctor' ? state.appointments : [],
                    inventory: user.role === 'pharmacy' || user.role === 'doctor' ? state.inventory : [],
                    patientReports: user.role === 'doctor' ? state.patientReports : [],
                    medReminders: [],
                });
                return;
            }

            // --- Visits ---
            if (method === 'POST' && pathname === '/api/visits') {
                const auth = requireRoles(req, res, ['reception']);
                if (!auth) return;
                const body = await readJsonBody(req);
                const name = cleanText(body.name, 120);
                const phone = cleanText(body.phone, 20);
                const type = body.type === 'specialist' ? 'specialist' : 'general';
                if (name.length < 2 || !/^\d{10}$/.test(phone)) {
                    sendJson(res, 400, { error: 'Valid patient name and 10-digit phone are required.' });
                    return;
                }

                const token = nextToken();
                const id = `${token}-${crypto.randomBytes(3).toString('hex')}`;
                const nowIso = new Date().toISOString();
                const visit = {
                    id,
                    token,
                    name,
                    phone,
                    type,
                    age: cleanText(body.age || 'Not recorded', 40),
                    allergies: cleanText(body.allergies, 200),
                    complaint: cleanText(body.complaint || 'Not recorded', 300),
                    temp: cleanText(body.temp || 'Pending triage', 40),
                    bp: cleanText(body.bp || 'Pending triage', 40),
                    spo2: cleanText(body.spo2 || 'Pending triage', 40),
                    time: new Date(nowIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    createdAt: nowIso,
                    status: 'Waiting',
                };
                state.receptionQ.push(visit);
                state.doctorQ.push({
                    id,
                    token,
                    name,
                    phone,
                    type,
                    age: visit.age,
                    allergies: visit.allergies,
                    complaint: visit.complaint,
                    temp: visit.temp,
                    bp: visit.bp,
                    spo2: visit.spo2,
                });
                persist();
                audit.append({
                    actorId: auth.user.id,
                    actorRole: auth.user.role,
                    action: 'visit.create',
                    resource: 'visit',
                    resourceId: id,
                    detail: token,
                });
                sendJson(res, 201, { visit });
                return;
            }

            const vitalsMatch = /^\/api\/visits\/([^/]+)\/vitals$/.exec(pathname);
            if (method === 'PATCH' && vitalsMatch) {
                const auth = requireRoles(req, res, ['reception', 'doctor']);
                if (!auth) return;
                const visitId = decodeURIComponent(vitalsMatch[1]);
                const body = await readJsonBody(req);
                const rIdx = state.receptionQ.findIndex((v) => v.id === visitId || v.token === visitId);
                if (rIdx === -1) {
                    sendJson(res, 404, { error: 'Visit not found.' });
                    return;
                }
                const updates = {};
                for (const field of ['temp', 'bp', 'spo2', 'allergies', 'complaint', 'age']) {
                    if (body[field] !== undefined) updates[field] = cleanText(body[field], 200);
                }
                state.receptionQ[rIdx] = { ...state.receptionQ[rIdx], ...updates };
                const dIdx = state.doctorQ.findIndex((v) => v.id === state.receptionQ[rIdx].id);
                if (dIdx > -1) state.doctorQ[dIdx] = { ...state.doctorQ[dIdx], ...updates };
                persist();
                audit.append({
                    actorId: auth.user.id,
                    actorRole: auth.user.role,
                    action: 'visit.vitals.update',
                    resource: 'visit',
                    resourceId: state.receptionQ[rIdx].id,
                });
                sendJson(res, 200, { visit: state.receptionQ[rIdx] });
                return;
            }

            const statusMatch = /^\/api\/visits\/([^/]+)\/status$/.exec(pathname);
            if (method === 'PATCH' && statusMatch) {
                const auth = requireRoles(req, res, ['reception', 'doctor', 'pharmacy', 'billing']);
                if (!auth) return;
                const visitId = decodeURIComponent(statusMatch[1]);
                const body = await readJsonBody(req);
                const nextStatus = cleanText(body.status, 30);
                if (!VALID_VISIT_STATUSES.has(nextStatus)) {
                    sendJson(res, 400, { error: 'Invalid visit status.' });
                    return;
                }
                const rolePermissions = {
                    reception: new Set(['Cancelled']),
                    doctor: new Set(['Consulted']),
                    pharmacy: new Set(['Dispensed']),
                    billing: new Set(['Completed']),
                };
                if (!rolePermissions[auth.user.role]?.has(nextStatus)) {
                    sendJson(res, 403, { error: `Role "${auth.user.role}" cannot transition visit to "${nextStatus}".` });
                    return;
                }
                const rIdx = state.receptionQ.findIndex((v) => v.id === visitId || v.token === visitId);
                if (rIdx === -1) {
                    sendJson(res, 404, { error: 'Visit not found.' });
                    return;
                }
                const visit = state.receptionQ[rIdx];
                const updated = { ...visit, status: nextStatus };
                if (nextStatus === 'Consulted') {
                    updated.consultedAt = new Date().toISOString();
                    if (body.clinicalNotes !== undefined) updated.clinicalNotes = cleanText(body.clinicalNotes, 1000);
                    state.doctorQ = state.doctorQ.filter((d) => d.id !== visit.id);
                    if (Array.isArray(body.prescribedMeds) && body.prescribedMeds.length > 0) {
                        updated.prescribedMeds = body.prescribedMeds.slice(0, 30);
                        state.pharmacyQ.push({
                            id: visit.id,
                            token: visit.token,
                            name: visit.name,
                            phone: visit.phone,
                            age: visit.age,
                            allergies: visit.allergies,
                            doc: auth.user.name,
                            notes: updated.clinicalNotes || '',
                            meds: updated.prescribedMeds,
                            createdAt: updated.consultedAt,
                        });
                    }
                } else if (nextStatus === 'Dispensed') {
                    updated.dispensedAt = new Date().toISOString();
                    state.pharmacyQ = state.pharmacyQ.filter((p) => p.id !== visit.id);
                } else if (nextStatus === 'Cancelled') {
                    updated.cancelledAt = new Date().toISOString();
                    state.doctorQ = state.doctorQ.filter((d) => d.id !== visit.id);
                } else if (nextStatus === 'Completed') {
                    updated.completedAt = new Date().toISOString();
                }
                state.receptionQ[rIdx] = updated;
                persist();
                audit.append({
                    actorId: auth.user.id,
                    actorRole: auth.user.role,
                    action: 'visit.status.update',
                    resource: 'visit',
                    resourceId: visit.id,
                    detail: nextStatus,
                });
                sendJson(res, 200, { visit: updated });
                return;
            }

            // --- Appointments ---
            if (method === 'GET' && pathname === '/api/appointments') {
                const auth = requireRoles(req, res, ['reception', 'doctor']);
                if (!auth) return;
                sendJson(res, 200, { appointments: state.appointments });
                return;
            }

            if (method === 'POST' && pathname === '/api/appointments') {
                const auth = requireRoles(req, res, ['reception', 'patient']);
                if (!auth) return;
                const body = await readJsonBody(req);
                const name = auth.user.role === 'patient' ? auth.user.name : cleanText(body.name, 120);
                const phone = auth.user.role === 'patient' ? auth.user.phone : cleanText(body.phone, 20);
                const date = cleanText(body.date, 20);
                const time = cleanText(body.time, 20);
                if (!name || !/^\d{10}$/.test(phone) || !date || !time) {
                    sendJson(res, 400, { error: 'Name, 10-digit phone, date, and time are required.' });
                    return;
                }
                const appointment = {
                    id: makeId('appt'),
                    userId: auth.user.role === 'patient' ? auth.user.id : undefined,
                    name,
                    phone,
                    date,
                    time,
                    type: body.type === 'specialist' ? 'specialist' : 'general',
                    reason: cleanText(body.reason, 250),
                    status: 'Scheduled',
                    createdAt: new Date().toISOString(),
                };
                state.appointments.push(appointment);
                persist();
                audit.append({
                    actorId: auth.user.id,
                    actorRole: auth.user.role,
                    action: 'appointment.create',
                    resource: 'appointment',
                    resourceId: appointment.id,
                });
                sendJson(res, 201, { appointment });
                return;
            }

            // --- Inventory ---
            if (method === 'GET' && pathname === '/api/inventory') {
                const auth = requireRoles(req, res, ['pharmacy', 'doctor']);
                if (!auth) return;
                sendJson(res, 200, { inventory: state.inventory });
                return;
            }

            if (method === 'POST' && pathname === '/api/inventory') {
                const auth = requireRoles(req, res, ['pharmacy']);
                if (!auth) return;
                const body = await readJsonBody(req);
                const name = cleanText(body.name, 120);
                const unitPrice = roundMoney(body.unitPrice);
                const stock = Math.max(0, Math.floor(Number(body.stock || 0)));
                const lowStockThreshold = Math.max(0, Math.floor(Number(body.lowStockThreshold ?? 15)));
                if (name.length < 2 || !Number.isFinite(unitPrice) || unitPrice < 0) {
                    sendJson(res, 400, { error: 'Valid medicine name and non-negative unitPrice are required.' });
                    return;
                }
                const item = {
                    id: makeId('med'),
                    name,
                    dose: cleanText(body.dose || 'Standard', 60),
                    unitPrice,
                    stock,
                    lowStockThreshold,
                };
                state.inventory.push(item);
                persist();
                audit.append({
                    actorId: auth.user.id,
                    actorRole: auth.user.role,
                    action: 'inventory.create',
                    resource: 'inventory',
                    resourceId: item.id,
                });
                sendJson(res, 201, { item });
                return;
            }

            const invMatch = /^\/api\/inventory\/([^/]+)$/.exec(pathname);
            if (method === 'PATCH' && invMatch) {
                const auth = requireRoles(req, res, ['pharmacy']);
                if (!auth) return;
                const itemId = decodeURIComponent(invMatch[1]);
                const idx = state.inventory.findIndex((m) => m.id === itemId);
                if (idx === -1) {
                    sendJson(res, 404, { error: 'Inventory item not found.' });
                    return;
                }
                const body = await readJsonBody(req);
                const current = { ...state.inventory[idx] };
                if (body.stockDelta !== undefined) {
                    const delta = Math.trunc(Number(body.stockDelta));
                    if (!Number.isFinite(delta)) {
                        sendJson(res, 400, { error: 'Invalid stockDelta.' });
                        return;
                    }
                    current.stock = Math.max(0, current.stock + delta);
                } else if (body.stock !== undefined) {
                    const nextStock = Math.floor(Number(body.stock));
                    if (!Number.isFinite(nextStock) || nextStock < 0) {
                        sendJson(res, 400, { error: 'Invalid stock count.' });
                        return;
                    }
                    current.stock = nextStock;
                }
                if (body.unitPrice !== undefined) {
                    const nextPrice = roundMoney(body.unitPrice);
                    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
                        sendJson(res, 400, { error: 'Invalid unitPrice.' });
                        return;
                    }
                    current.unitPrice = nextPrice;
                }
                if (body.lowStockThreshold !== undefined) {
                    current.lowStockThreshold = Math.max(0, Math.floor(Number(body.lowStockThreshold)));
                }
                state.inventory[idx] = current;
                persist();
                audit.append({
                    actorId: auth.user.id,
                    actorRole: auth.user.role,
                    action: 'inventory.update',
                    resource: 'inventory',
                    resourceId: current.id,
                    detail: `stock=${current.stock}`,
                });
                sendJson(res, 200, { item: current });
                return;
            }

            // --- Billing ---
            if (method === 'GET' && pathname === '/api/billing') {
                const auth = requireRoles(req, res, ['billing']);
                if (!auth) return;
                sendJson(res, 200, { invoices: state.billingQ });
                return;
            }

            if (method === 'POST' && pathname === '/api/billing') {
                const auth = requireRoles(req, res, ['doctor', 'pharmacy', 'billing']);
                if (!auth) return;
                const body = await readJsonBody(req);
                const token = cleanText(body.token, 30);
                const name = cleanText(body.name, 120);
                if (!token || !name) {
                    sendJson(res, 400, { error: 'Invoice token and patient name are required.' });
                    return;
                }

                // Server-side fee calculation to prevent client price tampering.
                let lineItems = [];
                if (body.consultationType === 'general' || body.consultationType === 'specialist') {
                    const fee = CONSULTATION_FEES[body.consultationType];
                    lineItems = [{
                        label: `${body.consultationType === 'specialist' ? 'Specialist' : 'General'} Consultation`,
                        qty: 1,
                        unitPrice: fee,
                        lineTotal: fee,
                    }];
                } else if (Array.isArray(body.lineItems) && body.lineItems.length > 0) {
                    lineItems = body.lineItems.slice(0, 40).map((li) => {
                        const qty = Math.max(1, Math.min(500, Math.floor(Number(li.qty || 1))));
                        const label = cleanText(li.label || 'Item', 120);
                        const catalogMatch = state.inventory.find((m) => m.name.toLowerCase() === label.toLowerCase() || m.id === li.itemId);
                        const unitPrice = catalogMatch
                            ? roundMoney(catalogMatch.unitPrice)
                            : Math.max(0, roundMoney(li.unitPrice || 0));
                        return { label, qty, unitPrice, lineTotal: roundMoney(qty * unitPrice) };
                    });
                } else {
                    sendJson(res, 400, { error: 'Provide consultationType or non-empty lineItems.' });
                    return;
                }

                const amt = roundMoney(lineItems.reduce((sum, li) => sum + li.lineTotal, 0));
                const invoice = {
                    id: makeId('inv'),
                    visitId: cleanText(body.visitId, 80) || undefined,
                    token,
                    name,
                    phone: cleanText(body.phone, 20) || undefined,
                    desc: cleanText(body.desc || lineItems[0].label, 160),
                    lineItems,
                    amt,
                    status: 'Pending',
                    createdAt: new Date().toISOString(),
                };
                state.billingQ.push(invoice);
                persist();
                audit.append({
                    actorId: auth.user.id,
                    actorRole: auth.user.role,
                    action: 'billing.create',
                    resource: 'invoice',
                    resourceId: invoice.id,
                    detail: `${token}:${amt.toFixed(2)}`,
                });
                sendJson(res, 201, { invoice });
                return;
            }

            const payMatch = /^\/api\/billing\/([^/]+)\/pay$/.exec(pathname);
            if (method === 'PATCH' && payMatch) {
                const auth = requireRoles(req, res, ['billing']);
                if (!auth) return;
                const invoiceId = decodeURIComponent(payMatch[1]);
                const idx = state.billingQ.findIndex((b) => b.id === invoiceId);
                if (idx === -1) {
                    sendJson(res, 404, { error: 'Invoice not found.' });
                    return;
                }
                const body = await readJsonBody(req);
                const paymentMethod = cleanText(body.paymentMethod || 'Cash', 40);
                if (!PAYMENT_METHODS.includes(paymentMethod)) {
                    sendJson(res, 400, { error: `Unsupported payment method "${paymentMethod}".` });
                    return;
                }
                state.billingQ[idx] = {
                    ...state.billingQ[idx],
                    status: 'Paid',
                    paymentMethod,
                    paidAt: new Date().toISOString(),
                };
                persist();
                audit.append({
                    actorId: auth.user.id,
                    actorRole: auth.user.role,
                    action: 'billing.pay',
                    resource: 'invoice',
                    resourceId: state.billingQ[idx].id,
                    detail: paymentMethod,
                });
                sendJson(res, 200, { invoice: state.billingQ[idx] });
                return;
            }

            // --- Discomfort Reports ---
            if (method === 'GET' && pathname === '/api/reports') {
                const auth = requireRoles(req, res, ['doctor', 'patient']);
                if (!auth) return;
                const reports = auth.user.role === 'patient'
                    ? state.patientReports.filter((r) => matchesPatient(r, auth.user))
                    : state.patientReports;
                sendJson(res, 200, { reports });
                return;
            }

            if (method === 'POST' && pathname === '/api/reports') {
                const auth = requireRoles(req, res, ['patient']);
                if (!auth) return;
                const body = await readJsonBody(req);
                const painLevel = cleanText(body.painLevel || 'mild', 20).toLowerCase();
                const symptoms = cleanText(body.symptoms, 1000);
                if (!VALID_PAIN_LEVELS.has(painLevel) || symptoms.length < 3) {
                    sendJson(res, 400, { error: 'Valid painLevel and symptom description are required.' });
                    return;
                }
                const report = {
                    id: makeId('rpt'),
                    userId: auth.user.id,
                    patientName: auth.user.name,
                    phone: auth.user.phone,
                    painLevel,
                    symptoms,
                    reviewed: false,
                    createdAt: new Date().toISOString(),
                };
                state.patientReports.push(report);
                persist();
                audit.append({
                    actorId: auth.user.id,
                    actorRole: auth.user.role,
                    action: 'report.create',
                    resource: 'report',
                    resourceId: report.id,
                    detail: painLevel,
                });
                sendJson(res, 201, { report });
                return;
            }

            const reportMatch = /^\/api\/reports\/([^/]+)$/.exec(pathname);
            if (method === 'PATCH' && reportMatch) {
                const auth = requireRoles(req, res, ['doctor']);
                if (!auth) return;
                const reportId = decodeURIComponent(reportMatch[1]);
                const idx = state.patientReports.findIndex((r) => r.id === reportId);
                if (idx === -1) {
                    sendJson(res, 404, { error: 'Report not found.' });
                    return;
                }
                const body = await readJsonBody(req);
                const reviewed = Boolean(body.reviewed);
                state.patientReports[idx] = {
                    ...state.patientReports[idx],
                    reviewed,
                    reviewedAt: reviewed ? new Date().toISOString() : undefined,
                };
                persist();
                audit.append({
                    actorId: auth.user.id,
                    actorRole: auth.user.role,
                    action: 'report.update',
                    resource: 'report',
                    resourceId: reportId,
                    detail: reviewed ? 'reviewed' : 'reopened',
                });
                sendJson(res, 200, { report: state.patientReports[idx] });
                return;
            }

            // --- Audit Log (staff only) ---
            if (method === 'GET' && pathname === '/api/audit') {
                const auth = requireRoles(req, res, ['reception', 'doctor', 'pharmacy', 'billing']);
                if (!auth) return;
                const limit = reqUrl.searchParams.get('limit') || '100';
                sendJson(res, 200, { entries: audit.readRecent(limit) });
                return;
            }

            if (pathname.startsWith('/api/')) {
                sendJson(res, 404, { error: 'API route not found.' });
                return;
            }
            sendJson(res, 404, { error: 'Not found.' });
        } catch (err) {
            const status = Number.isInteger(err?.status) ? err.status : 500;
            sendJson(res, status, {
                error: status === 500 ? 'Internal server error.' : err.message,
            });
        }
    });

    server.seedStaffAccounts = seedStaffAccounts;
    server.dataFile = dataFile;
    server.auditFile = auditFile;
    return server;
}

const isMainEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainEntry) {
    const port = Number.parseInt(process.env.PORT || '8787', 10);
    const dataFile = process.env.MEDIFLOW_DATA_FILE || path.join(process.cwd(), 'backend', 'data', 'mediflow-db.json');
    const server = createServer({ dataFile });

    if (process.env.MEDIFLOW_DEMO_PASS && process.env.MEDIFLOW_DEMO_PASS.length >= 8) {
        server.seedStaffAccounts(process.env.MEDIFLOW_DEMO_PASS);
    } else if (!fs.existsSync(dataFile)) {
        const generatedPass = crypto.randomBytes(12).toString('base64url');
        server.seedStaffAccounts(generatedPass);
        console.log('Seeded local staff accounts (reception/doctor/pharmacy/billing@mediflow.local).');
        console.log(`Generated one-time startup password: ${generatedPass}`);
        console.log('Set MEDIFLOW_DEMO_PASS (8+ chars) to choose your own local dev password.');
    }

    server.listen(port, '127.0.0.1', () => {
        console.log(`MediFlow API server listening on http://127.0.0.1:${port}`);
    });
}
