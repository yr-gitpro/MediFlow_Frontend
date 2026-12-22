import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MEDICATION_CATALOG } from '../js/constants.js';
import { createSupabaseClient, SupabaseError } from '../js/supabase-client.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeMemorySession() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v)),
        removeItem: (k) => map.delete(k),
    };
}

describe('supabase schema & client adapter', () => {
    it('enables RLS on every public table and defines security-hardened triggers & RPCs', () => {
        const sql = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '001_initial_schema.sql'), 'utf8');
        const tables = [...sql.matchAll(/create table if not exists public\.([a-z_]+)/g)].map((m) => m[1]);
        assert(tables.length >= 9, `Expected >= 9 tables, found ${tables.length}`);

        for (const tbl of tables) {
            assert(
                sql.includes(`alter table public.${tbl} enable row level security;`),
                `Missing RLS enable statement for public.${tbl}`
            );
        }

        // Security guarantees (hardened private schema + cached initPlan RLS + SECURITY INVOKER RPCs)
        assert(sql.includes('create schema if not exists private;'));
        assert(sql.includes("values (new.id, v_name, lower(new.email), v_phone, 'patient')"));
        assert(sql.includes('prevent_role_escalation'));
        assert(sql.includes('function public.next_visit_token'));
        assert(sql.includes('function public.dispense_inventory'));
        assert(sql.includes('function public.create_consultation_invoice'));
        assert(sql.includes('security invoker'));
        assert(sql.includes('(select auth.uid())'));
        assert(sql.includes('revoke all on function public.next_visit_token(date) from public, anon;'));
        assert(sql.includes('revoke all on function public.dispense_inventory(text, integer) from public, anon;'));
        assert(sql.includes('revoke all on function public.create_consultation_invoice(uuid) from public, anon;'));
        assert(sql.includes('create trigger trg_audit_visits'));
        assert.equal(/insert into public\.audit_log/i.test(sql.split('-- 5. Row-Level Security')[1]), false);
    });

    it('seeds all catalog medication IDs matching js/constants.js', () => {
        const seedSql = fs.readFileSync(path.join(ROOT, 'supabase', 'seed.sql'), 'utf8');
        for (const med of MEDICATION_CATALOG) {
            assert(seedSql.includes(`'${med.id}'`), `seed.sql missing ${med.id}`);
        }
    });

    it('rejects privileged service_role and sb_secret_ keys in browser client', () => {
        const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
        const payload = Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url');
        const fakeServiceKey = `${header}.${payload}.signature`;
        assert.throws(
            () => createSupabaseClient({
                url: 'https://demo.supabase.co',
                anonKey: fakeServiceKey,
                fetchImpl: async () => new Response('{}'),
                sessionStore: makeMemorySession(),
            }),
            /service_role/
        );
        assert.throws(
            () => createSupabaseClient({
                url: 'https://demo.supabase.co',
                anonKey: 'sb_secret_not_allowed_in_browser',
                fetchImpl: async () => new Response('{}'),
                sessionStore: makeMemorySession(),
            }),
            /sb_secret_/
        );
    });

    it('sends proper Supabase Auth, PostgREST, and RPC requests and surfaces API errors', async () => {
        const calls = [];
        const mockFetch = async (url, opts = {}) => {
            calls.push({ url, method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body ? JSON.parse(opts.body) : null });
            if (url.endsWith('/auth/v1/token?grant_type=password')) {
                return new Response(JSON.stringify({ access_token: 'tok-abc', user: { id: 'u-1', email: 'doc@clinic.test' } }), {
                    status: 200,
                    headers: { 'content-type': 'application/json' },
                });
            }
            if (url.endsWith('/rest/v1/rpc/next_visit_token')) {
                return new Response(JSON.stringify('A-41'), {
                    status: 200,
                    headers: { 'content-type': 'application/json' },
                });
            }
            if (url.endsWith('/rest/v1/visits') && opts.method === 'POST') {
                return new Response(JSON.stringify([{ id: 'v-1', token: 'A-41', status: 'Waiting' }]), {
                    status: 201,
                    headers: { 'content-type': 'application/json' },
                });
            }
            if (url.endsWith('/rest/v1/rpc/dispense_inventory')) {
                return new Response(JSON.stringify({ id: 'med-paracetamol', stock: 114 }), {
                    status: 200,
                    headers: { 'content-type': 'application/json' },
                });
            }
            if (url.endsWith('/rest/v1/rpc/create_consultation_invoice')) {
                return new Response(JSON.stringify({ id: 'inv-1', amount: 200 }), {
                    status: 200,
                    headers: { 'content-type': 'application/json' },
                });
            }
            if (url.endsWith('/auth/v1/logout')) {
                return new Response(null, { status: 204 });
            }
            return new Response(JSON.stringify({ message: 'Forbidden by RLS' }), {
                status: 403,
                headers: { 'content-type': 'application/json' },
            });
        };

        const sessionStore = makeMemorySession();
        const sb = createSupabaseClient({
            url: 'https://demo.supabase.co',
            anonKey: 'sb_publishable_demo_anon',
            fetchImpl: mockFetch,
            sessionStore,
        });

        await sb.signInWithPassword({ email: 'doc@clinic.test', password: 'SecretPassword!' });
        assert.equal(calls[0].headers.Authorization, undefined, 'sb_publishable key must not be sent as Bearer token');
        assert.equal(calls[0].headers.apikey, 'sb_publishable_demo_anon');
        assert.equal(sb.getSession().access_token, 'tok-abc');

        const visit = await sb.createVisit({ patient_name: 'Ananya Rao', patient_phone: '9876543210' });
        assert.equal(visit.token, 'A-41');
        assert.equal(calls.find((c) => c.url.endsWith('/rest/v1/visits')).headers.Authorization, 'Bearer tok-abc');
        assert.equal(calls.find((c) => c.url.endsWith('/rest/v1/visits')).headers.apikey, 'sb_publishable_demo_anon');

        const dispensed = await sb.dispenseInventory('med-paracetamol', 6);
        assert.equal(dispensed.stock, 114);

        const invoice = await sb.createConsultationInvoice('v-1');
        assert.equal(invoice.amount, 200);

        await assert.rejects(() => sb.listAuditLog(10), (err) => err instanceof SupabaseError && err.status === 403);

        await sb.signOut();
        assert.equal(sb.getSession(), null);
    });
});
