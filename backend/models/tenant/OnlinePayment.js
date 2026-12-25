'use strict';

const mongoose = require('mongoose');
const { ObjectId } = mongoose.Schema.Types;

/**
 * One attempt by a parent or student to pay fees online.
 *   created    → QR shown or Razorpay order made, nothing received yet
 *   pending    → UPI only: the parent entered a UTR, the office must check the bank
 *   processing → being written to the fee records right now
 *   paid       → receipt made
 *   rejected   → the office did not find the money (or returned it)
 *   review     → Razorpay took the money, but the fee could not be updated
 */
const onlinePaymentSchema = new mongoose.Schema({
  reference: { type: String, required: true, unique: true }, // e.g. OP26000012
  method: { type: String, enum: ['upi', 'razorpay'], required: true },
  status: { type: String, enum: ['created', 'pending', 'processing', 'paid', 'rejected', 'review'], default: 'created' },
  studentId: { type: ObjectId, ref: 'Student', required: true },
  studentName: { type: String },
  admissionNumber: { type: String },
  className: { type: String },
  section: { type: String },
  // Fixed when the payment starts, so a late fee added at midnight cannot change what was paid
  items: [{ _id: false, feePaymentId: { type: ObjectId, required: true }, label: { type: String }, amount: { type: Number }, lateFee: { type: Number, default: 0 } }],
  amount: { type: Number, required: true },
  utr: { type: String },
  activeUtr: { type: String }, // same as utr until rejected; unique, so one UTR pays once
  orderId: { type: String },
  paymentId: { type: String },
  keyId: { type: String },
  receiptNumber: { type: String },
  note: { type: String }, // why it was rejected or needs review
  submittedBy: { type: ObjectId },
  submittedByName: { type: String },
  submittedAt: { type: Date },
  reviewedByName: { type: String },
  reviewedAt: { type: Date },
  processingAt: { type: Date }
}, { timestamps: true });

onlinePaymentSchema.index({ activeUtr: 1 }, { unique: true, sparse: true });
onlinePaymentSchema.index({ orderId: 1 }, { unique: true, sparse: true });
onlinePaymentSchema.index({ studentId: 1, createdAt: -1 });
onlinePaymentSchema.index({ status: 1, createdAt: -1 });
// QR codes that were opened but never paid are cleared after 7 days
onlinePaymentSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 7 * 86400, partialFilterExpression: { method: 'upi', status: 'created' } });

module.exports = (conn) => conn.model('OnlinePayment', onlinePaymentSchema);
