'use strict';

/**
 * Full copy of every school's data as files, and the way back.
 *   node utils/backup.js                    make a backup
 *   node utils/backup.js restore <folder>   put a backup back (replaces current data)
 * Saved outside the project, in ~/schoolerp-backups (or BACKUP_DIR), because
 * every deploy cleans the project folder.
 */
require('dotenv').config();
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const readline = require('readline');
const { once } = require('events');
const { pipeline } = require('stream/promises');
const mongoose = require('mongoose');
const { EJSON } = mongoose.mongo.BSON;

const ROOT = process.env.BACKUP_DIR || path.join(os.homedir(), 'schoolerp-backups');
const opts = { family: 4, serverSelectionTimeoutMS: 10000 };

const dumpDb = async (db, dir) => {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const counts = {};
  for (const { name, type } of await db.listCollections().toArray()) {
    if (type === 'view' || name.startsWith('system.')) continue;
    const gz = zlib.createGzip();
    const file = pipeline(gz, fs.createWriteStream(path.join(dir, `${name}.jsonl.gz`), { mode: 0o600 }));
    let n = 0;
    for await (const doc of db.collection(name).find({})) {
      if (!gz.write(`${EJSON.stringify(doc, { relaxed: false })}\n`)) await once(gz, 'drain');
      n++;
    }
    gz.end();
    await file;
    if (n < await db.collection(name).countDocuments()) throw new Error(`Backup of ${db.databaseName}.${name} is incomplete`);
    counts[name] = n;
  }
  return counts;
};

// Needs the global connection to be open. Returns the folder.
const backupAll = async () => {
  const dir = path.join(ROOT, new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'));
  const manifest = { at: new Date(), databases: [] };
  const global = mongoose.connection.db;
  manifest.global = await dumpDb(global, path.join(dir, 'global'));
  for (const s of await global.collection('schools').find({}).toArray()) {
    const conn = await mongoose.createConnection(s.dbUri, opts).asPromise();
    try {
      const name = conn.db.databaseName;
      manifest.databases.push({ name, school: s.name, counts: await dumpDb(conn.db, path.join(dir, name)) });
    } finally { await conn.close(); }
  }
  // Written last: a folder without it is not a finished backup
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  return dir;
};

const loadDb = async (db, dir) => {
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.jsonl.gz'))) {
    const col = db.collection(file.replace('.jsonl.gz', ''));
    await col.deleteMany({});
    let batch = [];
    const flush = async () => { if (batch.length) await col.insertMany(batch); batch = []; };
    for await (const line of readline.createInterface({ input: fs.createReadStream(path.join(dir, file)).pipe(zlib.createGunzip()) })) {
      batch.push(EJSON.parse(line, { relaxed: false }));
      if (batch.length === 500) await flush();
    }
    await flush();
  }
};

const restore = async (dir) => {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const { buildTenantDbUri } = require('../config/database');
  for (const { name } of manifest.databases) {
    const conn = await mongoose.createConnection(buildTenantDbUri(name), opts).asPromise();
    try { await loadDb(conn.db, path.join(dir, name)); } finally { await conn.close(); }
  }
  await loadDb(mongoose.connection.db, path.join(dir, 'global'));
};

if (require.main === module) {
  (async () => {
    await mongoose.connect(process.env.MONGO_GLOBAL_URI, opts);
    if (process.argv[2] === 'restore') {
      if (!process.argv[3]) throw new Error('Give the backup folder: node utils/backup.js restore <folder>');
      await restore(path.resolve(process.argv[3]));
      console.log('✅ Backup restored. Restart the server now.');
    } else console.log(`✅ Backup saved in ${await backupAll()}`);
    process.exit(0);
  })().catch(err => { console.error('❌', err.message); process.exit(1); });
}

module.exports = { backupAll };
