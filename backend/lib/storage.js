const fs = require('node:fs');
const path = require('node:path');

const DATA_FILE = path.join(__dirname, '..', 'data', 'offchain.json');

function ensureDataFile() {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(DATA_FILE)) {
        fs.writeFileSync(DATA_FILE, JSON.stringify({ owners: {}, images: {} }, null, 2));
    }
}

function load() {
    ensureDataFile();
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    try {
        return JSON.parse(raw);
    } catch {
        return { owners: {}, images: {} };
    }
}

function save(state) {
    ensureDataFile();
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2));
}

function recordImage(artifactId, info) {
    const state = load();
    state.images[artifactId] = { ...info, recordedAt: new Date().toISOString() };
    save(state);
}

function getImage(artifactId) {
    return load().images[artifactId] || null;
}

function recordOwner(ownerId, profile) {
    if (!ownerId) return;
    const state = load();
    state.owners[ownerId] = { ...(state.owners[ownerId] || {}), ...profile, updatedAt: new Date().toISOString() };
    save(state);
}

function getOwner(ownerId) {
    return load().owners[ownerId] || null;
}

function listOwners() {
    return load().owners;
}

module.exports = {
    recordImage,
    getImage,
    recordOwner,
    getOwner,
    listOwners,
};
