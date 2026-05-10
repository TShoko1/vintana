const path = require('node:path');
const fs = require('node:fs');

const TEST_NETWORK_ROOT = process.env.TEST_NETWORK_ROOT
    || path.resolve(__dirname, '..', '..', '..', 'fabric-samples', 'test-network');

function orgPaths(orgDomain) {
    return path.join(TEST_NETWORK_ROOT, 'organizations', 'peerOrganizations', orgDomain);
}

const REGISTRY = {
    org1Admin: {
        label: 'Org1 — Admin (Регистратор)',
        mspId: 'Org1MSP',
        role: 'registrar',
        cryptoRoot: orgPaths('org1.example.com'),
        userDir: 'Admin@org1.example.com',
        peer: { endpoint: 'localhost:7051', host: 'peer0.org1.example.com', tlsCertRel: ['peers', 'peer0.org1.example.com', 'tls', 'ca.crt'] },
    },
    org1User: {
        label: 'Org1 — User1 (Сотрудник галереи)',
        mspId: 'Org1MSP',
        role: 'registrar-staff',
        cryptoRoot: orgPaths('org1.example.com'),
        userDir: 'User1@org1.example.com',
        peer: { endpoint: 'localhost:7051', host: 'peer0.org1.example.com', tlsCertRel: ['peers', 'peer0.org1.example.com', 'tls', 'ca.crt'] },
    },
    org2Admin: {
        label: 'Org2 — Admin (Администратор аукционного дома)',
        mspId: 'Org2MSP',
        role: 'collector-admin',
        cryptoRoot: orgPaths('org2.example.com'),
        userDir: 'Admin@org2.example.com',
        peer: { endpoint: 'localhost:9051', host: 'peer0.org2.example.com', tlsCertRel: ['peers', 'peer0.org2.example.com', 'tls', 'ca.crt'] },
    },
    org2User: {
        label: 'Org2 — User1 (Коллекционер)',
        mspId: 'Org2MSP',
        role: 'collector',
        cryptoRoot: orgPaths('org2.example.com'),
        userDir: 'User1@org2.example.com',
        peer: { endpoint: 'localhost:9051', host: 'peer0.org2.example.com', tlsCertRel: ['peers', 'peer0.org2.example.com', 'tls', 'ca.crt'] },
    },
};

function resolvePaths(identityKey) {
    const cfg = REGISTRY[identityKey];
    if (!cfg) {
        throw new Error(`Неизвестная личность: ${identityKey}. Допустимы: ${Object.keys(REGISTRY).join(', ')}`);
    }
    const userBase = path.join(cfg.cryptoRoot, 'users', cfg.userDir, 'msp');
    return {
        ...cfg,
        keystoreDir: path.join(userBase, 'keystore'),
        signcertsDir: path.join(userBase, 'signcerts'),
        tlsCertPath: path.join(cfg.cryptoRoot, ...cfg.peer.tlsCertRel),
    };
}

function listAvailableIdentities() {
    return Object.entries(REGISTRY).map(([key, cfg]) => {
        const userBase = path.join(cfg.cryptoRoot, 'users', cfg.userDir, 'msp');
        const exists = fs.existsSync(path.join(userBase, 'signcerts'));
        return {
            key,
            label: cfg.label,
            mspId: cfg.mspId,
            role: cfg.role,
            available: exists,
            userDir: cfg.userDir,
        };
    });
}

module.exports = {
    TEST_NETWORK_ROOT,
    resolvePaths,
    listAvailableIdentities,
    knownKeys: Object.keys(REGISTRY),
};
