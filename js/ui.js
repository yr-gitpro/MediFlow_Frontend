export const roundMoney = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const formatMoney = (n) => `$${roundMoney(n).toFixed(2)}`;

export function formatTime(isoOrDate = new Date()) {
    const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(isoOrDate) {
    const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export function statusBadgeClass(status) {
    switch (status) {
        case 'Waiting': return 'waiting';
        case 'Consulted': return 'consulting';
        case 'Dispensed': return 'dispensed';
        case 'Completed':
        case 'Paid':
            return 'paid';
        case 'Cancelled':
            return 'severe';
        default:
            return 'waiting';
    }
}

export function formatMedSchedule(m) {
    if (!m) return 'As directed';
    const parts = [];
    if (m.dose) parts.push(m.dose);
    if (m.frequency) parts.push(m.frequency);
    if (m.days) parts.push(`${m.days} day${Number(m.days) === 1 ? '' : 's'}`);
    if (m.qty) parts.push(`Qty: ${m.qty}`);
    return parts.length > 0 ? parts.join(' · ') : 'As directed';
}

export function isPricedMed(m) {
    return Boolean(m && m.unitPrice !== undefined && m.unitPrice !== null && Number.isFinite(Number(m.unitPrice)));
}

export function el(tag, options = {}, ...children) {
    const node = document.createElement(tag);
    if (options.className) node.className = options.className;
    if (options.text !== undefined) node.textContent = String(options.text);
    if (options.type) node.type = options.type;
    if (options.id) node.id = options.id;
    if (options.value !== undefined) node.value = String(options.value);
    if (options.checked !== undefined) node.checked = Boolean(options.checked);
    if (options.disabled !== undefined) node.disabled = Boolean(options.disabled);
    if (options.dataset) {
        Object.entries(options.dataset).forEach(([k, v]) => {
            if (v !== undefined && v !== null && node.dataset) node.dataset[k] = String(v);
        });
    }
    if (options.attrs) {
        Object.entries(options.attrs).forEach(([k, v]) => {
            if (v !== undefined && v !== null) node.setAttribute(k, String(v));
        });
    }
    if (options.on) {
        Object.entries(options.on).forEach(([evt, handler]) => {
            node.addEventListener(evt, handler);
        });
    }
    children.flat().forEach((child) => {
        if (child === null || child === undefined || child === false) return;
        node.appendChild(
            typeof child === 'string' || typeof child === 'number'
                ? document.createTextNode(String(child))
                : child
        );
    });
    return node;
}

function getToastContainer() {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = el('div', {
            id: 'toast-container',
            className: 'toast-container',
            attrs: { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'false' },
        });
        document.body.appendChild(container);
    }
    return container;
}

export function showToast(message, type = 'info') {
    const container = getToastContainer();
    const closeBtn = el('button', {
        type: 'button',
        className: 'toast-close',
        text: '×',
        attrs: { 'aria-label': 'Dismiss notification' },
    });
    const toast = el('div', { className: `toast toast-${type}` }, el('span', { text: message }), closeBtn);

    let removed = false;
    const remove = () => {
        if (removed) return;
        removed = true;
        toast.remove();
    };

    closeBtn.addEventListener('click', remove);
    container.appendChild(toast);
    window.setTimeout(remove, 4000);
}

export function showConfirm({
    title = 'Confirm Action',
    message = 'Are you sure you want to continue?',
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    danger = false,
} = {}) {
    return new Promise((resolve) => {
        const prevFocus = document.activeElement;
        const titleId = `modal-title-${Date.now()}`;
        const descId = `modal-desc-${Date.now()}`;

        const cancelBtn = el('button', {
            type: 'button',
            className: 'btn-small btn-secondary',
            text: cancelLabel,
        });
        const confirmBtn = el('button', {
            type: 'button',
            className: `btn-small${danger ? ' btn-danger' : ''}`,
            text: confirmLabel,
        });

        const backdrop = el(
            'div',
            { className: 'modal-backdrop', attrs: { role: 'presentation' } },
            el(
                'div',
                {
                    className: 'modal-card',
                    attrs: {
                        role: 'alertdialog',
                        'aria-modal': 'true',
                        'aria-labelledby': titleId,
                        'aria-describedby': descId,
                    },
                },
                el('h2', { id: titleId, text: title }),
                el('p', { id: descId, text: message }),
                el('div', { className: 'modal-actions' }, cancelBtn, confirmBtn)
            )
        );

        let settled = false;
        const cleanup = (result) => {
            if (settled) return;
            settled = true;
            document.removeEventListener('keydown', onKeyDown);
            backdrop.remove();
            if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
            resolve(result);
        };

        const onKeyDown = (e) => {
            if (e.key === 'Escape') cleanup(false);
        };

        cancelBtn.addEventListener('click', () => cleanup(false));
        confirmBtn.addEventListener('click', () => cleanup(true));
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) cleanup(false);
        });
        document.addEventListener('keydown', onKeyDown);

        document.body.appendChild(backdrop);
        (danger ? cancelBtn : confirmBtn).focus();
    });
}

