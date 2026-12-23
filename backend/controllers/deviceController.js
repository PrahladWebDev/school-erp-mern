'use strict';

const crypto = require('crypto');
const AppError = require('../utils/AppError');
const School = require('../models/global/School');
const { getTenantConnection } = require('../config/database');
const getTenantModels = require('../models/tenant/index');
const { subscriptionState } = require('../utils/subscription');
const { markByCode } = require('../services/scanService');

const hashKey = (key) => crypto.createHash('sha256').update(String(key)).digest('hex');

// A new key replaces the old one. Only its hash is stored, so it is shown once.
const createKey = async (req, res, next) => {
  try {
    const key = `erp_${crypto.randomBytes(24).toString('hex')}`;
    await School.updateOne({ _id: req.user.schoolId }, { deviceKeyHash: hashKey(key) });
    res.status(201).json({ success: true, message: 'Machine key created', data: { key } });
  } catch (err) { next(err); }
};

const punch = async (req, res, next) => {
  try {
    const school = await School.findOne({ schoolCode: String(req.params.code).toUpperCase(), status: 'active' }).select('+dbUri +deviceKeyHash').lean();
    const given = Buffer.from(hashKey(req.headers['x-device-key'] || ''));
    const real = Buffer.from(school?.deviceKeyHash || hashKey(crypto.randomBytes(8)));
    if (!school || !crypto.timingSafeEqual(given, real)) return next(new AppError('Wrong machine key', 401));
    if (subscriptionState(school).locked) return next(new AppError('Subscription expired', 402));
    const tenantDb = getTenantModels(await getTenantConnection(school._id, school.dbUri));
    const data = await markByCode({ tenantDb, school, code: req.body.code, by: { id: null, name: 'Attendance machine', role: 'device' } });
    res.json({ success: true, data });
  } catch (err) { next(err); }
};

module.exports = { createKey, punch };
