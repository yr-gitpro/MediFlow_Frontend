import { ALLOWED_ROLES, STORAGE_KEYS } from '../constants.js';
import { createUniqueId, getDB, seedSampleClinicDay, setDB, setSession } from '../store.js';
import { getAuthMode, isSupabaseEnabled, setAuthMode } from '../supabase-client.js';
import { getLiveClient } from '../supabase-sync.js';
import { showConfirm, showToast } from '../ui.js';

export function initAuthPage() {
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const loginView = document.getElementById('login-view');
    const registerView = document.getElementById('register-view');

    if (!loginForm && !registerForm) return;

    const demoBtn = document.getElementById('mode-demo-btn');
    const cloudBtn = document.getElementById('mode-cloud-btn');
    const modeToggleWrap = document.getElementById('auth-mode-toggle');
    const roleGroup = document.getElementById('role-field-group');
    const roleSelect = document.getElementById('role');
    const loadSampleBtn = document.getElementById('load-sample-btn');
    const bannerEl = document.getElementById('prototype-banner');
    const modeNoteEl = document.getElementById('auth-mode-note');

    const supabaseReady = isSupabaseEnabled();
    if (!supabaseReady && modeToggleWrap) {
        modeToggleWrap.style.display = 'none';
    }

    let currentMode = supabaseReady ? getAuthMode() : 'demo';

    const applyModeUI = (mode) => {
        currentMode = mode === 'cloud' && supabaseReady ? 'cloud' : 'demo';
        setAuthMode(currentMode);
        const isCloud = currentMode === 'cloud';

        demoBtn?.classList.toggle('active', !isCloud);
        demoBtn?.setAttribute('aria-pressed', String(!isCloud));
        cloudBtn?.classList.toggle('active', isCloud);
        cloudBtn?.setAttribute('aria-pressed', String(isCloud));

        if (roleGroup) roleGroup.style.display = isCloud ? 'none' : '';
        if (roleSelect) roleSelect.required = !isCloud;
        if (loadSampleBtn) loadSampleBtn.style.display = isCloud ? 'none' : '';

        if (bannerEl) {
            bannerEl.textContent = isCloud
                ? 'Live Cloud mode: authenticated via Supabase Auth with PostgreSQL Row-Level Security.'
                : 'Demo mode uses browser local storage. Switch to Live Cloud for Supabase Auth & PostgreSQL.';
        }
        if (modeNoteEl) {
            modeNoteEl.textContent = isCloud
                ? 'Your assigned portal is enforced by the Supabase database role — patients self-register below.'
                : 'Staff accounts (Doctor, Reception, Pharmacy, Billing) are confidential and issued via internal email.';
        }
    };

    applyModeUI(currentMode);
    demoBtn?.addEventListener('click', () => applyModeUI('demo'));
    cloudBtn?.addEventListener('click', () => applyModeUI('cloud'));

    loadSampleBtn?.addEventListener('click', async () => {
        const existing = getDB(STORAGE_KEYS.receptionQ, []).length;
        if (existing > 0) {
            const ok = await showConfirm({
                title: 'Load Sample Clinic Day?',
                message: 'Replace current demo queues with 6 sample visits, 2 appointments, symptom reports, and billing records?',
                confirmLabel: 'Load Sample Data',
                cancelLabel: 'Cancel',
            });
            if (!ok) return;
        }
        seedSampleClinicDay();
        showToast('Sample clinic day loaded! Pick any portal to explore.', 'success');
    });

    document.getElementById('show-register')?.addEventListener('click', (e) => {
        e.preventDefault();
        loginView.style.display = 'none';
        registerView.style.display = 'block';
    });

    document.getElementById('show-login')?.addEventListener('click', (e) => {
        e.preventDefault();
        registerView.style.display = 'none';
        loginView.style.display = 'block';
    });

    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('email').value.trim().toLowerCase();
            const password = document.getElementById('password').value;

            if (currentMode === 'cloud') {
                const submitBtn = loginForm.querySelector('button[type="submit"]');
                if (submitBtn) submitBtn.disabled = true;
                try {
                    const sb = getLiveClient();
                    const data = await sb.signInWithPassword({ email, password });
                    const profile = await sb.getProfile(data.user.id);
                    const role = ALLOWED_ROLES.has(profile?.role) ? profile.role : 'patient';
                    setSession({
                        role,
                        email: profile?.email || email,
                        name: profile?.name || '',
                        phone: profile?.phone || '',
                        userId: data.user.id,
                        mode: 'cloud',
                        signedInAt: new Date().toISOString(),
                    });
                    window.location.href = `${role}.html`;
                } catch (err) {
                    showToast(err?.message || 'Sign-in failed. Check your email and password.', 'error');
                } finally {
                    if (submitBtn) submitBtn.disabled = false;
                }
                return;
            }

            const role = roleSelect.value;
            if (!ALLOWED_ROLES.has(role)) {
                showToast('Please select a valid dashboard portal.', 'error');
                return;
            }
            const patients = getDB(STORAGE_KEYS.registeredPatients, []);
            const matched = patients.find((p) => p.email === email);
            setSession({
                role,
                email,
                name: matched?.name || '',
                phone: matched?.phone || '',
                mode: 'demo',
                signedInAt: new Date().toISOString(),
            });
            window.location.href = `${role}.html`;
        });
    }

    if (registerForm) {
        registerForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = document.getElementById('reg-name').value.trim();
            const email = document.getElementById('reg-email').value.trim().toLowerCase();
            const phone = document.getElementById('reg-phone').value.trim();
            const password = document.getElementById('reg-password').value;

            if (name.length < 2) {
                showToast('Please enter your full name (at least 2 characters).', 'error');
                return;
            }
            if (!/^\d{10}$/.test(phone)) {
                showToast('Please enter a valid 10-digit mobile number.', 'error');
                return;
            }
            if (password.length < 8) {
                showToast('Password must be at least 8 characters long.', 'error');
                return;
            }

            if (currentMode === 'cloud') {
                const submitBtn = registerForm.querySelector('button[type="submit"]');
                if (submitBtn) submitBtn.disabled = true;
                try {
                    const sb = getLiveClient();
                    const data = await sb.signUp({ email, password, name, phone });
                    if (data?.access_token && data?.user?.id) {
                        setSession({
                            role: 'patient',
                            email,
                            name,
                            phone,
                            userId: data.user.id,
                            mode: 'cloud',
                            signedInAt: new Date().toISOString(),
                        });
                        window.location.href = 'patient.html';
                        return;
                    }
                    registerForm.reset();
                    registerView.style.display = 'none';
                    loginView.style.display = 'block';
                    const loginEmail = document.getElementById('email');
                    if (loginEmail) loginEmail.value = email;
                    showToast('Account created! Check your email to confirm before signing in.', 'success');
                } catch (err) {
                    showToast(err?.message || 'Registration failed. Please try again.', 'error');
                } finally {
                    if (submitBtn) submitBtn.disabled = false;
                }
                return;
            }

            const patients = getDB(STORAGE_KEYS.registeredPatients, []);
            if (patients.some((p) => p.email === email)) {
                showToast('An account with this email already exists in this demo browser.', 'warning');
                return;
            }

            // Intentionally do NOT store plaintext passwords in localStorage.
            patients.push({
                id: createUniqueId('pat'),
                name,
                email,
                phone,
                createdAt: new Date().toISOString(),
            });
            if (!setDB(STORAGE_KEYS.registeredPatients, patients, { onError: (m) => showToast(m, 'error') })) return;

            registerForm.reset();
            registerView.style.display = 'none';
            loginView.style.display = 'block';
            if (roleSelect) roleSelect.value = 'patient';
            const loginEmail = document.getElementById('email');
            if (loginEmail) loginEmail.value = email;
            showToast('Patient profile created (demo mode — password not stored). You can sign in now.', 'success');
        });
    }
}
