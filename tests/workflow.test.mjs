import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    formatAllergyBanner,
    formatMedSchedule,
    formatMoney,
    isPricedMed,
    roundMoney,
    statusBadgeClass,
} from '../js/ui.js';
import {
    ALLOWED_ROLES,
    CONSULTATION_FEES,
    MEDICATION_CATALOG,
    PAYMENT_METHODS,
} from '../js/constants.js';
import { initDatabase, getDB, setDB } from '../js/store.js';
import { STORAGE_KEYS } from '../js/constants.js';

function makeMemoryStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v)),
        removeItem: (k) => map.delete(k),
    };
}

describe('ui & domain helpers', () => {
    it('rounds and formats currency without floating-point drift', () => {
        assert.equal(roundMoney(0.1 + 0.2), 0.3);
        assert.equal(formatMoney(0.1 + 0.2), '$0.30');
        assert.equal(formatMoney(125), '$125.00');
        assert.equal(formatMoney(undefined), '$0.00');
    });

    it('maps visit statuses to badge classes consistently', () => {
        assert.equal(statusBadgeClass('Waiting'), 'waiting');
        assert.equal(statusBadgeClass('Consulted'), 'consulting');
        assert.equal(statusBadgeClass('Dispensed'), 'dispensed');
        assert.equal(statusBadgeClass('Completed'), 'paid');
        assert.equal(statusBadgeClass('Paid'), 'paid');
        assert.equal(statusBadgeClass('Cancelled'), 'severe');
        assert.equal(statusBadgeClass('Unknown'), 'waiting');
    });

    it('formats medication schedules and detects priced vs legacy items', () => {
        assert.equal(
            formatMedSchedule({ dose: '500mg', frequency: 'Twice daily', days: 3, qty: 6 }),
            '500mg · Twice daily · 3 days · Qty: 6'
        );
        assert.equal(
            formatMedSchedule({ dose: '1 tablet', frequency: 'Once daily', days: 1 }),
            '1 tablet · Once daily · 1 day'
        );
        assert.equal(formatMedSchedule(null), 'As directed');
        assert.equal(isPricedMed({ name: 'Paracetamol', unitPrice: 0.5 }), true);
        assert.equal(isPricedMed({ name: 'Legacy Regimen', dose: 'Rest' }), false);
    });

    it('updates allergy banners cleanly with safe textContent only', () => {
        const banner = { className: '', textContent: '' };
        formatAllergyBanner(banner, 'Penicillin', false);
        assert.equal(banner.className, 'allergy-banner');
        assert.equal(banner.textContent, 'Allergies: None selected');

        formatAllergyBanner(banner, 'Penicillin <script>x()</script>', true);
        assert.equal(banner.className, 'allergy-banner has-allergy');
        assert(banner.textContent.includes('Penicillin <script>x()</script>'));

        formatAllergyBanner(banner, '   ', true);
        assert.equal(banner.className, 'allergy-banner');
        assert.equal(banner.textContent, 'Allergies: None reported');
    });

    it('exposes complete clinical constants and seeds initial inventory', () => {
        assert.equal(ALLOWED_ROLES.has('billing'), true);
        assert.equal(ALLOWED_ROLES.has('admin'), false);
        assert.equal(CONSULTATION_FEES.general, 125);
        assert.equal(CONSULTATION_FEES.specialist, 200);
        assert(PAYMENT_METHODS.includes('Card'));
        assert(MEDICATION_CATALOG.every((m) => typeof m.stock === 'number' && typeof m.lowStockThreshold === 'number'));

        const storage = makeMemoryStorage();
        initDatabase(storage);
        const inv = getDB(STORAGE_KEYS.inventory, [], storage);
        assert.equal(inv.length, MEDICATION_CATALOG.length);
        // Ensure inventory mutations do not mutate frozen MEDICATION_CATALOG
        inv[0].stock = 0;
        setDB(STORAGE_KEYS.inventory, inv, { storage });
        assert.equal(MEDICATION_CATALOG[0].stock, 120);
    });
});
