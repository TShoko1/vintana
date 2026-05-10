require('node:fs').existsSync(require('node:path').join(__dirname, '.env'))
    && require('node:fs')
        .readFileSync(require('node:path').join(__dirname, '.env'), 'utf-8')
        .split(/\r?\n/)
        .forEach((line) => {
            const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
            if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
        });

const path = require('node:path');
const express = require('express');
const multer = require('multer');
const QRCode = require('qrcode');

const { listAvailableIdentities, knownKeys } = require('./lib/identities');
const fabric = require('./lib/fabric-client');
const hashLib = require('./lib/hash');
const storage = require('./lib/storage');

const PORT = parseInt(process.env.PORT || '3000', 10);
const DEFAULT_IDENTITY = process.env.DEFAULT_IDENTITY || 'org1Admin';

const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 },
});

function buildPublicUrl(req, path) {
    const base = process.env.PUBLIC_BASE_URL
        || `${req.protocol}://${req.get('host')}`;
    return `${base.replace(/\/$/, '')}${path}`;
}

function pickIdentity(req) {
    const fromQuery = req.query?.identity;
    const fromBody = req.body?.identity;
    const fromHeader = req.get('x-identity');
    const id = fromQuery || fromBody || fromHeader || DEFAULT_IDENTITY;
    if (!knownKeys.includes(id)) {
        throw Object.assign(new Error(`неизвестная личность: ${id}. Допустимы: ${knownKeys.join(', ')}`), { status: 400 });
    }
    return id;
}

function asyncRoute(fn) {
    return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function pickError(e) {
    let txt = String(e?.message || e || 'unknown error');

    // GatewayError-производные (EndorseError/SubmitError/...) оборачивают
    // настоящее сообщение чейнкода в details[]. Забираем оттуда читаемый текст.
    if (Array.isArray(e?.details) && e.details.length > 0) {
        const messages = e.details
            .map((d) => (d && typeof d.message === 'string' ? d.message.trim() : ''))
            .filter(Boolean);
        if (messages.length > 0) {
            const unique = Array.from(new Set(messages));
            txt = unique.length === 1
                ? unique[0]
                : unique.map((m, i) => {
                    const ep = e.details[i] || {};
                    return ep.mspId ? `[${ep.mspId}] ${m}` : m;
                }).join(' | ');
        }
    }

    let status = e?.status || 500;
    if (/MSP|запрещен|обязател/i.test(txt)) status = 403;
    if (/не найден/i.test(txt)) status = 404;
    if (/уже существует/i.test(txt)) status = 409;
    return { status, message: txt };
}

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        time: new Date().toISOString(),
        channel: fabric.CHANNEL_NAME,
        chaincode: fabric.CHAINCODE_NAME,
        hash: {
            default: process.env.HASH_ALGORITHM || hashLib.SHA_256,
            gostAvailable: hashLib.isGostAvailable(),
            gostError: hashLib.getGostError(),
        },
    });
});

app.get('/api/identities', (req, res) => {
    res.json({
        defaultIdentity: DEFAULT_IDENTITY,
        identities: listAvailableIdentities(),
    });
});

app.get('/api/artifacts', asyncRoute(async (req, res) => {
    const id = pickIdentity(req);
    const artifacts = await fabric.evaluate(id, 'GetAllArtifacts');
    res.json({ identity: id, artifacts: artifacts || [] });
}));

app.get('/api/artifacts/:artifactId', asyncRoute(async (req, res) => {
    const id = pickIdentity(req);
    const artifact = await fabric.evaluate(id, 'ReadArtifact', req.params.artifactId);
    res.json({ identity: id, artifact, image: storage.getImage(req.params.artifactId), owner: storage.getOwner(artifact?.currentOwner) });
}));

app.get('/api/artifacts/:artifactId/provenance', asyncRoute(async (req, res) => {
    const id = pickIdentity(req);
    const provenance = await fabric.evaluate(id, 'GetProvenance', req.params.artifactId);
    res.json({ identity: id, provenance: provenance || [] });
}));

