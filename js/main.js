import { APP_VERSION, MEDIFLOW_KEY_SET, STORAGE_KEYS } from './constants.js';
import { clearSession, initDatabase } from './store.js';
import { createDirtyTracker, initDemoRoleSwitcher, initSearchShortcut, initThemeToggle } from './ui.js';
import { initAuthPage } from './pages/auth.js';
import { initReceptionPage } from './pages/reception.js';
import { initDoctorPage } from './pages/doctor.js';
import { initPharmacyPage } from './pages/pharmacy.js';
import { initBillingPage } from './pages/billing.js';
import { initPatientPage } from './pages/patient.js';

export function bootstrapApp() {
    initDatabase();
    initThemeToggle(STORAGE_KEYS.theme, APP_VERSION);
    initDemoRoleSwitcher();
    initSearchShortcut();

    // Clear demo session when signing out
    document.querySelectorAll?.('.sidebar-nav a[href="index.html"]').forEach((link) => {
        link.addEventListener('click', () => clearSession());
    });

    // Global sidebar collapse toggle
    const sidebarToggle = document.getElementById('toggle-sidebar');
    const sidebar = document.getElementById('sidebar');
    if (sidebarToggle && sidebar) {
        sidebarToggle.addEventListener('click', () => {
            const isCollapsed = sidebar.classList.toggle('collapsed');
            sidebarToggle.setAttribute('aria-expanded', String(!isCollapsed));
        });
    }

    const dirtyTracker = createDirtyTracker();
    const storageRefreshers = [];
    const registerRefresher = (fn) => {
        if (typeof fn === 'function') storageRefreshers.push(fn);
    };

    window.addEventListener('storage', (e) => {
        if (e.key === null || MEDIFLOW_KEY_SET.has(e.key)) {
            storageRefreshers.forEach((fn) => fn());
        }
    });

    const ctx = { registerDirty: dirtyTracker.register, registerRefresher };

    initAuthPage(ctx);
    initReceptionPage(ctx);
    initDoctorPage(ctx);
    initPharmacyPage(ctx);
    initBillingPage(ctx);
    initPatientPage(ctx);
}

if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', bootstrapApp);
}
