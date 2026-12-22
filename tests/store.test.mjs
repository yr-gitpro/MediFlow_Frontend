import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    allocateNextToken,
    buildInvoicesCsv,
    createDefaultInventory,
    escapeCsvCell,
    exportBackupPayload,
    getDB,
    getInvoiceKey,
    getRecordId,
    importBackupPayload,
    initDatabase,
    resetMediFlowDB,
    setDB,
    updateReceptionStatus,
    validateBackupPayload,
} from '../js/store.js';
import { STORAGE_KEYS } from '../js/constants.js';

function makeMemoryStorage(seed = {}) {
    const map = new Map(Object.entries(seed));
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v)),
        removeItem: (k) => map.delete(k),
        clear: () => { throw new Error('localStorage.clear must never be called'); },
    };
}

describe('store module', () => {
    it('initializes all schema keys cleanly and recovers from corrupted JSON', () => {
        const storage = makeMemoryStorage({
            receptionQ: '{invalid-json',
            tokenCounter: 'not-a-number',
            otherAppKey: 'preserve-me',
        });
        initDatabase(storage);
        assert.deepEqual(getDB(STORAGE_KEYS.receptionQ, [], storage), []);
        assert.equal(allocateNextToken([], storage), 'A-41');
        assert.equal(storage.getItem('otherAppKey'), 'preserve-me');
        assert.equal(createDefaultInventory().length, 8);
    });

    it('prevents duplicate token allocation when tokenCounter is lowered manually', () => {
        const storage = makeMemoryStorage({ tokenCounter: '5' });
        const recQ = [{ token: 'A-41' }, { token: 'A-48' }];
        assert.equal(allocateNextToken(recQ, storage), 'A-49');
        assert.equal(allocateNextToken([...recQ, { token: 'A-49' }], storage), 'A-50');
    });

    it('resets only MediFlow keys and preserves unrelated origin keys and theme preference', () => {
        const storage = makeMemoryStorage({
            otherAppKey: 'keep',
            mediflow_theme: 'dark',
            billStats: JSON.stringify({ rev: 999 }),
        });
        initDatabase(storage);
        setDB(STORAGE_KEYS.receptionQ, [{ id: 'v1', token: 'A-41' }], { storage });
        resetMediFlowDB(storage);
        assert.deepEqual(getDB(STORAGE_KEYS.receptionQ, [], storage), []);
        assert.equal(storage.getItem('otherAppKey'), 'keep');
        assert.equal(storage.getItem('mediflow_theme'), 'dark');
        assert.equal(storage.getItem('billStats'), null);
    });

    it('resolves legacy and modern record/invoice IDs and updates reception status', () => {
        assert.equal(getRecordId({ id: 'v-1', token: 'A-41' }), 'v-1');
        assert.equal(getRecordId({ visitId: 'v-2', token: 'A-42' }), 'v-2');
        assert.equal(getRecordId({ token: 'A-43' }), 'A-43');
        assert.equal(getInvoiceKey({ id: 'inv-1' }, 0), 'inv-1');
        assert.equal(getInvoiceKey({ token: 'A-41', desc: 'Consult' }, 2), 'legacy-A-41-Consult-2');

        const recQ = [{ id: 'v-1', token: 'A-41', status: 'Waiting' }];
        assert.equal(updateReceptionStatus(recQ, 'v-1', 'A-41', 'Consulted', { clinicalNotes: 'OK' }), true);
        assert.equal(recQ[0].status, 'Consulted');
        assert.equal(recQ[0].clinicalNotes, 'OK');
        assert.equal(updateReceptionStatus(recQ, 'missing', 'A-99', 'Paid'), false);
    });

    it('neutralizes CSV formula injection (CWE-1236) and escapes quotes', () => {
        assert.equal(escapeCsvCell('=CMD|"/C calc"!A0'), '"\'=CMD|""/C calc""!A0"');
        assert.equal(escapeCsvCell('+1+1'), '"\'+1+1"');
        assert.equal(escapeCsvCell('-2*3'), '"\'-2*3"');
        assert.equal(escapeCsvCell('@SUM(A1)'), '"\'@SUM(A1)"');
        assert.equal(escapeCsvCell('Normal "Text"'), '"Normal ""Text"""');

        const csv = buildInvoicesCsv([
            {
                id: 'inv-1',
                token: 'A-41',
                name: '=HYPERLINK("http://bad")',
                desc: 'Pharmacy Medications',
                lineItems: [{ label: 'Paracetamol 500mg', qty: 6, unitPrice: 0.5 }],
                amt: 3,
                status: 'Paid',
                paymentMethod: 'Card',
            },
        ]);
        assert(csv.includes('"\'=HYPERLINK(""http://bad"")"'));
        assert(csv.includes('"Card"'));
        assert(csv.includes('"3.00"'));
    });

    it('exports, validates, and imports MediFlow JSON backups safely', () => {
        const storage = makeMemoryStorage();
        initDatabase(storage);
        setDB(STORAGE_KEYS.receptionQ, [{ id: 'v-1', token: 'A-41', name: 'Meera' }], { storage });
        const backup = exportBackupPayload(storage);

        assert.equal(validateBackupPayload(backup).ok, true);
        assert.equal(validateBackupPayload(null).ok, false);
        assert.equal(validateBackupPayload({ app: 'OtherApp', data: {} }).ok, false);
        assert.equal(validateBackupPayload({ app: 'MediFlow', data: { receptionQ: 'bad' } }).ok, false);
        assert.equal(validateBackupPayload({ app: 'MediFlow', data: { tokenCounter: -1 } }).ok, false);

        const target = makeMemoryStorage();
        assert.equal(importBackupPayload(backup, target).ok, true);
        assert.equal(getDB(STORAGE_KEYS.receptionQ, [], target)[0].name, 'Meera');
    });
});
