'use strict';

const crypto = require('crypto');

// Safe text for building a RegExp from user input
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const searchRegex = (s) => ({ $regex: escapeRegex(String(s).trim()), $options: 'i' });

// Copy only the allowed keys out of a request body
const pick = (obj, keys) => {
  const out = {};
  keys.forEach(k => { if (obj && obj[k] !== undefined) out[k] = obj[k]; });
  return out;
};

const paginate = (query, maxLimit = 500, defaultLimit = 20) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
};
const pageInfo = (total, page, limit) => ({ total, page, limit, pages: Math.ceil(total / limit) });

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

// Random, readable password such as Student-K7QM-4XTP (no 0/O/1/I)
const genPassword = (prefix) => {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const block = () => Array.from({ length: 4 }, () => chars[crypto.randomInt(chars.length)]).join('');
  return `${prefix}-${block()}-${block()}`;
};

const fullName = (p) => `${p?.firstName || ''} ${p?.lastName || ''}`.trim();

module.exports = { escapeRegex, searchRegex, pick, paginate, pageInfo, round2, genPassword, fullName };
