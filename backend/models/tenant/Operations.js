'use strict';

// Models for admissions, calendar, library, transport and fee receipts
const mongoose = require('mongoose');
const ObjectId = mongoose.Schema.Types.ObjectId;

// ─── ADMISSION ENQUIRY ─────────────────────────────────────────────────────────
const enquirySchema = new mongoose.Schema({
  enquiryNumber: { type: String, unique: true },
  studentName: { type: String, required: true, trim: true, maxlength: 100 },
  gender: { type: String, enum: ['male', 'female', 'other'] },
  dateOfBirth: { type: Date },
  classSought: { type: String, required: true, trim: true, maxlength: 50 },
  previousSchool: { type: String, trim: true, maxlength: 200 },
  guardianName: { type: String, required: true, trim: true, maxlength: 100 },
  relation: { type: String, enum: ['father', 'mother', 'guardian'], default: 'father' },
  mobile: { type: String, required: true, trim: true, match: [/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'] },
  email: { type: String, lowercase: true, trim: true, maxlength: 150 },
  address: { type: String, trim: true, maxlength: 300 },
  source: { type: String, enum: ['walk_in', 'phone', 'website', 'referral', 'advertisement', 'other'], default: 'walk_in' },
  status: { type: String, enum: ['new', 'contacted', 'visited', 'applied', 'admitted', 'closed'], default: 'new' },
  followUpDate: { type: Date },
  notes: [{ text: { type: String, required: true, maxlength: 1000 }, byName: String, at: { type: Date, default: Date.now } }],
  academicYear: { type: String },
  studentId: { type: ObjectId, ref: 'Student' },
  createdBy: { type: ObjectId }
}, { timestamps: true });
enquirySchema.index({ status: 1, createdAt: -1 });
enquirySchema.index({ mobile: 1 });

// ─── CALENDAR ──────────────────────────────────────────────────────────────────
const calendarSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  type: { type: String, enum: ['holiday', 'event', 'exam', 'meeting'], default: 'holiday' },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  description: { type: String, trim: true, maxlength: 500 },
  createdBy: { type: ObjectId }
}, { timestamps: true });
calendarSchema.index({ startDate: 1, endDate: 1 });

// ─── LIBRARY ───────────────────────────────────────────────────────────────────
const bookSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  author: { type: String, trim: true },
  isbn: { type: String, trim: true },
  accessionNumber: { type: String, unique: true },
  category: { type: String, trim: true, default: 'General' },
  publisher: { type: String, trim: true },
  shelf: { type: String, trim: true },
  price: { type: Number, min: 0, default: 0 },
  totalCopies: { type: Number, min: 1, default: 1 },
  availableCopies: { type: Number, min: 0, default: 1 },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });
bookSchema.index({ title: 1 });

const bookIssueSchema = new mongoose.Schema({
  bookId: { type: ObjectId, ref: 'Book', required: true },
  bookTitle: { type: String },
  accessionNumber: { type: String },
  borrowerType: { type: String, enum: ['student', 'teacher'], required: true },
  borrowerId: { type: ObjectId, required: true },
  borrowerName: { type: String },
  borrowerCode: { type: String },
  className: { type: String },
  issueDate: { type: Date, required: true },
  dueDate: { type: Date, required: true },
  returnDate: { type: Date },
  finePerDay: { type: Number, default: 0 },
  fine: { type: Number, default: 0 },
  finePaid: { type: Boolean, default: false },
  status: { type: String, enum: ['issued', 'returned', 'lost'], default: 'issued' },
  issuedBy: { type: ObjectId }
}, { timestamps: true });
bookIssueSchema.index({ status: 1, dueDate: 1 });
bookIssueSchema.index({ borrowerId: 1, status: 1 });

// ─── TRANSPORT ─────────────────────────────────────────────────────────────────
const transportRouteSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, unique: true },
  vehicleNumber: { type: String, trim: true, uppercase: true },
  driverName: { type: String, trim: true },
  driverMobile: { type: String, trim: true, match: [/^$|^[6-9]\d{9}$/, 'Enter a valid driver mobile number'] },
  capacity: { type: Number, min: 1, default: 40 },
  stops: [{
    name: { type: String, required: true, trim: true },
    pickupTime: { type: String },
    dropTime: { type: String },
    monthlyFee: { type: Number, min: 0, default: 0 }
  }],
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

// ─── FEE RECEIPT ───────────────────────────────────────────────────────────────
// One receipt can cover several fee records, like a real counter receipt.
const receiptSchema = new mongoose.Schema({
  receiptNumber: { type: String, required: true, unique: true },
  studentId: { type: ObjectId, ref: 'Student', required: true },
  studentName: { type: String },
  admissionNumber: { type: String },
  className: { type: String },
  section: { type: String },
  academicYear: { type: String },
  items: [{
    feePaymentId: { type: ObjectId, ref: 'FeePayment' },
    label: { type: String },
    amount: { type: Number },
    lateFee: { type: Number, default: 0 },
    balance: { type: Number }
  }],
  totalAmount: { type: Number, required: true },
  paymentMode: { type: String },
  transactionId: { type: String },
  chequeNumber: { type: String },
  bankName: { type: String },
  remarks: { type: String },
  paymentDate: { type: Date, default: Date.now },
  collectedBy: { type: ObjectId },
  collectedByName: { type: String },
  status: { type: String, enum: ['valid', 'cancelled'], default: 'valid' },
  cancelReason: { type: String },
  cancelledByName: { type: String },
  cancelledAt: { type: Date }
}, { timestamps: true });
receiptSchema.index({ paymentDate: -1 });
receiptSchema.index({ studentId: 1, paymentDate: -1 });

module.exports = {
  EnquiryModel: (c) => c.model('Enquiry', enquirySchema),
  CalendarModel: (c) => c.model('CalendarEvent', calendarSchema),
  BookModel: (c) => c.model('Book', bookSchema),
  BookIssueModel: (c) => c.model('BookIssue', bookIssueSchema),
  TransportRouteModel: (c) => c.model('TransportRoute', transportRouteSchema),
  ReceiptModel: (c) => c.model('Receipt', receiptSchema)
};
