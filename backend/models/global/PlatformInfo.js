'use strict';

const mongoose = require('mongoose');

// The business that runs this ERP. Shown on the contact and policy pages, and to
// schools that pay for their plan. Edited in Super Admin → Billing → Your Details.
const FIELDS = ['businessName', 'contactEmail', 'contactPhone', 'address', 'upiId', 'upiName'];
const schema = new mongoose.Schema({
  _id: { type: String, default: 'main' },
  ...Object.fromEntries(FIELDS.map(f => [f, { type: String, trim: true, maxlength: 300, default: '' }]))
}, { timestamps: true });

schema.statics.FIELDS = FIELDS;
schema.statics.read = async function () {
  const doc = await this.findById('main').lean();
  return Object.fromEntries(FIELDS.map(f => [f, doc?.[f] || '']));
};

module.exports = mongoose.model('PlatformInfo', schema);
