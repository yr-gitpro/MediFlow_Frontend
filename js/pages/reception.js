import { STORAGE_KEYS } from '../constants.js';
import { allocateNextToken, createUniqueId, getDB, setDB } from '../store.js';
import { el, formatTime, showToast, statusBadgeClass } from '../ui.js';

export function initReceptionPage({ registerDirty, registerRefresher }) {
    const queueBody = document.getElementById('queue-body');
    if (!queueBody) return;

    const regForm = document.getElementById('reg-form');
    const clearRegDirty = registerDirty(regForm);
    const saveOpts = { onError: (m) => showToast(m, 'error') };

    const renderReception = () => {
        const recQ = getDB(STORAGE_KEYS.receptionQ, []);
        const statRegistered = document.getElementById('stat-registered');
        const statCurrentToken = document.getElementById('stat-current-token');
        const statWaiting = document.getElementById('stat-waiting');

        const waitingCount = recQ.filter((p) => p.status === 'Waiting').length;
        const latestToken = recQ.length > 0 ? recQ[recQ.length - 1].token : '—';

        if (statRegistered) statRegistered.textContent = String(recQ.length);
        if (statCurrentToken) statCurrentToken.textContent = latestToken;
        if (statWaiting) statWaiting.textContent = String(waitingCount);

        const fragment = document.createDocumentFragment();
        if (recQ.length === 0) {
            fragment.appendChild(
                el('tr', {}, el('td', { className: 'empty-state', text: 'No patients registered yet.', attrs: { colspan: '4' } }))
            );
        } else {
            recQ.forEach((p) => {
                const statusText = p.status || 'Waiting';
                const badgeClass = statusBadgeClass(statusText);
                fragment.appendChild(
                    el(
                        'tr',
                        {},
                        el('td', {}, el('strong', { text: p.token || '—' })),
                        el('td', {}, p.name || 'Unnamed', el('span', { className: 'sub-text', text: p.phone || '—' })),
                        el('td', { text: p.time || '—' }),
                        el('td', {}, el('span', { className: `badge ${badgeClass}`, text: statusText }))
                    )
                );
            });
        }
        queueBody.replaceChildren(fragment);
    };

    renderReception();
    registerRefresher(renderReception);

    regForm?.addEventListener('submit', (e) => {
        e.preventDefault();

        const name = document.getElementById('patient-name').value.trim();
        const phone = document.getElementById('patient-phone').value.trim();
        const type = document.getElementById('consultation-type').value;
        const ageRaw = (document.getElementById('patient-age')?.value ?? '').trim();
        const sex = (document.getElementById('patient-sex')?.value ?? '').trim();
        const allergies = (document.getElementById('patient-allergies')?.value ?? '').trim();
        const complaint = (document.getElementById('patient-complaint')?.value ?? '').trim();
        const tempRaw = (document.getElementById('vital-temp')?.value ?? '').trim();
        const bpRaw = (document.getElementById('vital-bp')?.value ?? '').trim();
        const spo2Raw = (document.getElementById('vital-spo2')?.value ?? '').trim();

        if (name.length < 2) {
            showToast('Please enter a valid patient name (at least 2 characters).', 'error');
            return;
        }
        if (!/^\d{10}$/.test(phone)) {
            showToast('Please enter a valid 10-digit mobile number containing only digits.', 'error');
            return;
        }
        if (ageRaw !== '') {
            const ageNum = Number(ageRaw);
            if (!Number.isInteger(ageNum) || ageNum < 0 || ageNum > 120) {
                showToast('Age must be a whole number between 0 and 120.', 'error');
                return;
            }
        }
        if (tempRaw !== '') {
            const tempNum = Number(tempRaw);
            if (!Number.isFinite(tempNum) || tempNum < 90 || tempNum > 110) {
                showToast('Temperature must be between 90°F and 110°F.', 'error');
                return;
            }
        }
        if (bpRaw !== '' && !/^\d{2,3}\/\d{2,3}$/.test(bpRaw)) {
            showToast('Blood pressure must use systolic/diastolic format (e.g. 120/80).', 'error');
            return;
        }
        if (spo2Raw !== '') {
            const spo2Num = Number(spo2Raw);
            if (!Number.isFinite(spo2Num) || spo2Num < 50 || spo2Num > 100) {
                showToast('SpO₂ must be between 50% and 100%.', 'error');
                return;
            }
        }

        const ageSexParts = [];
        if (ageRaw !== '') ageSexParts.push(ageRaw);
        if (sex) ageSexParts.push(sex);
        const ageSexDisplay = ageSexParts.length > 0 ? ageSexParts.join(' / ') : 'Not recorded';
        const tempDisplay = tempRaw !== '' ? `${Number(tempRaw).toFixed(1)}°F` : 'Pending triage';
        const bpDisplay = bpRaw !== '' ? `${bpRaw} mmHg` : 'Pending triage';
        const spo2Display = spo2Raw !== '' ? `${Math.round(Number(spo2Raw))}%` : 'Pending triage';

        const recQ = getDB(STORAGE_KEYS.receptionQ, []);
        const docQ = getDB(STORAGE_KEYS.doctorQ, []);
        const token = allocateNextToken(recQ);
        const visitId = createUniqueId(token);
        const now = new Date();
        const typeLabel = type === 'specialist' ? 'Specialist' : 'General Checkup';

        recQ.push({
            id: visitId,
            token,
            name,
            phone,
            type,
            age: ageSexDisplay,
            allergies,
            complaint,
            temp: tempDisplay,
            bp: bpDisplay,
            spo2: spo2Display,
            time: formatTime(now),
            createdAt: now.toISOString(),
            status: 'Waiting',
        });

        docQ.push({
            id: visitId,
            token,
            name,
            type,
            age: ageSexDisplay,
            allergies,
            complaint: complaint || 'Not recorded',
            history: `Phone: ${phone} | Type: ${typeLabel}`,
            temp: tempDisplay,
            bp: bpDisplay,
            spo2: spo2Display,
        });

        if (!setDB(STORAGE_KEYS.receptionQ, recQ, saveOpts) || !setDB(STORAGE_KEYS.doctorQ, docQ, saveOpts)) return;

        regForm.reset();
        clearRegDirty();
        renderReception();
        showToast(`${name} registered and sent to Doctor queue. Token: ${token}`, 'success');
    });
}
