'use strict';

// Encrypts the schools' Razorpay secrets before they are stored
const crypto = require('crypto');
const AppError = require('./AppError');

// Changing this value makes saved secrets unreadable: each school then enters its keys again
const key = () => {
  const base = process.env.PAYMENT_SECRET_KEY || process.env.JWT_SECRET;
  if (!base) throw new Error('PAYMENT_SECRET_KEY or JWT_SECRET is not set');
  return crypto.createHash('sha256').update(`payment-keys:${base}`).digest();
};

const seal = (text) => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map(b => b.toString('base64')).join('.');
};

const open = (sealed) => {
  try {
    const [iv, tag, data] = String(sealed).split('.').map(s => Buffer.from(s, 'base64'));
    const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString('utf8');
  } catch {
    throw new AppError('The saved Razorpay keys cannot be read. The school admin must enter them again in School Settings.', 409);
  }
};

module.exports = { seal, open };
