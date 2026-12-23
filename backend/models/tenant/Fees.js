'use strict';

const mongoose = require('mongoose');
const { todayKey } = require('../../utils/dates');

// ─── FEE STRUCTURE ─────────────────────────────────────────────────────────────
const feeStructureSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  academicYear: { type: String, required: true },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
  className: { type: String },
  applicableTo: {
    type: String,
    enum: ['all', 'class', 'section'],
    default: 'all'
  },
  feeItems: [{
    feeType: {
      type: String,
      enum: [
        'tuition_fee', 'admission_fee', 'exam_fee', 'sports_fee',
        'library_fee', 'lab_fee', 'transport_fee', 'hostel_fee',
        'computer_fee', 'activity_fee', 'other'
      ],
      required: true
    },
    label: { type: String, required: true },
    amount: { type: Number, required: true },
    frequency: {
      type: String,
      enum: ['one_time', 'monthly', 'quarterly', 'yearly'],
      default: 'yearly'
    },
    dueDate: { type: Date },
    isOptional: { type: Boolean, default: false }
  }],
  totalAmount: { type: Number },
  isActive: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId },
  createdByName: { type: String },
  createdByRole: { type: String }
}, { timestamps: true });

// Total for the full year (monthly = 12 instalments, quarterly = 4)
const TIMES = { one_time: 1, yearly: 1, quarterly: 4, monthly: 12 };
feeStructureSchema.pre('save', function (next) {
  this.totalAmount = this.feeItems.reduce((sum, item) => sum + item.amount * (TIMES[item.frequency] || 1), 0);
  next();
});

// ─── FEE PAYMENT ──────────────────────────────────────────────────────────────
const paymentHistorySchema = new mongoose.Schema({
  amount: { type: Number, required: true },
  paymentDate: { type: Date, default: Date.now },
  paymentMode: {
    type: String,
    enum: ['cash', 'cheque', 'online', 'upi', 'bank_transfer', 'dd'],
    required: true
  },
  transactionId: { type: String, trim: true },
  chequeNumber: { type: String },
  bankName: { type: String },
  receiptNumber: { type: String },
  collectedBy: { type: mongoose.Schema.Types.ObjectId },
  remarks: { type: String },
  isRefund: { type: Boolean, default: false },
  isCancelled: { type: Boolean, default: false } // receipt was cancelled
}, { _id: true });

const feePaymentSchema = new mongoose.Schema({
  studentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Student',
    required: true
  },
  studentName: { type: String },
  admissionNumber: { type: String },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
  className: { type: String },
  section: { type: String },
  academicYear: { type: String, required: true },
  feeStructureId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeeStructure' },
  feeType: { type: String },
  feeLabel: { type: String },
  period: { type: String }, // instalment, e.g. 'Apr 2026'
  totalAmount: { type: Number, required: true },
  paidAmount: { type: Number, default: 0 },
  dueAmount: { type: Number },
  discount: { type: Number, default: 0 },
  discountReason: { type: String },
  scholarship: { type: Number, default: 0 },
  lateFee: { type: Number, default: 0 },
  dueDate: { type: Date },
  paymentHistory: [paymentHistorySchema],
  status: {
    type: String,
    enum: ['pending', 'partial', 'paid', 'overdue', 'waived'],
    default: 'pending'
  },
  remarks: { type: String },
  createdBy: { type: mongoose.Schema.Types.ObjectId }
}, {
  timestamps: true,
  optimisticConcurrency: true, // two cashiers cannot overwrite each other
  toJSON: { virtuals: true }
});

// Auto-calc paid, due and status
feePaymentSchema.pre('save', function (next) {
  const paise = (n) => Math.round((n || 0) * 100);
  const paid = this.paymentHistory
    .filter(p => !p.isCancelled)
    .reduce((sum, p) => sum + (p.isRefund ? -paise(p.amount) : paise(p.amount)), 0);
  const payable = paise(this.totalAmount) + paise(this.lateFee) - paise(this.discount) - paise(this.scholarship);
  this.paidAmount = Math.max(0, paid) / 100;
  this.dueAmount = Math.max(0, payable - Math.max(0, paid)) / 100;

  if (this.dueAmount === 0) this.status = this.paidAmount > 0 ? 'paid' : 'waived';
  // The due date itself is still on time; overdue starts the next day
  else if (this.dueDate && this.dueDate < todayKey()) this.status = 'overdue';
  else this.status = this.paidAmount > 0 ? 'partial' : 'pending';
  next();
});

feePaymentSchema.index({ studentId: 1, academicYear: 1 });
feePaymentSchema.index({ status: 1, academicYear: 1 });
feePaymentSchema.index({ classId: 1, academicYear: 1 });

feePaymentSchema.index({ 'paymentHistory.receiptNumber': 1 });
feePaymentSchema.index({ feeStructureId: 1, studentId: 1 });

module.exports = {
  FeeStructureModel: (conn) => conn.model('FeeStructure', feeStructureSchema),
  FeePaymentModel: (conn) => conn.model('FeePayment', feePaymentSchema)
};
