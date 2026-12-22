import { test, expect } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:4173';

test.describe('MediFlow end-to-end clinic workflow', () => {
    test('landscape login, sample seeding, cross-role allergy flow, analytics, patient scoping & mobile checks', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        // 1. Login page — landscape desktop fits cleanly without vertical scroll
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'domcontentloaded' });
        const loginOverflow = await page.evaluate(() => ({
            scrollH: document.documentElement.scrollHeight,
            innerH: window.innerHeight,
            scrollW: document.documentElement.scrollWidth,
            innerW: window.innerWidth,
        }));
        expect(loginOverflow.scrollH).toBeLessThanOrEqual(loginOverflow.innerH + 4);
        expect(loginOverflow.scrollW).toBeLessThanOrEqual(loginOverflow.innerW);

        // Load one-click Sample Clinic Day
        await page.locator('#load-sample-btn').click();
        await expect(page.locator('.toast-success')).toContainText('Sample clinic day loaded');

        // Sign in as Reception
        await page.locator('#email').fill('reception@mediflow.local');
        await page.locator('#password').fill('demo1234');
        await page.locator('#role').selectOption('reception');
        await page.locator('#login-form button[type="submit"]').click();
        await page.waitForURL('**/reception.html');

        // 2. Reception — verify active visits KPI (5 active + 1 cancelled A-46), '/' search shortcut, triage vitals modal & new patient registration
        await expect(page.locator('#stat-registered')).toHaveText('5');
        await page.keyboard.press('/');
        await expect(page.locator('#rec-search')).toBeFocused();

        // Edit triage vitals for A-45 (Kavya Iyer)
        const a45Row = page.locator('#queue-body tr', { hasText: 'A-45' });
        await a45Row.getByRole('button', { name: 'Vitals' }).click();
        const vitalsDialog = page.locator('[role="dialog"]');
        await expect(vitalsDialog).toContainText('Triage Vitals — A-45');
        await vitalsDialog.locator('input[id$="-temp"]').fill('99.4');
        await vitalsDialog.locator('input[id$="-bp"]').fill('118/76');
        await vitalsDialog.locator('input[id$="-spo2"]').fill('98');
        await vitalsDialog.getByRole('button', { name: 'Save Vitals' }).click();
        await expect(vitalsDialog).toHaveCount(0);

        // Register a new walk-in patient
        await page.locator('#patient-name').fill('Meera Nair');
        await page.locator('#patient-phone').fill('9112233445');
        await page.locator('#consultation-type').selectOption('general');
        await page.locator('#patient-allergies').fill('Sulfa');
        await page.locator('#patient-complaint').fill('Persistent cough');
        await page.locator('#reg-form button[type="submit"]').click();
        await expect(page.locator('#queue-body')).toContainText('A-47');
        await expect(page.locator('#stat-registered')).toHaveText('6');

        // 3. Doctor — trigger Penicillin <-> Amoxicillin cross-check modal on A-44
        await page.locator('#demo-switcher a[href="doctor.html"]').click();
        await page.waitForURL('**/doctor.html');
        await page.locator('#doctor-queue button', { hasText: 'A-44' }).click();
        await expect(page.locator('#p-allergies')).toHaveClass(/has-allergy/);
        await expect(page.locator('#p-allergies')).toContainText('Penicillin');

        await page.locator('#clinical-notes').fill('Acute bacterial pharyngitis');
        await page.locator('#med-items-container input[list="med-catalog"]').first().fill('Amoxicillin 500mg');
        await page.locator('#btn-prescribe').click();

        const docAllergyModal = page.locator('[role="alertdialog"]');
        await expect(docAllergyModal).toContainText('Potential Allergy Conflict!');
        await docAllergyModal.getByRole('button', { name: 'Prescribe Anyway' }).click();
        await expect(docAllergyModal).toHaveCount(0);
        await expect(page.locator('#doctor-queue')).not.toContainText('A-44');

        // 4. Pharmacy — trigger allergy confirmation modal before dispensing & confirm stock decrement
        await page.locator('#demo-switcher a[href="pharmacy.html"]').click();
        await page.waitForURL('**/pharmacy.html');
        await page.locator('#pharmacy-queue button', { hasText: 'A-44' }).click();
        await expect(page.locator('#ph-allergies')).toHaveClass(/has-allergy/);
        await page.locator('#btn-dispense').click();

        const phAllergyModal = page.locator('[role="alertdialog"]');
        await expect(phAllergyModal).toContainText('Allergy Warning Before Dispensing');
        await phAllergyModal.getByRole('button', { name: 'Dispense Anyway' }).click();
        await expect(phAllergyModal).toHaveCount(0);
        await expect(page.locator('#inventory-body tr', { hasText: 'Amoxicillin 500mg' })).toContainText('54');

        // 5. Billing — verify Revenue Analytics renders & process a pending invoice
        await page.locator('#demo-switcher a[href="billing.html"]').click();
        await page.waitForURL('**/billing.html');
        await expect(page.locator('#revenue-analytics .bar-fill').first()).toBeVisible();
        const beforeProcessed = Number(await page.locator('#processed-count').textContent());
        await page.locator('#billing-body').getByRole('button', { name: 'Process Payment' }).first().click();
        await expect(page.locator('#processed-count')).toHaveText(String(beforeProcessed + 1));

        // 6. Patient Portal — verify session-scoped display, toggle all records, reminder & report submission
        await page.locator('.sidebar-nav a[href="index.html"]').click();
        await page.waitForURL('**/index.html');
        await page.locator('#email').fill('ananya@example.com');
        await page.locator('#password').fill('demo1234');
        await page.locator('#role').selectOption('patient');
        await page.locator('#login-form button[type="submit"]').click();
        await page.waitForURL('**/patient.html');

        await expect(page.locator('#patient-profile-name')).toHaveText('Ananya Rao');
        await expect(page.locator('#patient-scope-toggle')).toBeVisible();
        await expect(page.locator('#patient-visits')).toContainText('A-41');
        await expect(page.locator('#patient-visits')).not.toContainText('A-42');

        await page.locator('#patient-scope-toggle').click();
        await expect(page.locator('#patient-scope-toggle')).toHaveText('My Records Only');
        await expect(page.locator('#patient-visits')).toContainText('A-42');

        await page.locator('#symptom-desc').fill('Feeling much better after rest.');
        await page.locator('#discomfort-form button[type="submit"]').click();
        await expect(page.locator('#patient-report-history')).toContainText('Feeling much better after rest.');

        // Dark theme toggle check
        await page.locator('#theme-toggle').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

        // 7. Mobile viewport (390x844) — no horizontal overflow & login illustration hidden
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(`${BASE_URL}/index.html`, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('.login-illustration-wrap')).toBeHidden();
        const mobileLoginOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
        expect(mobileLoginOverflow).toBe(true);

        await page.goto(`${BASE_URL}/billing.html`, { waitUntil: 'domcontentloaded' });
        const mobileBillingOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
        expect(mobileBillingOverflow).toBe(true);

        expect(pageErrors).toEqual([]);
    });
});
