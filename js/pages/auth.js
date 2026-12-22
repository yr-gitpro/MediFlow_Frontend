import { ALLOWED_ROLES, STORAGE_KEYS } from '../constants.js';
import { createUniqueId, getDB, setDB } from '../store.js';
import { showToast } from '../ui.js';

export function initAuthPage() {
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const loginView = document.getElementById('login-view');
    const registerView = document.getElementById('register-view');

    if (!loginForm && !registerForm) return;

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
        loginForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const role = document.getElementById('role').value;
            if (!ALLOWED_ROLES.has(role)) {
                showToast('Please select a valid dashboard portal.', 'error');
                return;
            }
            // Prototype navigation only: real authentication requires a backend service.
            window.location.href = `${role}.html`;
        });
    }

    if (registerForm) {
        registerForm.addEventListener('submit', (e) => {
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
            document.getElementById('role').value = 'patient';
            const loginEmail = document.getElementById('email');
            if (loginEmail) loginEmail.value = email;
            showToast('Patient profile created (demo mode — password not stored). You can sign in now.', 'success');
        });
    }
}
