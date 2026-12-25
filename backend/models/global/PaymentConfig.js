'use strict';

const mongoose = require('mongoose');

/**
 * How each school takes fees online. Kept apart from School, so the Razorpay
 * secrets can never slip out with a school's normal details.
 * The two *Enc fields are encrypted (utils/secretBox.js).
 */
const paymentConfigSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, unique: true },
  upiEnabled: { type: Boolean, default: false },
  upiId: { type: String, trim: true, default: '' },
  upiName: { type: String, trim: true, default: '' },
  razorpayEnabled: { type: Boolean, default: false },
  razorpayKeyId: { type: String, trim: true, default: '' },
  razorpaySecretEnc: { type: String, select: false },
  webhookSecretEnc: { type: String, select: false }
}, { timestamps: true });

module.exports = mongoose.model('PaymentConfig', paymentConfigSchema);