app.post(
    '/api/artifacts',
    upload.single('image'),
    asyncRoute(async (req, res) => {
        const identity = pickIdentity(req);
        if (!req.file) {
            return res.status(400).json({ error: 'поле image (файл) обязательно' });
        }
        const algorithm = hashLib.resolveAlgorithm(req.body.hashAlgorithm);
        const { hash: imageHash, algorithm: usedAlgorithm } = hashLib.computeHash(req.file.buffer, algorithm);

        const { author, title, year, technique, dimensions, ownerID, ownerFullName, ownerEmail } = req.body;
        const artifact = await fabric.submit(
            identity,
            'RegisterArtifact',
            imageHash,
            usedAlgorithm,
            author || '',
            title || '',
            year || '0',
            technique || '',
            dimensions || '',
            ownerID || ''
        );

        storage.recordImage(artifact.id, {
            originalName: req.file.originalname,
            mimeType: req.file.mimetype,
            size: req.file.size,
            imageHash,
            algorithm: usedAlgorithm,
        });
        if (ownerID) {
            storage.recordOwner(ownerID, { fullName: ownerFullName, email: ownerEmail });
        }

        const verifyUrl = buildPublicUrl(req, `/?verify=${encodeURIComponent(artifact.id)}`);
        const qrDataUri = await QRCode.toDataURL(verifyUrl, { errorCorrectionLevel: 'H' });
        res.status(201).json({ identity, artifact, qrCodeDataUri: qrDataUri, verifyUrl });
    })
);

app.post(
    '/api/artifacts/:artifactId/transfer',
    asyncRoute(async (req, res) => {
        const identity = pickIdentity(req);
        const { newOwnerID, newOwnerFullName, newOwnerEmail } = req.body;
        if (!newOwnerID) {
            return res.status(400).json({ error: 'newOwnerID обязателен' });
        }
        const artifact = await fabric.submit(identity, 'TransferArtifact', req.params.artifactId, newOwnerID);
        storage.recordOwner(newOwnerID, { fullName: newOwnerFullName, email: newOwnerEmail });
        res.json({ identity, artifact });
    })
);

app.post(
    '/api/artifacts/:artifactId/verify',
    upload.single('image'),
    asyncRoute(async (req, res) => {
        const identity = pickIdentity(req);
        if (!req.file) {
            return res.status(400).json({ error: 'поле image (файл) обязательно' });
        }
        const stored = await fabric.evaluate(identity, 'ReadArtifact', req.params.artifactId);
        const algorithm = hashLib.resolveAlgorithm(stored?.hashAlgorithm);
        const { hash: providedHash, algorithm: usedAlgorithm } = hashLib.computeHash(req.file.buffer, algorithm);
        const result = await fabric.evaluate(identity, 'VerifyArtifact', req.params.artifactId, providedHash);
        res.json({ identity, providedHash, algorithm: usedAlgorithm, result });
    })
);

app.get('/api/artifacts/:artifactId/qr', asyncRoute(async (req, res) => {
    const identity = pickIdentity(req);
    const artifact = await fabric.evaluate(identity, 'ReadArtifact', req.params.artifactId);
    if (!artifact) return res.status(404).json({ error: 'artifact not found' });
    const verifyUrl = buildPublicUrl(req, `/?verify=${encodeURIComponent(artifact.id)}`);
    res.setHeader('Content-Type', 'image/png');
    QRCode.toFileStream(res, verifyUrl, { errorCorrectionLevel: 'H', width: 320 });
}));

app.use((err, req, res, next) => {
    const { status, message } = pickError(err);
    if (status >= 500) console.error('[error]', err);
    res.status(status).json({ error: message });
});

const server = app.listen(PORT, () => {
    console.log(`Vintana backend слушает http://localhost:${PORT}`);
    console.log(`По умолчанию используется личность: ${DEFAULT_IDENTITY}`);
    console.log(`Канал: ${fabric.CHANNEL_NAME}, чейнкод: ${fabric.CHAINCODE_NAME}`);
    if (!hashLib.isGostAvailable()) {
        console.log(`[hash] gost-crypto недоступен (${hashLib.getGostError()}). Используется SHA-256.`);
    } else {
        console.log('[hash] доступны и SHA-256, и ГОСТ Р 34.11-2012');
    }
});

async function gracefulShutdown(signal) {
    console.log(`\nполучен ${signal}, закрываю соединения...`);
    server.close();
    await fabric.shutdown();
    process.exit(0);
}
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
