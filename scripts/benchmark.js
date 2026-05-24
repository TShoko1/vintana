// Бенчмарк эксплуатационных характеристик прототипа Vintana.
// Замеряет E2E-латентность ключевых операций через HTTP-эндпойнты бэкенда.
// Запуск: node vintana/scripts/benchmark.js
// Требования: бэкенд работает на http://localhost:3000, сеть Fabric поднята.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BACKEND = process.env.BACKEND_URL || 'http://localhost:3000';
const REGISTRAR = process.env.BENCH_REGISTRAR || 'org1Admin';
const VERIFIER = process.env.BENCH_VERIFIER || 'org2User';
const ITERATIONS = parseInt(process.env.BENCH_ITER || '100', 10);
const WARMUP = parseInt(process.env.BENCH_WARMUP || '5', 10);
const ALGORITHMS = ['SHA-256', 'GOST_R_34.11-2012'];
const OUTPUT_CSV = path.resolve(__dirname, '..', 'benchmark-results.csv');

function nowMs() {
    return Number(process.hrtime.bigint()) / 1e6;
}

function generateImage(seed) {
    // Бэкенд хеширует байты буфера, формат файла не важен.
    // Случайные байты гарантируют уникальность хеша → уникальный ID артефакта.
    return crypto.randomBytes(64 * 1024);
}

function stats(samples) {
    const sorted = [...samples].sort((a, b) => a - b);
    const n = sorted.length;
    return {
        n,
        mean: samples.reduce((a, b) => a + b, 0) / n,
        median: sorted[Math.floor(n * 0.5)],
        p95: sorted[Math.floor(n * 0.95)],
        min: sorted[0],
        max: sorted[n - 1],
    };
}

function fmt(s) {
    return `n=${s.n} median=${s.median.toFixed(1)}ms P95=${s.p95.toFixed(1)}ms mean=${s.mean.toFixed(1)}ms`;
}

async function postMultipart(url, identity, fields, fileBuffer, fileName) {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) {
        if (v !== undefined && v !== null) form.append(k, String(v));
    }
    if (fileBuffer) {
        form.append('image', new Blob([fileBuffer], { type: 'image/png' }), fileName);
    }
    const res = await fetch(`${BACKEND}${url}?identity=${identity}`, {
        method: 'POST',
        body: form,
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`POST ${url}: HTTP ${res.status} — ${text.slice(0, 200)}`);
    }
    return res.json();
}

async function postJson(url, identity, body) {
    const res = await fetch(`${BACKEND}${url}?identity=${identity}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`POST ${url}: HTTP ${res.status} — ${text.slice(0, 200)}`);
    }
    return res.json();
}

async function getJson(url, identity) {
    const res = await fetch(`${BACKEND}${url}?identity=${identity}`);
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`GET ${url}: HTTP ${res.status} — ${text.slice(0, 200)}`);
    }
    return res.json();
}

async function benchmarkRegister(algorithm) {
    const samples = [];
    const registered = []; // {id, img}
    for (let i = 0; i < WARMUP + ITERATIONS; i++) {
        const img = generateImage();
        const fields = {
            author: 'Benchmark Author',
            title: `Bench ${algorithm} #${i}`,
            year: 2026,
            technique: 'digital',
            dimensions: '1x1',
            ownerID: `bench-${algorithm}-${i}@example.com`,
            hashAlgorithm: algorithm,
        };
        const t0 = nowMs();
        const res = await postMultipart('/api/artifacts', REGISTRAR, fields, img, 'bench.png');
        const dt = nowMs() - t0;
        if (i >= WARMUP) samples.push(dt);
        registered.push({ id: res.artifact.id, img });
        if ((i + 1) % 10 === 0) process.stdout.write(`.`);
    }
    process.stdout.write('\n');
    return { samples, registered };
}

async function benchmarkVerify(registered) {
    const samples = [];
    // Берём артефакты, зарегистрированные ПОСЛЕ прогрева (индексы WARMUP..WARMUP+ITERATIONS)
    for (let i = 0; i < ITERATIONS; i++) {
        const { id, img } = registered[i + WARMUP];
        const t0 = nowMs();
        await postMultipart(`/api/artifacts/${id}/verify`, VERIFIER, {}, img, 'bench.png');
        samples.push(nowMs() - t0);
        if ((i + 1) % 10 === 0) process.stdout.write(`.`);
    }
    process.stdout.write('\n');
    return samples;
}

