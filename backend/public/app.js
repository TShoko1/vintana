'use strict';

const THEME_STORAGE_KEY = 'vintana-theme';

const state = {
    identity: null,
    identities: [],
    health: null,
    theme: null,
};

function $(sel, root = document) {
    return root.querySelector(sel);
}

function $$(sel, root = document) {
    return Array.from(root.querySelectorAll(sel));
}

function setActiveTab(name) {
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    $$('.panel').forEach((p) => p.classList.toggle('active', p.id === name));
}

$$('.tab').forEach((t) => t.addEventListener('click', () => setActiveTab(t.dataset.tab)));

function detectInitialTheme() {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
    return 'light';
}

function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    const label = $('#themeLabel');
    if (label) label.textContent = theme === 'dark' ? 'Светлая' : 'Тёмная';
    const toggle = $('#themeToggle');
    if (toggle) toggle.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
}

applyTheme(detectInitialTheme());

const themeToggle = $('#themeToggle');
if (themeToggle) {
    themeToggle.addEventListener('click', () => {
        const next = state.theme === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        localStorage.setItem(THEME_STORAGE_KEY, next);
    });
}

async function fetchJson(url, opts = {}) {
    const res = await fetch(url, opts);
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('json') ? await res.json() : await res.text();
    if (!res.ok) {
        const msg = (typeof data === 'object' && data?.error) ? data.error : (typeof data === 'string' ? data : `HTTP ${res.status}`);
        const err = new Error(msg);
        err.status = res.status;
        err.data = data;
        throw err;
    }
    return data;
}

function showResult(el, content, kind = 'success') {
    el.classList.remove('success', 'error');
    el.classList.add('show', kind);
    el.innerHTML = content;
}

function showError(el, message, details) {
    showResult(el, `<h3>Ошибка</h3><p>${escapeHtml(message)}</p>${details ? `<pre>${escapeHtml(details)}</pre>` : ''}`, 'error');
}

