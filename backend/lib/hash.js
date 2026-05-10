const crypto = require('node:crypto');

let gostStreebog = null;
let gostError = null;

try {
    const mod = require('gost-crypto/lib/gostDigest');
    gostStreebog = mod.default || mod;
    if (typeof gostStreebog !== 'function') {
        gostStreebog = null;
        gostError = 'gostDigest не является конструктором';
    }
} catch (e) {
    gostError = e.message;
}

const SHA_256 = 'SHA-256';
const GOST_2012 = 'GOST_R_34.11-2012';

function isGostAvailable() {
    return gostStreebog !== null;
}

function getGostError() {
    return gostError;
}

function computeSHA256(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

function computeStreebog256(buffer) {
    if (!isGostAvailable()) {
        throw new Error(`ГОСТ Р 34.11-2012 недоступен: ${gostError}. Установите gost-crypto или используйте SHA-256.`);
    }
    const digest = new gostStreebog({ name: 'GOST R 34.11', version: 2012, length: 256 });
    const hashBytes = digest.digest(new Uint8Array(buffer));
    return Buffer.from(hashBytes).toString('hex');
}

function computeHash(buffer, algorithm) {
    const algo = (algorithm || SHA_256).toUpperCase();
    switch (algo) {
        case SHA_256:
        case 'SHA256':
            return { algorithm: SHA_256, hash: computeSHA256(buffer) };
        case GOST_2012:
        case 'GOST':
        case 'STREEBOG':
            return { algorithm: GOST_2012, hash: computeStreebog256(buffer) };
        default:
            throw new Error(`Неподдерживаемый алгоритм: ${algorithm}`);
    }
}

function resolveAlgorithm(requested) {
    const want = (requested || process.env.HASH_ALGORITHM || SHA_256).toUpperCase();
    if (want === GOST_2012 || want === 'GOST' || want === 'STREEBOG') {
        if (isGostAvailable()) return GOST_2012;
        console.warn(`[hash] запрошен ${want}, но gost-crypto недоступен (${gostError}). Падаю на SHA-256 — обновите главу 3.1 ВКР, отметив этот компромисс.`);
        return SHA_256;
    }
    return SHA_256;
}

module.exports = {
    SHA_256,
    GOST_2012,
    computeHash,
    resolveAlgorithm,
    isGostAvailable,
    getGostError,
};
