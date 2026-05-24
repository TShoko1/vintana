// Расширенная функциональная проверка прототипа Vintana.
// 20 экспериментов: FR-01 (регистрация, валидация, граничные значения),
// FR-03 (передача), FR-04 (верификация), FR-05 (провенанс), FR-06 (MSP).
//
// Запуск: node vintana/scripts/validation.js
// Требования: бэкенд работает на http://localhost:3000, сеть Fabric поднята.
// Результаты сохраняются в validation-results.csv и validation-results.md.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BACKEND = process.env.BACKEND_URL || 'http://localhost:3000';
const OUTPUT_DIR = path.resolve(__dirname, '..');
const OUTPUT_CSV = path.join(OUTPUT_DIR, 'validation-results.csv');
const OUTPUT_MD = path.join(OUTPUT_DIR, 'validation-results.md');

// ----- Состояние: артефакты, созданные в ходе экспериментов -----
const state = {
    artifacts: [], // { id, img, owner, algo }
};

// ----- Вспомогательные функции -----

function genImage(size = 8 * 1024) {
    return crypto.randomBytes(size);
}

function modifyImage(img) {
    // Меняем один байт — имитация «пересжатого» файла на уровне хеша.
    const copy = Buffer.from(img);
    copy[0] = copy[0] ^ 0x01;
    return copy;
}

async function postMultipart(endpoint, identity, fields, fileBuf) {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) {
        if (v !== undefined && v !== null) form.append(k, String(v));
    }
    if (fileBuf) {
        form.append('image', new Blob([fileBuf], { type: 'image/png' }), 'photo.png');
    }
    return fetch(`${BACKEND}${endpoint}?identity=${identity}`, {
        method: 'POST',
        body: form,
    });
}