function escapeHtml(s) {
    if (s === null || s === undefined) return '';
    return String(s)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function fmtJson(v) {
    return escapeHtml(JSON.stringify(v, null, 2));
}

function shortHash(h) {
    if (!h) return '—';
    return h.length > 18 ? `${h.slice(0, 10)}…${h.slice(-6)}` : h;
}

async function loadIdentities() {
    const data = await fetchJson('/api/identities');
    state.identities = data.identities;
    state.identity = data.defaultIdentity;
    const sel = $('#identity');
    sel.innerHTML = '';
    for (const i of data.identities) {
        const opt = document.createElement('option');
        opt.value = i.key;
        opt.textContent = `${i.label}${i.available ? '' : ' [нет сертификатов]'}`;
        if (i.key === state.identity) opt.selected = true;
        if (!i.available) opt.disabled = true;
        sel.appendChild(opt);
    }
    sel.addEventListener('change', () => {
        state.identity = sel.value;
        updateIdentityInfo();
        loadDashboard().catch(console.error);
    });
    updateIdentityInfo();
}

function updateIdentityInfo() {
    const i = state.identities.find((x) => x.key === state.identity);
    const info = $('#identityInfo');
    if (!i) {
        info.textContent = '';
        return;
    }
    info.innerHTML = `MSP: <code>${escapeHtml(i.mspId)}</code> · роль: <code>${escapeHtml(i.role)}</code>`;
}

async function loadHealth() {
    state.health = await fetchJson('/api/health');
}

async function loadDashboard() {
    const status = $('#dashboardStatus');
    const list = $('#artifactsList');
    status.textContent = `Загрузка через ${state.identity}...`;
    list.innerHTML = '';
    try {
        const data = await fetchJson(`/api/artifacts?identity=${encodeURIComponent(state.identity)}`);
        const arts = data.artifacts || [];
        if (!arts.length) {
            status.textContent = 'Артефактов пока нет. Зарегистрируйте первый во вкладке «Регистрация».';
            return;
        }
        status.innerHTML = `Найдено артефактов: <b>${arts.length}</b>. Запрос выполнен от имени <code>${escapeHtml(state.identity)}</code>.`;
        for (const a of arts) {
            list.appendChild(renderArtifactCard(a));
        }
    } catch (e) {
        status.innerHTML = `<span style="color: var(--danger)">Не удалось загрузить: ${escapeHtml(e.message)}</span>`;
    }
}

function renderArtifactCard(a) {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
        <h3>${escapeHtml(a.title || '(без названия)')} <span class="identity-tag">${escapeHtml(a.id)}</span></h3>
        <div class="row"><span>Автор</span><span>${escapeHtml(a.author)}</span></div>
        <div class="row"><span>Год</span><span>${escapeHtml(a.year)}</span></div>
        <div class="row"><span>Техника</span><span>${escapeHtml(a.technique || '—')}</span></div>
        <div class="row"><span>Размеры</span><span>${escapeHtml(a.dimensions || '—')}</span></div>
        <div class="row"><span>Владелец</span><span>${escapeHtml(a.currentOwner)}</span></div>
        <div class="row"><span>Регистратор (MSP)</span><span>${escapeHtml(a.registrarId)}</span></div>
        <div class="row"><span>Дата</span><span>${escapeHtml(a.registrationDate)}</span></div>
        <div class="row"><span>Хеш (${escapeHtml(a.hashAlgorithm)})</span><span class="kv" title="${escapeHtml(a.imageHash)}">${escapeHtml(shortHash(a.imageHash))}</span></div>
        <div class="row"><span>Передач</span><span>${(a.provenance || []).length}</span></div>
    `;
    return card;
}

$('#refreshList').addEventListener('click', () => loadDashboard());

// === Регистрация ===
$('#registerForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.target;
    const result = $('#registerResult');
    const submit = form.querySelector('button[type=submit]');
    submit.disabled = true;
    submit.textContent = 'Идёт регистрация...';
    result.classList.remove('show');
    try {
        const fd = new FormData(form);
        fd.set('identity', state.identity);
        const data = await fetchJson('/api/artifacts', { method: 'POST', body: fd });
        const a = data.artifact;
        const verifyUrl = data.verifyUrl || `${window.location.origin}/?verify=${encodeURIComponent(a.id)}`;
        showResult(result, `
            <h3>Артефакт зарегистрирован</h3>
            <p>ID: <b>${escapeHtml(a.id)}</b>, владелец: <b>${escapeHtml(a.currentOwner)}</b></p>
            <p>Хеш изображения (<code>${escapeHtml(a.hashAlgorithm)}</code>):</p>
            <pre>${escapeHtml(a.imageHash)}</pre>
            <p>Гибридный сертификат (QR-код для бумажного COA):</p>
            <div class="qr"><img src="${data.qrCodeDataUri}" alt="QR гибридного сертификата"></div>
            <p class="muted" style="margin-top:8px">QR содержит ссылку на страницу проверки:</p>
            <pre style="font-size:11px">${escapeHtml(verifyUrl)}</pre>
            <p class="muted">Скан QR с телефона откроет вкладку «Проверка» с подставленным ID — нужно только загрузить фото.</p>
            <details><summary>Полная запись</summary><pre>${fmtJson(a)}</pre></details>
        `, 'success');
        form.reset();
        loadDashboard();
    } catch (e) {
        showError(result, e.message, e.data ? JSON.stringify(e.data, null, 2) : null);
    } finally {
        submit.disabled = false;
        submit.textContent = 'Зарегистрировать';
    }
});

// === Передача ===
$('#transferForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.target;
    const result = $('#transferResult');
    const submit = form.querySelector('button[type=submit]');
    submit.disabled = true;
    submit.textContent = 'Передаём...';
    result.classList.remove('show');
    try {
        const body = Object.fromEntries(new FormData(form));
        body.identity = state.identity;
        const id = body.artifactId;
        delete body.artifactId;
        const data = await fetchJson(`/api/artifacts/${encodeURIComponent(id)}/transfer`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        const a = data.artifact;
        const last = a.provenance[a.provenance.length - 1];
        showResult(result, `
            <h3>Передача зафиксирована в блокчейне</h3>
            <p><b>${escapeHtml(last.from)}</b> <span class="arrow">→</span> <b>${escapeHtml(last.to)}</b></p>
            <p>TxID: <code>${escapeHtml(last.txHash)}</code></p>
            <p>Дата: ${escapeHtml(last.date)}</p>
            <details><summary>Запись после передачи</summary><pre>${fmtJson(a)}</pre></details>
        `, 'success');
        loadDashboard();
    } catch (e) {
        showError(result, e.message, e.data ? JSON.stringify(e.data, null, 2) : null);
    } finally {
        submit.disabled = false;
        submit.textContent = 'Передать права';
    }
});

// === Проверка ===
$('#verifyForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.target;
    const result = $('#verifyResult');
    const submit = form.querySelector('button[type=submit]');
    submit.disabled = true;
    submit.textContent = 'Проверяем...';
    result.classList.remove('show');
    try {
        const fd = new FormData(form);
        fd.set('identity', state.identity);
        const id = fd.get('artifactId');
        fd.delete('artifactId');
        const data = await fetchJson(`/api/artifacts/${encodeURIComponent(id)}/verify`, {
            method: 'POST',
            body: fd,
        });
        const r = data.result;
        const verdictClass = r.match ? 'match' : 'mismatch';
        showResult(result, `
            <h3>Результат проверки</h3>
            <p class="verdict ${verdictClass}">${escapeHtml(r.verdict)}</p>
            <div class="row"><span>Алгоритм</span><span><code>${escapeHtml(r.hashAlgorithm)}</code></span></div>
            <p>Хеш в блокчейне:</p><pre>${escapeHtml(r.storedHash)}</pre>
            <p>Хеш загруженной фотографии:</p><pre>${escapeHtml(r.givenHash)}</pre>
            ${r.match ? `<details><summary>Запись об артефакте</summary><pre>${fmtJson(r.artifact)}</pre></details>` : ''}
        `, r.match ? 'success' : 'error');
    } catch (e) {
        showError(result, e.message, e.data ? JSON.stringify(e.data, null, 2) : null);
    } finally {
        submit.disabled = false;
        submit.textContent = 'Проверить';
    }
});

// === Провенанс ===
$('#provenanceForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.target;
    const result = $('#provenanceResult');
    const submit = form.querySelector('button[type=submit]');
    submit.disabled = true;
    submit.textContent = 'Загрузка...';
    result.classList.remove('show');
    try {
        const id = new FormData(form).get('artifactId');
        const data = await fetchJson(`/api/artifacts/${encodeURIComponent(id)}/provenance?identity=${encodeURIComponent(state.identity)}`);
        const prov = data.provenance || [];
        if (!prov.length) {
            showResult(result, `<h3>Артефакт ${escapeHtml(id)}</h3><p>Передач владения не зафиксировано — это первичная запись регистрации.</p>`, 'success');
            return;
        }
        const items = prov.map((e, i) => `
            <li>
                <b>Шаг ${i + 1}</b> · ${escapeHtml(e.date)}<br>
                <code>${escapeHtml(e.from)}</code> <span class="arrow">→</span> <code>${escapeHtml(e.to)}</code><br>
                <small>TxID: ${escapeHtml(e.txHash)}</small>
            </li>
        `).join('');
        showResult(result, `<h3>История владения ${escapeHtml(id)}</h3><ul class="timeline">${items}</ul>`, 'success');
    } catch (e) {
        showError(result, e.message, e.data ? JSON.stringify(e.data, null, 2) : null);
    } finally {
        submit.disabled = false;
        submit.textContent = 'Получить';
    }
});

function applyDeepLink() {
    const params = new URLSearchParams(window.location.search);
    const verifyId = params.get('verify');
    if (!verifyId) return;
    setActiveTab('verify');
    const idInput = document.querySelector('#verifyForm input[name="artifactId"]');
    if (idInput) {
        idInput.value = verifyId;
        idInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    const result = $('#verifyResult');
    showResult(result, `
        <h3>QR-код распознан</h3>
        <p>Артефакт <b>${escapeHtml(verifyId)}</b> готов к проверке. Загрузите фотографию ниже — будет вычислен хеш и сравнён с эталоном из блокчейна.</p>
    `, 'success');
}

// === init ===
(async function init() {
    try {
        await loadHealth();
        await loadIdentities();
        await loadDashboard();
        applyDeepLink();
    } catch (e) {
        $('#dashboardStatus').innerHTML = `<span style="color: var(--danger)">Ошибка инициализации: ${escapeHtml(e.message)}</span>`;
    }
})();
