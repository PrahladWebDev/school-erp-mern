'use strict';

const mongoose = require('mongoose');

// ─── PLANS — one per planName used in School.subscription ─────────────────────
const planSchema = new mongoose.Schema({
  _id: { type: String, enum: ['free', 'basic', 'standard', 'premium', 'enterprise'] },
  name: { type: String, required: true, trim: true },
  monthlyPrice: { type: Number, min: 0, default: 0 },
  yearlyPrice: { type: Number, min: 0, default: 0 },
  maxStudents: { type: Number, min: 1, required: true },
  maxTeachers: { type: Number, min: 1, required: true },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

const DEFAULT_PLANS = [
  { _id: 'free', name: 'Free', monthlyPrice: 0, yearlyPrice: 0, maxStudents: 50, maxTeachers: 5 },
  { _id: 'basic', name: 'Basic', monthlyPrice: 999, yearlyPrice: 9990, maxStudents: 500, maxTeachers: 50 },
  { _id: 'standard', name: 'Standard', monthlyPrice: 1999, yearlyPrice: 19990, maxStudents: 1000, maxTeachers: 100 },
  { _id: 'premium', name: 'Premium', monthlyPrice: 3999, yearlyPrice: 39990, maxStudents: 3000, maxTeachers: 300 },
  { _id: 'enterprise', name: 'Enterprise', monthlyPrice: 7999, yearlyPrice: 79990, maxStudents: 10000, maxTeachers: 1000 }
];
planSchema.statics.all = async function () {
  await this.bulkWrite(DEFAULT_PLANS.map(({ _id, ...p }) => ({
    updateOne: { filter: { _id }, update: { $setOnInsert: p }, upsert: true }
  })));
  return this.find().sort({ yearlyPrice: 1 }).lean();
};

// ─── SUBSCRIPTION PAYMENTS ────────────────────────────────────────────────────
const invoiceSchema = new mongoose.Schema({
  invoiceNumber: { type: String, unique: true },
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
  schoolName: { type: String },
  plan: { type: String, required: true },
  planName: { type: String },
  cycle: { type: String, enum: ['monthly', 'yearly'], required: true },
  amount: { type: Number, min: 0, required: true },
  periodStart: { type: Date, required: true },
  periodEnd: { type: Date, required: true },
  paymentMode: { type: String, enum: ['cash', 'upi', 'bank_transfer', 'cheque', 'online', 'free'], required: true },
  reference: { type: String, trim: true },
  recordedBy: { type: mongoose.Schema.Types.ObjectId }
}, { timestamps: true });
invoiceSchema.index({ schoolId: 1, createdAt: -1 });

module.exports = {
  Plan: mongoose.model('Plan', planSchema),
  SubscriptionInvoice: mongoose.model('SubscriptionInvoice', invoiceSchema)
};
