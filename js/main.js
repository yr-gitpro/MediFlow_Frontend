import { APP_VERSION, MEDIFLOW_KEY_SET, STORAGE_KEYS } from './constants.js';
import { clearSession, initDatabase, setSession } from './store.js';
import { getLiveClient, isCloudSessionActive, syncFromSupabase } from './supabase-sync.js';
import {
    createDirtyTracker,
    el,
    getInitials,
    initDemoRoleSwitcher,
    initSearchShortcut,
    initThemeToggle,
    showToast,
} from './ui.js';
import { initAuthPage } from './pages/auth.js';
import { initReceptionPage } from './pages/reception.js';
import { initDoctorPage } from './pages/doctor.js';
import { initPharmacyPage } from './pages/pharmacy.js';
import { initBillingPage } from './pages/billing.js';
import { initPatientPage } from './pages/patient.js';

export function bootstrapApp() {
    initDatabase();
    initThemeToggle(STORAGE_KEYS.theme, APP_VERSION);
    const cloudActive = isCloudSessionActive();
    if (!cloudActive) {
        initDemoRoleSwitcher();
    }
    initSearchShortcut();

    // Clear demo or Supabase session when signing out
    document.querySelectorAll?.('.sidebar-nav a[href="index.html"]').forEach((link) => {
        link.addEventListener('click', (e) => {
            if (isCloudSessionActive()) {
                e.preventDefault();
                Promise.resolve(getLiveClient()?.signOut())
                    .catch(() => {})
                    .finally(() => {
                        clearSession();
                        window.location.href = 'index.html';
                    });
                return;
            }
            clearSession();
        });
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

    const currentPage = (window.location?.pathname || '').split('/').pop() || 'index.html';
    if (cloudActive && currentPage !== 'index.html') {
        const headerActions = document.querySelector?.('.header-actions');
        if (headerActions && !document.getElementById('cloud-status-pill')) {
            headerActions.insertBefore(
                el(
                    'span',
                    { id: 'cloud-status-pill', className: 'cloud-status-pill', attrs: { title: 'Connected to Supabase Auth & PostgreSQL' } },
                    el('span', { className: 'led-dot', attrs: { 'aria-hidden': 'true' } }),
                    'Live Cloud'
                ),
                headerActions.firstChild
            );
        }
        const footer = document.getElementById('app-footer');
        if (footer) footer.textContent = `MediFlow v${APP_VERSION} · Live Cloud mode (Supabase Auth & PostgreSQL RLS).`;

        syncFromSupabase()
            .then((profile) => {
                if (!profile) return;
                const expectedPage = `${profile.role}.html`;
                if (currentPage !== expectedPage) {
                    window.location.href = expectedPage;
                    return;
                }
                setSession({
                    role: profile.role,
                    email: profile.email,
                    name: profile.name,
                    phone: profile.phone || '',
                    userId: profile.id,
                    mode: 'cloud',
                });
                const nameEl = document.querySelector('.user-profile span');
                const avatarEl = document.querySelector('.user-profile .avatar');
                if (nameEl && profile.name) nameEl.textContent = profile.name;
                if (avatarEl && profile.name) avatarEl.textContent = getInitials(profile.name);
                storageRefreshers.forEach((fn) => fn());
            })
            .catch((err) => {
                if (err?.status === 401) {
                    Promise.resolve(getLiveClient()?.signOut()).catch(() => {});
                    clearSession();
                    showToast('Your cloud session expired. Please sign in again.', 'warning');
                    window.location.href = 'index.html';
                    return;
                }
                showToast(err?.message || 'Unable to sync with Supabase.', 'error');
            });
    }
}

if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', bootstrapApp);
}