export function formatAllergyBanner(bannerEl, allergies, hasPatient) {
    if (!bannerEl) return;
    const clean = typeof allergies === 'string' ? allergies.trim() : '';
    if (!hasPatient) {
        bannerEl.className = 'allergy-banner';
        bannerEl.textContent = 'Allergies: None selected';
        return;
    }
    if (clean) {
        bannerEl.className = 'allergy-banner has-allergy';
        bannerEl.textContent = `⚠ Allergy Alert: ${clean}`;
    } else {
        bannerEl.className = 'allergy-banner';
        bannerEl.textContent = 'Allergies: None reported';
    }
}

export function printDocument({
    docType = 'Document',
    statusText = '',
    metaRows = [],
    allergies = '',
    notes = '',
    columns = [],
    rows = [],
    totalLabel = '',
    totalAmount = null,
    footerNote = 'MediFlow Healthcare Management — Prototype Demo Printout',
} = {}) {
    document.getElementById('print-sheet')?.remove();

    const headerRight = el(
        'div',
        { className: 'print-doc-meta' },
        el('div', { className: 'print-doc-type', text: docType }),
        statusText ? el('span', { className: 'print-stamp', text: statusText }) : null
    );

    const metaGrid = el(
        'div',
        { className: 'print-meta-grid' },
        metaRows.map(([label, val]) => el('div', {}, el('strong', { text: `${label}: ` }), String(val ?? '—')))
    );

    const tableHead = el('thead', {}, el('tr', {}, columns.map((col) => el('th', { text: col }))));
    const tableBody = el(
        'tbody',
        {},
        rows.map((cells) => el('tr', {}, cells.map((cell) => el('td', { text: String(cell ?? '—') }))))
    );

    const sheet = el(
        'section',
        { id: 'print-sheet', className: 'print-sheet', attrs: { 'aria-hidden': 'true' } },
        el(
            'div',
            { className: 'print-header' },
            el(
                'div',
                {},
                el('div', { className: 'print-brand', text: 'MediFlow Clinic' }),
                el('div', { className: 'print-brand-sub', text: `Printed: ${formatDateTime(new Date())}` })
            ),
            headerRight
        ),
        metaGrid,
        allergies && allergies.trim()
            ? el('div', { className: 'print-allergy', text: `Allergy Alert: ${allergies.trim()}` })
            : null,
        notes && notes.trim()
            ? el('div', { className: 'print-notes' }, el('strong', { text: 'Clinical Notes: ' }), notes.trim())
            : null,
        el('table', { className: 'print-table' }, tableHead, tableBody),
        totalAmount !== null
            ? el(
                'div',
                { className: 'print-total-row' },
                el('span', { text: totalLabel || 'Total' }),
                el('span', { text: formatMoney(totalAmount) })
            )
            : null,
        el('div', { className: 'print-footer', text: footerNote })
    );

    document.body.appendChild(sheet);

    const cleanup = () => {
        sheet.remove();
        window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    if (typeof window.print === 'function') {
        window.print();
    }
}

export function triggerFileDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = el('a', { attrs: { href: url, download: filename } });
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createDirtyTracker() {
    const dirtyForms = new Set();

    const register = (form) => {
        if (!form) return () => {};
        const markDirty = () => dirtyForms.add(form.id || form);
        const clearDirty = () => dirtyForms.delete(form.id || form);
        form.addEventListener('input', markDirty);
        form.addEventListener('change', markDirty);
        form.addEventListener('reset', clearDirty);
        return clearDirty;
    };

    window.addEventListener('beforeunload', (e) => {
        if (dirtyForms.size > 0) {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    return { register, hasDirty: () => dirtyForms.size > 0 };
}

export function initThemeToggle(themeKey, appVersion) {
    const applyTheme = (theme) => {
        const isDark = theme === 'dark';
        if (document.documentElement) {
            document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        }
        const btn = document.getElementById('theme-toggle');
        if (btn) {
            btn.setAttribute('aria-pressed', String(isDark));
            btn.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
            btn.textContent = isDark ? 'Light' : 'Dark';
        }
    };

    const getPreferredTheme = () => {
        try {
            const saved = localStorage.getItem(themeKey);
            if (saved === 'dark' || saved === 'light') return saved;
        } catch {
            // ignore storage access errors
        }
        if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
            return 'dark';
        }
        return 'light';
    };

    let current = getPreferredTheme();
    applyTheme(current);

    let toggleBtn = document.getElementById('theme-toggle');
    if (!toggleBtn) {
        toggleBtn = el('button', {
            type: 'button',
            id: 'theme-toggle',
            className: 'btn-small btn-secondary compact-btn theme-toggle-btn',
            text: current === 'dark' ? 'Light' : 'Dark',
            attrs: {
                'aria-pressed': String(current === 'dark'),
                'aria-label': current === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
            },
        });
        const topHeader = document.querySelector?.('.top-header .user-profile');
        if (topHeader && topHeader.parentNode) {
            const wrap = el('div', { className: 'header-actions' });
            topHeader.parentNode.insertBefore(wrap, topHeader);
            wrap.appendChild(toggleBtn);
            wrap.appendChild(topHeader);
        } else {
            const loginSlot = document.getElementById('login-controls-slot');
            if (loginSlot) {
                loginSlot.appendChild(toggleBtn);
            } else {
                const loginContainer = document.querySelector?.('.login-container');
                if (loginContainer) {
                    loginContainer.insertBefore(el('div', { className: 'login-theme-row' }, toggleBtn), loginContainer.firstChild);
                }
            }
        }
    }

    toggleBtn.addEventListener('click', () => {
        current = current === 'dark' ? 'light' : 'dark';
        try {
            localStorage.setItem(themeKey, current);
        } catch {
            // ignore storage errors
        }
        applyTheme(current);
    });

    const mainContent = document.querySelector?.('.main-content');
    if (mainContent && !document.getElementById('app-footer')) {
        mainContent.appendChild(
            el('footer', {
                id: 'app-footer',
                className: 'app-footer',
                text: `MediFlow v${appVersion} · Browser-local demo prototype — do not enter real patient information.`,
            })
        );
    }
}

export function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'MF';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function showEditVitalsModal(patient) {
    return new Promise((resolve) => {
        const prevFocus = document.activeElement;
        const parseAgeSex = (val) => {
            const s = String(val || '').trim();
            if (!s || s === 'Not recorded') return { age: '', sex: '' };
            const [a, sx] = s.split('/').map((x) => x.trim());
            if (/^\d+$/.test(a)) return { age: a, sex: sx || '' };
            return { age: '', sex: ['F', 'M', 'O'].includes(a) ? a : '' };
        };
        const stripUnit = (val, regex) => {
            const s = String(val || '').trim();
            if (!s || s === 'Pending triage') return '';
            const m = regex.exec(s);
            return m ? m[1] : '';
        };

        const parsedAS = parseAgeSex(patient.age);
        const ageInput = el('input', { type: 'number', value: parsedAS.age, attrs: { min: '0', max: '120', step: '1', placeholder: 'e.g. 34' } });
        const sexSelect = el('select', {}, [
            el('option', { value: '', text: 'Not specified' }),
            el('option', { value: 'F', text: 'Female' }),
            el('option', { value: 'M', text: 'Male' }),
            el('option', { value: 'O', text: 'Other' }),
        ]);
        sexSelect.value = parsedAS.sex;
        const tempInput = el('input', { type: 'number', value: stripUnit(patient.temp, /([\d.]+)/), attrs: { min: '90', max: '110', step: '0.1', placeholder: '98.6' } });
        const bpInput = el('input', { type: 'text', value: stripUnit(patient.bp, /(\d{2,3}\/\d{2,3})/), attrs: { pattern: '\\d{2,3}/\\d{2,3}', placeholder: '120/80' } });
        const spo2Input = el('input', { type: 'number', value: stripUnit(patient.spo2, /(\d+)/), attrs: { min: '50', max: '100', step: '1', placeholder: '98' } });
        const allergiesInput = el('input', { type: 'text', value: patient.allergies || '', attrs: { placeholder: 'e.g. Penicillin (blank if none)' } });
        const complaintInput = el('input', { type: 'text', value: (patient.complaint && patient.complaint !== 'Not recorded') ? patient.complaint : '', attrs: { placeholder: 'Chief complaint' } });

        const uid = `vitals-${Date.now()}`;
        const f = (lbl, input, key) => {
            const id = `${uid}-${key}`;
            input.id = id;
            return el('div', { className: 'form-group' }, el('label', { text: lbl, attrs: { for: id } }), input);
        };

        const cancelBtn = el('button', { type: 'button', className: 'btn-small btn-secondary', text: 'Cancel' });
        const saveBtn = el('button', { type: 'submit', className: 'btn-small', text: 'Save Vitals' });
        const form = el(
            'form',
            {},
            el('div', { className: 'form-row' }, f('Age', ageInput, 'age'), f('Sex', sexSelect, 'sex')),
            el('div', { className: 'form-row form-row-3' }, f('Temp (°F)', tempInput, 'temp'), f('BP (mmHg)', bpInput, 'bp'), f('SpO₂ (%)', spo2Input, 'spo2')),
            f('Known Allergies', allergiesInput, 'allergies'),
            f('Chief Complaint', complaintInput, 'complaint'),
            el('div', { className: 'modal-actions' }, cancelBtn, saveBtn)
        );

        const backdrop = el(
            'div',
            { className: 'modal-backdrop', attrs: { role: 'presentation' } },
            el(
                'div',
                {
                    className: 'modal-card modal-card-wide',
                    attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': `${uid}-title` },
                },
                el('h2', { id: `${uid}-title`, text: `Triage Vitals — ${patient.token}` }),
                el('p', { text: `Update demographics, allergies, or vitals for ${patient.name}.` }),
                form
            )
        );

        let done = false;
        const close = (result) => {
            if (done) return;
            done = true;
            document.removeEventListener('keydown', onEsc);
            backdrop.remove();
            if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
            resolve(result);
        };
        const onEsc = (e) => { if (e.key === 'Escape') close(null); };

        cancelBtn.addEventListener('click', () => close(null));
        backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(null); });
        document.addEventListener('keydown', onEsc);

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const ageRaw = ageInput.value.trim();
            const tempRaw = tempInput.value.trim();
            const bpRaw = bpInput.value.trim();
            const spo2Raw = spo2Input.value.trim();

            if (ageRaw !== '' && (!Number.isInteger(Number(ageRaw)) || Number(ageRaw) < 0 || Number(ageRaw) > 120)) {
                showToast('Age must be a whole number between 0 and 120.', 'error');
                return;
            }
            if (tempRaw !== '' && (!Number.isFinite(Number(tempRaw)) || Number(tempRaw) < 90 || Number(tempRaw) > 110)) {
                showToast('Temperature must be between 90°F and 110°F.', 'error');
                return;
            }
            if (bpRaw !== '' && !/^\d{2,3}\/\d{2,3}$/.test(bpRaw)) {
                showToast('Blood pressure must look like 120/80.', 'error');
                return;
            }
            if (spo2Raw !== '' && (!Number.isFinite(Number(spo2Raw)) || Number(spo2Raw) < 50 || Number(spo2Raw) > 100)) {
                showToast('SpO₂ must be between 50% and 100%.', 'error');
                return;
            }

            const ageSexParts = [];
            if (ageRaw !== '') ageSexParts.push(ageRaw);
            if (sexSelect.value) ageSexParts.push(sexSelect.value);

            close({
                age: ageSexParts.length > 0 ? ageSexParts.join(' / ') : 'Not recorded',
                temp: tempRaw !== '' ? `${Number(tempRaw).toFixed(1)}°F` : 'Pending triage',
                bp: bpRaw !== '' ? `${bpRaw} mmHg` : 'Pending triage',
                spo2: spo2Raw !== '' ? `${Math.round(Number(spo2Raw))}%` : 'Pending triage',
                allergies: allergiesInput.value.trim(),
                complaint: complaintInput.value.trim(),
            });
        });

        document.body.appendChild(backdrop);
        tempInput.focus();
    });
}

export function initDemoRoleSwitcher() {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar || document.getElementById('demo-switcher')) return;

    const currentPage = (window.location?.pathname || '').split('/').pop() || '';
    const portals = [
        ['reception.html', 'Reception'],
        ['doctor.html', 'Doctor'],
        ['pharmacy.html', 'Pharmacy'],
        ['billing.html', 'Billing'],
        ['patient.html', 'Patient'],
    ];

    const links = portals
        .filter(([href]) => href !== currentPage)
        .map(([href, label]) => el('a', { className: 'demo-switch-link', text: label, attrs: { href } }));

    sidebar.appendChild(
        el(
            'div',
            { id: 'demo-switcher', className: 'demo-switcher', attrs: { 'aria-label': 'Demo portal quick switcher' } },
            el('span', { className: 'demo-switcher-label', text: 'Demo Switch' }),
            el('div', { className: 'demo-switcher-links' }, links)
        )
    );
}

export function initSearchShortcut() {
    document.addEventListener('keydown', (e) => {
        if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
        const tag = (e.target?.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
        const searchEl = document.querySelector?.('.toolbar-input[type="search"]');
        if (searchEl) {
            e.preventDefault();
            searchEl.focus();
        }
    });
}
