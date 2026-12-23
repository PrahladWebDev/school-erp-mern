'use strict';

/**
 * Pictures and files kept on this server.
 *   /media/demo/...   pictures that come with the project (assets/demo)
 *   /media/files/...  uploads, when no Cloudinary account is set in .env
 * The database stores the short /media/... address; the app adds the server
 * name in front of it. Uploads live in backend/uploads, which git ignores, so
 * a deploy never removes them.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');

const DEMO = path.join(__dirname, '../assets/demo');
const FILES = path.join(__dirname, '../uploads');
const EXT = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf',
  'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx'
};

// Cloudinary is used only when real keys are set, not the ones from .env.example
const hasCloudinary = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']
  .every(k => (process.env[k] || '').length > 3 && !/your|xxx/i.test(process.env[k]));

const router = express.Router();
const options = { maxAge: '30d', index: false, setHeaders: res => res.set({ 'Cross-Origin-Resource-Policy': 'cross-origin', 'X-Content-Type-Options': 'nosniff' }) };
router.use('/demo', express.static(DEMO, options));
router.use('/files', express.static(FILES, options));
router.use((req, res) => res.status(404).end());

// A multer storage engine that saves on disk and answers like Cloudinary's does
const localStorage = (folder) => ({
  _handleFile(req, file, cb) {
    const ext = EXT[file.mimetype];
    if (!ext) return cb(new Error('This file type cannot be uploaded'));
    const owner = String(req.schoolId || req.user?.schoolId || 'platform').replace(/[^a-f\d]/gi, '') || 'platform';
    const name = `${owner}/${folder}/${crypto.randomBytes(16).toString('hex')}.${ext}`; // cannot be guessed
    const full = path.join(FILES, name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    const out = fs.createWriteStream(full);
    file.stream.pipe(out);
    out.on('error', cb);
    out.on('finish', () => cb(null, { path: `/media/files/${name}`, filename: `local:${name}`, size: out.bytesWritten }));
  },
  _removeFile(req, file, cb) { file.filename ? removeLocal(file.filename).then(() => cb(null), cb) : cb(null); }
});

const isLocal = (publicId) => String(publicId).startsWith('local:');
const removeLocal = async (publicId) => {
  const full = path.resolve(FILES, String(publicId).slice(6));
  if (full.startsWith(FILES + path.sep)) await fs.promises.unlink(full).catch(() => {});
};

// For PDFs: the file behind a /media/... address, or null
const readMedia = async (url) => {
  const [, kind, name] = String(url).match(/^\/media\/(demo|files)\/(.+)$/) || [];
  if (!kind) return null;
  const root = kind === 'demo' ? DEMO : FILES;
  const full = path.resolve(root, name);
  return full.startsWith(root + path.sep) ? fs.promises.readFile(full).catch(() => null) : null;
};

module.exports = { router, hasCloudinary, localStorage, isLocal, removeLocal, readMedia };