async function benchmarkTransfer(registered) {
    const samples = [];
    for (let i = 0; i < ITERATIONS; i++) {
        const { id } = registered[i + WARMUP];
        const t0 = nowMs();
        await postJson(`/api/artifacts/${id}/transfer`, REGISTRAR, {
            newOwnerID: `bench-buyer-${i}@example.com`,
            newOwnerFullName: 'Bench Buyer',
            newOwnerEmail: `buyer-${i}@example.com`,
        });
        samples.push(nowMs() - t0);
        if ((i + 1) % 10 === 0) process.stdout.write(`.`);
    }
    process.stdout.write('\n');
    return samples;
}

async function benchmarkProvenance(registered) {
    const samples = [];
    for (let i = 0; i < ITERATIONS; i++) {
        const { id } = registered[i + WARMUP];
        const t0 = nowMs();
        await getJson(`/api/artifacts/${id}/provenance`, VERIFIER);
        samples.push(nowMs() - t0);
        if ((i + 1) % 10 === 0) process.stdout.write(`.`);
    }
    process.stdout.write('\n');
    return samples;
}

async function main() {
    console.log(`Бенчмарк прототипа Vintana`);
    console.log(`Бэкенд:           ${BACKEND}`);
    console.log(`Итераций:         ${ITERATIONS} (плюс ${WARMUP} прогревочных на регистрацию)`);
    console.log(`Регистратор:      ${REGISTRAR}`);
    console.log(`Верификатор:      ${VERIFIER}`);
    console.log(`Алгоритмы хеша:   ${ALGORITHMS.join(', ')}`);
    console.log('');

    // Проверка живости
    const health = await getJson('/api/health', REGISTRAR);
    console.log(`health: ${JSON.stringify(health)}`);
    console.log('');

    const results = [];
    let firstAlgoRegistered = null;

    for (const algo of ALGORITHMS) {
        console.log(`=== ${algo} ===`);
        console.log(`RegisterArtifact`);
        const { samples: regSamples, registered } = await benchmarkRegister(algo);
        const regStats = stats(regSamples);
        console.log(`  ${fmt(regStats)}`);
        results.push({ operation: 'RegisterArtifact', algorithm: algo, ...regStats });

        console.log(`VerifyArtifact`);
        const verifySamples = await benchmarkVerify(registered);
        const verifyStats = stats(verifySamples);
        console.log(`  ${fmt(verifyStats)}`);
        results.push({ operation: 'VerifyArtifact', algorithm: algo, ...verifyStats });

        // TransferArtifact и GetProvenance не зависят от выбора хеш-алгоритма.
        // Гоняем их один раз на артефактах, полученных в первом проходе.
        if (firstAlgoRegistered === null) {
            firstAlgoRegistered = registered;
        }
        console.log('');
    }

    console.log(`=== Операции, не зависящие от алгоритма ===`);
    console.log(`TransferArtifact`);
    const transferSamples = await benchmarkTransfer(firstAlgoRegistered);
    const transferStats = stats(transferSamples);
    console.log(`  ${fmt(transferStats)}`);
    results.push({ operation: 'TransferArtifact', algorithm: '-', ...transferStats });

    console.log(`GetProvenance`);
    const provSamples = await benchmarkProvenance(firstAlgoRegistered);
    const provStats = stats(provSamples);
    console.log(`  ${fmt(provStats)}`);
    results.push({ operation: 'GetProvenance', algorithm: '-', ...provStats });

    // CSV
    const header = ['operation', 'algorithm', 'n', 'mean_ms', 'median_ms', 'p95_ms', 'min_ms', 'max_ms'];
    const rows = results.map((r) =>
        [
            r.operation,
            r.algorithm,
            r.n,
            r.mean.toFixed(2),
            r.median.toFixed(2),
            r.p95.toFixed(2),
            r.min.toFixed(2),
            r.max.toFixed(2),
        ].join(',')
    );
    fs.writeFileSync(OUTPUT_CSV, [header.join(','), ...rows].join('\n'), 'utf8');
    console.log('');
    console.log(`CSV сохранён: ${OUTPUT_CSV}`);
}

main().catch((err) => {
    console.error('');
    console.error('ОШИБКА:', err.message);
    process.exit(1);
});