async function postJson(endpoint, identity, body) {
    return fetch(`${BACKEND}${endpoint}?identity=${identity}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
}

async function getJson(endpoint, identity) {
    return fetch(`${BACKEND}${endpoint}?identity=${identity}`);
}

async function shortError(res) {
    try {
        const j = await res.json();
        return (j.error || JSON.stringify(j)).slice(0, 120);
    } catch (_) {
        const t = await res.text();
        return t.slice(0, 120);
    }
}

async function tryRegister({ identity, fields, image }) {
    const img = image || genImage();
    const res = await postMultipart('/api/artifacts', identity, fields, img);
    if (res.ok) {
        const data = await res.json();
        return {
            ok: true,
            text: `${data.artifact.id} создан`,
            artifact: data.artifact,
            img,
        };
    }
    return { ok: false, text: `Отказ: ${await shortError(res)}` };
}

// ----- Описание 20 экспериментов -----

const experiments = [
    // === FR-01: Регистрация ===
    {
        id: 1, fr: 'FR-01', expectedType: 'success',
        scenario: 'Регистрация Cartier-Bresson, 1932 (SHA-256)',
        run: async () => {
            const res = await tryRegister({
                identity: 'org1Admin',
                fields: {
                    author: 'Henri Cartier-Bresson',
                    title: 'Behind the Gare Saint-Lazare',
                    year: 1932,
                    technique: 'желатиносеребряный отпечаток',
                    dimensions: '30x40 см',
                    ownerID: 'gallery@example.com',
                    hashAlgorithm: 'SHA-256',
                },
            });
            if (res.ok) state.artifacts.push({ id: res.artifact.id, img: res.img, owner: 'gallery@example.com', algo: 'SHA-256' });
            return res;
        },
    },
    {
        id: 2, fr: 'FR-01', expectedType: 'success',
        scenario: 'Регистрация Adams, 1941 (ГОСТ Р 34.11-2012)',
        run: async () => {
            const res = await tryRegister({
                identity: 'org1Admin',
                fields: {
                    author: 'Ansel Adams',
                    title: 'Moonrise, Hernandez, New Mexico',
                    year: 1941,
                    technique: 'желатиносеребряный отпечаток',
                    ownerID: 'gallery@example.com',
                    hashAlgorithm: 'GOST_R_34.11-2012',
                },
            });
            if (res.ok) state.artifacts.push({ id: res.artifact.id, img: res.img, owner: 'gallery@example.com', algo: 'GOST' });
            return res;
        },
    },
    {
        id: 3, fr: 'FR-01', expectedType: 'success',
        scenario: 'Регистрация Salgado, 1986 (SHA-256)',
        run: async () => {
            const res = await tryRegister({
                identity: 'org1Admin',
                fields: {
                    author: 'Sebastiao Salgado',
                    title: 'Workers (gold mine)',
                    year: 1986,
                    technique: 'желатиносеребряный отпечаток',
                    ownerID: 'gallery@example.com',
                    hashAlgorithm: 'SHA-256',
                },
            });
            if (res.ok) state.artifacts.push({ id: res.artifact.id, img: res.img, owner: 'gallery@example.com', algo: 'SHA-256' });
            return res;
        },
    },
    {
        id: 4, fr: 'FR-01', expectedType: 'success',
        scenario: 'Регистрация Lange, 1936 (ГОСТ Р 34.11-2012)',
        run: async () => {
            const res = await tryRegister({
                identity: 'org1Admin',
                fields: {
                    author: 'Dorothea Lange',
                    title: 'Migrant Mother',
                    year: 1936,
                    technique: 'желатиносеребряный отпечаток',
                    ownerID: 'gallery@example.com',
                    hashAlgorithm: 'GOST_R_34.11-2012',
                },
            });
            if (res.ok) state.artifacts.push({ id: res.artifact.id, img: res.img, owner: 'gallery@example.com', algo: 'GOST' });
            return res;
        },
    },
    // === FR-01: Граничные значения ===
    {
        id: 5, fr: 'FR-01', expectedType: 'success',
        scenario: 'Граничный год 1800 (минимум)',
        run: async () => {
            const res = await tryRegister({
                identity: 'org1Admin',
                fields: {
                    author: 'Unknown', title: 'Early daguerreotype',
                    year: 1800, ownerID: 'test@example.com',
                    hashAlgorithm: 'SHA-256',
                },
            });
            if (res.ok) state.artifacts.push({ id: res.artifact.id, img: res.img, owner: 'test@example.com', algo: 'SHA-256' });
            return res;
        },
    },
    {
        id: 6, fr: 'FR-01', expectedType: 'success',
        scenario: 'Граничный год 2100 (максимум)',
        run: async () => {
            const res = await tryRegister({
                identity: 'org1Admin',
                fields: {
                    author: 'Future Artist', title: 'Future Print',
                    year: 2100, ownerID: 'test@example.com',
                    hashAlgorithm: 'SHA-256',
                },
            });
            if (res.ok) state.artifacts.push({ id: res.artifact.id, img: res.img, owner: 'test@example.com', algo: 'SHA-256' });
            return res;
        },
    },
    // === FR-01: Невалидные входные данные ===
    {
        id: 7, fr: 'FR-01', expectedType: 'rejection',
        scenario: 'Невалидный год 1799 (ниже минимума)',
        run: () => tryRegister({
            identity: 'org1Admin',
            fields: {
                author: 'X', title: 'Y', year: 1799,
                ownerID: 'test@example.com', hashAlgorithm: 'SHA-256',
            },
        }),
    },
    {
        id: 8, fr: 'FR-01', expectedType: 'rejection',
        scenario: 'Невалидный год 2101 (выше максимума)',
        run: () => tryRegister({
            identity: 'org1Admin',
            fields: {
                author: 'X', title: 'Y', year: 2101,
                ownerID: 'test@example.com', hashAlgorithm: 'SHA-256',
            },
        }),
    },
    {
        id: 9, fr: 'FR-01', expectedType: 'rejection',
        scenario: 'Пустое имя автора',
        run: () => tryRegister({
            identity: 'org1Admin',
            fields: {
                author: '', title: 'Y', year: 2000,
                ownerID: 'test@example.com', hashAlgorithm: 'SHA-256',
            },
        }),
    },
    {
        id: 10, fr: 'FR-01', expectedType: 'rejection',
        scenario: 'Пустое название работы',
        run: () => tryRegister({
            identity: 'org1Admin',
            fields: {
                author: 'X', title: '', year: 2000,
                ownerID: 'test@example.com', hashAlgorithm: 'SHA-256',
            },
        }),
    },
    // === FR-06: Контроль доступа (MSP) ===
    {
        id: 11, fr: 'FR-06', expectedType: 'rejection',
        scenario: 'RegisterArtifact от лица Org2User',
        run: () => tryRegister({
            identity: 'org2User',
            fields: {
                author: 'X', title: 'Y', year: 2000,
                ownerID: 'test@example.com', hashAlgorithm: 'SHA-256',
            },
        }),
    },
    // === FR-03: Передача прав ===
    {
        id: 12, fr: 'FR-03', expectedType: 'success',
        scenario: 'Передача прав через регистратор (org1Admin, нотариальный режим)',
        run: async () => {
            const art = state.artifacts[0];
            if (!art) return { ok: false, text: 'нет артефакта для передачи' };
            const res = await postJson(`/api/artifacts/${art.id}/transfer`, 'org1Admin', {
                newOwnerID: 'collector@auction.example',
                newOwnerFullName: 'Pavel Sokolov',
                newOwnerEmail: 'pavel@example.com',
            });
            if (res.ok) {
                const data = await res.json();
                art.owner = 'collector@auction.example';
                return { ok: true, text: `Передано на ${art.id}, провенанс: ${data.artifact.provenance.length} запис.` };
            }
            return { ok: false, text: `Отказ: ${await shortError(res)}` };
        },
    },
    {
        id: 13, fr: 'FR-03', expectedType: 'success',
        scenario: 'Передача другим пользователем регистратора (org1User)',
        run: async () => {
            const art = state.artifacts[1];
            if (!art) return { ok: false, text: 'нет артефакта для передачи' };
            const res = await postJson(`/api/artifacts/${art.id}/transfer`, 'org1User', {
                newOwnerID: 'museum@example.com',
            });
            if (res.ok) return { ok: true, text: `Передано на ${art.id}` };
            return { ok: false, text: `Отказ: ${await shortError(res)}` };
        },
    },
    {
        id: 14, fr: 'FR-03', expectedType: 'rejection',
        scenario: 'Передача от лица Org2User (не владелец, не регистратор)',
        run: async () => {
            const art = state.artifacts[2];
            if (!art) return { ok: false, text: 'нет артефакта для передачи' };
            const res = await postJson(`/api/artifacts/${art.id}/transfer`, 'org2User', {
                newOwnerID: 'attacker@evil.example',
            });
            if (res.ok) return { ok: true, text: `НЕОЖИДАННЫЙ УСПЕХ: ${art.id}` };
            return { ok: false, text: `Отказ: ${await shortError(res)}` };
        },
    },
    {
        id: 15, fr: 'FR-03', expectedType: 'rejection',
        scenario: 'Передача несуществующего ID (ART-9999-99999)',
        run: async () => {
            const res = await postJson('/api/artifacts/ART-9999-99999/transfer', 'org1Admin', {
                newOwnerID: 'anyone@example.com',
            });
            if (res.ok) return { ok: true, text: 'НЕОЖИДАННЫЙ УСПЕХ' };
            return { ok: false, text: `Отказ: ${await shortError(res)}` };
        },
    },
    // === FR-04: Верификация подлинности ===
    {
        id: 16, fr: 'FR-04', expectedType: 'success',
        scenario: 'Верификация идентичного файла (тот же байт-в-байт)',
        run: async () => {
            const art = state.artifacts[0];
            if (!art) return { ok: false, text: 'нет артефакта для верификации' };
            const res = await postMultipart(`/api/artifacts/${art.id}/verify`, 'org2User', {}, art.img);
            if (!res.ok) return { ok: false, text: `Ошибка эндпойнта: ${await shortError(res)}` };
            const data = await res.json();
            if (data.result.match === true) {
                return { ok: true, text: `Match: true, вердикт «${data.result.verdict}»` };
            }
            return { ok: false, text: `НЕОЖИДАННО match=false для того же файла` };
        },
    },
    {
        id: 17, fr: 'FR-04', expectedType: 'success',
        scenario: 'Верификация модифицированного файла (1 байт изменён)',
        run: async () => {
            const art = state.artifacts[0];
            if (!art) return { ok: false, text: 'нет артефакта для верификации' };
            const modified = modifyImage(art.img);
            const res = await postMultipart(`/api/artifacts/${art.id}/verify`, 'org2User', {}, modified);
            if (!res.ok) return { ok: false, text: `Ошибка эндпойнта: ${await shortError(res)}` };
            const data = await res.json();
            if (data.result.match === false) {
                return { ok: true, text: `Match: false, вердикт «${data.result.verdict}»` };
            }
            return { ok: false, text: `НЕОЖИДАННО match=true для модифицированного файла` };
        },
    },
    {
        id: 18, fr: 'FR-04', expectedType: 'success',
        scenario: 'Верификация другого изображения (совсем не тот файл)',
        run: async () => {
            const art = state.artifacts[0];
            if (!art) return { ok: false, text: 'нет артефакта для верификации' };
            const other = genImage();
            const res = await postMultipart(`/api/artifacts/${art.id}/verify`, 'org2User', {}, other);
            if (!res.ok) return { ok: false, text: `Ошибка эндпойнта: ${await shortError(res)}` };
            const data = await res.json();
            if (data.result.match === false) {
                return { ok: true, text: `Match: false, вердикт «${data.result.verdict}»` };
            }
            return { ok: false, text: `НЕОЖИДАННО match=true для другого файла` };
        },
    },
    // === FR-05: Просмотр истории владения ===
    {
        id: 19, fr: 'FR-05', expectedType: 'success',
        scenario: 'GetProvenance существующего артефакта (после передачи)',
        run: async () => {
            const art = state.artifacts[0];
            if (!art) return { ok: false, text: 'нет артефакта' };
            const res = await getJson(`/api/artifacts/${art.id}/provenance`, 'org2User');
            if (!res.ok) return { ok: false, text: `Ошибка: ${await shortError(res)}` };
            const data = await res.json();
            const n = (data.provenance || []).length;
            return { ok: true, text: `Получен массив (${n} запис.)` };
        },
    },
    {
        id: 20, fr: 'FR-05', expectedType: 'rejection',
        scenario: 'GetProvenance несуществующего ID (ART-9999-99999)',
        run: async () => {
            const res = await getJson('/api/artifacts/ART-9999-99999/provenance', 'org2User');
            if (res.ok) {
                const data = await res.json();
                const n = (data.provenance || []).length;
                // Может вернуть пустой массив или ошибку — оба варианта считаются корректным поведением
                if (n === 0) return { ok: false, text: 'Пустой массив' };
                return { ok: true, text: `НЕОЖИДАННО получено ${n} запис. для несуществующего ID` };
            }
            return { ok: false, text: `Отказ: ${await shortError(res)}` };
        },
    },
];

// ----- Главная функция -----

async function main() {
    console.log('Расширенная функциональная проверка прототипа Vintana');
    console.log(`Бэкенд: ${BACKEND}`);
    console.log(`Экспериментов: ${experiments.length}`);
    console.log('');

    // Проверка живости
    const health = await getJson('/api/health', 'org1Admin');
    if (!health.ok) {
        console.error(`Бэкенд недоступен (HTTP ${health.status}). Запустите runDemo.ps1.`);
        process.exit(1);
    }
    console.log('Бэкенд доступен. Стартую серию экспериментов.\n');

    const results = [];
    for (const exp of experiments) {
        const num = `[${String(exp.id).padStart(2, ' ')}/20]`;
        process.stdout.write(`${num} ${exp.scenario.padEnd(65, ' ').slice(0, 65)} ... `);
        let result;
        try {
            result = await exp.run();
        } catch (err) {
            result = { ok: false, text: `НЕОЖИДАННАЯ ОШИБКА: ${err.message}` };
        }
        const matches =
            (exp.expectedType === 'success' && result.ok) ||
            (exp.expectedType === 'rejection' && !result.ok);
        const status = matches ? '✓' : '✗';
        console.log(`${status}  ${result.text}`);
        results.push({
            id: exp.id,
            fr: exp.fr,
            scenario: exp.scenario,
            expected: exp.expectedType,
            result: result.text,
            status,
        });
    }

    const total = results.length;
    const passed = results.filter((r) => r.status === '✓').length;
    const failed = total - passed;
    const errorRate = ((failed / total) * 100).toFixed(1);

    console.log('');
    console.log('========== ИТОГ ==========');
    console.log(`Совпало с ожидаемым: ${passed}/${total}`);
    console.log(`Отклонилось:         ${failed}/${total}`);
    console.log(`Процент ошибок:      ${errorRate}%`);

    // ----- CSV -----
    const csv = ['№,FR,"Сценарий","Полученный результат","Статус"'];
    for (const r of results) {
        const esc = (s) => `"${String(s).replace(/"/g, '""')}"`;
        csv.push([r.id, r.fr, esc(r.scenario), esc(r.result), r.status].join(','));
    }
    fs.writeFileSync(OUTPUT_CSV, csv.join('\n'), 'utf8');
    console.log(`\nCSV сохранён:      ${OUTPUT_CSV}`);

    // ----- Markdown -----
    let md = `# Результаты функциональной проверки прототипа Vintana\n\n`;
    md += `Дата прогона: ${new Date().toISOString()}\n\n`;
    md += `| № | FR | Сценарий и входные данные | Полученный результат |\n`;
    md += `|---|---|---|---|\n`;
    for (const r of results) {
        md += `| ${r.id} | ${r.fr} | ${r.scenario} | ${r.result} ${r.status} |\n`;
    }
    md += `\n`;
    md += `**Условные обозначения:** ✓ — полученный результат совпал с ожидаемым; ✗ — результат отклонился.\n\n`;
    md += `**Итог:** Из ${total} экспериментов в ${passed} случаях получен ожидаемый результат. `;
    md += `Процент функциональных ошибок: **${errorRate}%** (${failed} из ${total}).\n`;
    fs.writeFileSync(OUTPUT_MD, md, 'utf8');
    console.log(`Markdown сохранён: ${OUTPUT_MD}`);
}

main().catch((err) => {
    console.error('');
    console.error('ОШИБКА:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
