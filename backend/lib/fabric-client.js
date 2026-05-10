const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const grpc = require('@grpc/grpc-js');
const { connect, hash, signers } = require('@hyperledger/fabric-gateway');

const { resolvePaths } = require('./identities');

const CHANNEL_NAME = process.env.CHANNEL_NAME || 'mychannel';
const CHAINCODE_NAME = process.env.CHAINCODE_NAME || 'vintana';

const utf8 = new TextDecoder();
const cache = new Map();

async function readFirstFile(dir) {
    const files = await fs.readdir(dir);
    if (!files.length) throw new Error(`нет файлов в директории ${dir}`);
    return path.join(dir, files[0]);
}

async function buildClient(paths) {
    const tlsRootCert = await fs.readFile(paths.tlsCertPath);
    const credentials = grpc.credentials.createSsl(tlsRootCert);
    return new grpc.Client(paths.peer.endpoint, credentials, {
        'grpc.ssl_target_name_override': paths.peer.host,
    });
}

async function buildIdentity(paths) {
    const certPath = await readFirstFile(paths.signcertsDir);
    const credentials = await fs.readFile(certPath);
    return { mspId: paths.mspId, credentials };
}

async function buildSigner(paths) {
    const keyPath = await readFirstFile(paths.keystoreDir);
    const privateKeyPem = await fs.readFile(keyPath);
    const privateKey = crypto.createPrivateKey(privateKeyPem);
    return signers.newPrivateKeySigner(privateKey);
}

async function getGateway(identityKey) {
    if (cache.has(identityKey)) return cache.get(identityKey);
    const paths = resolvePaths(identityKey);
    const client = await buildClient(paths);
    const gateway = connect({
        client,
        identity: await buildIdentity(paths),
        signer: await buildSigner(paths),
        hash: hash.sha256,
        evaluateOptions: () => ({ deadline: Date.now() + 10_000 }),
        endorseOptions: () => ({ deadline: Date.now() + 20_000 }),
        submitOptions: () => ({ deadline: Date.now() + 10_000 }),
        commitStatusOptions: () => ({ deadline: Date.now() + 60_000 }),
    });
    const network = gateway.getNetwork(CHANNEL_NAME);
    const contract = network.getContract(CHAINCODE_NAME);
    const handle = { gateway, client, contract, identityKey, mspId: paths.mspId };
    cache.set(identityKey, handle);
    return handle;
}

function decode(bytes) {
    if (!bytes || !bytes.length) return null;
    return utf8.decode(bytes);
}

function decodeJson(bytes) {
    const txt = decode(bytes);
    if (txt === null || txt === '') return null;
    try {
        return JSON.parse(txt);
    } catch {
        return txt;
    }
}

async function evaluate(identityKey, fnName, ...args) {
    const { contract } = await getGateway(identityKey);
    const bytes = await contract.evaluateTransaction(fnName, ...args.map(String));
    return decodeJson(bytes);
}

async function submit(identityKey, fnName, ...args) {
    const { contract } = await getGateway(identityKey);
    const bytes = await contract.submitTransaction(fnName, ...args.map(String));
    return decodeJson(bytes);
}

async function shutdown() {
    for (const { gateway, client } of cache.values()) {
        try { gateway.close(); } catch {}
        try { client.close(); } catch {}
    }
    cache.clear();
}

module.exports = {
    CHANNEL_NAME,
    CHAINCODE_NAME,
    getGateway,
    evaluate,
    submit,
    shutdown,
};
