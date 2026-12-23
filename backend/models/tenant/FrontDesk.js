'use strict';

// Helpdesk, visitors, gate passes and the final (whole-year) report card
const mongoose = require('mongoose');
const ObjectId = mongoose.Schema.Types.ObjectId;
const mobile = { type: String, trim: true, match: [/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'] };

const ticketSchema = new mongoose.Schema({
  ticketNumber: { type: String, unique: true },
  category: { type: String, enum: ['academic', 'fees', 'transport', 'teacher', 'facility', 'safety', 'other'], default: 'other' },
  priority: { type: String, enum: ['normal', 'urgent'], default: 'normal' },
  subject: { type: String, required: true, trim: true, maxlength: 150 },
  description: { type: String, required: true, trim: true, maxlength: 2000 },
  studentId: { type: ObjectId, ref: 'Student' },
  studentName: { type: String },
  className: { type: String },
  raisedBy: { type: ObjectId, required: true },
  raisedByName: { type: String },
  raisedByRole: { type: String },
  status: { type: String, enum: ['open', 'in_progress', 'resolved', 'closed'], default: 'open' },
  messages: [{
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    byId: { type: ObjectId }, byName: String, byRole: String,
    internal: { type: Boolean, default: false }, // staff note, hidden from the family
    at: { type: Date, default: Date.now }
  }],
  resolvedAt: { type: Date },
  closedAt: { type: Date }
}, { timestamps: true });
ticketSchema.index({ status: 1, updatedAt: -1 });
ticketSchema.index({ raisedBy: 1, createdAt: -1 });

const visitorSchema = new mongoose.Schema({
  passNumber: { type: String, unique: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  mobile: { ...mobile, required: true },
  purpose: { type: String, enum: ['meeting', 'admission', 'fees', 'delivery', 'vendor', 'interview', 'other'], default: 'meeting' },
  toMeet: { type: String, trim: true, maxlength: 100 },
  people: { type: Number, min: 1, max: 50, default: 1 },
  vehicleNumber: { type: String, trim: true, uppercase: true, maxlength: 20 },
  remarks: { type: String, trim: true, maxlength: 300 },
  checkIn: { type: Date, default: Date.now },
  checkOut: { type: Date },
  createdBy: { type: ObjectId },
  createdByName: { type: String }
}, { timestamps: true });
visitorSchema.index({ checkIn: -1 });

const gatePassSchema = new mongoose.Schema({
  passNumber: { type: String, unique: true },
  studentId: { type: ObjectId, ref: 'Student', required: true },
  studentName: { type: String },
  admissionNumber: { type: String },
  className: { type: String },
  reason: { type: String, required: true, trim: true, maxlength: 300 },
  pickupName: { type: String, required: true, trim: true, maxlength: 100 },
  pickupRelation: { type: String, trim: true, maxlength: 50 },
  pickupMobile: mobile,
  otpHash: { type: String, select: false },
  otpExpires: { type: Date },
  otpAttempts: { type: Number, default: 0 },
  status: { type: String, enum: ['waiting', 'left', 'cancelled'], default: 'waiting' },
  verifiedBy: { type: String, enum: ['otp', 'admin'] },
  overrideReason: { type: String, trim: true },
  leftAt: { type: Date },
  createdBy: { type: ObjectId },
  createdByName: { type: String }
}, { timestamps: true });
gatePassSchema.index({ createdAt: -1 });

// How a class's exams combine into the final report card
const finalReportSchema = new mongoose.Schema({
  classId: { type: ObjectId, ref: 'Class', required: true },
  academicYear: { type: String, required: true },
  components: [{ _id: false, examId: { type: ObjectId, ref: 'Exam', required: true }, weight: { type: Number, min: 1, max: 100, required: true } }],
  areas: { type: [String], default: ['Work Education', 'Art Education', 'Health & Physical Education', 'Discipline'] },
  isPublished: { type: Boolean, default: false },
  publishedAt: { type: Date }
}, { timestamps: true });
finalReportSchema.index({ classId: 1, academicYear: 1 }, { unique: true });

const coScholasticSchema = new mongoose.Schema({
  studentId: { type: ObjectId, ref: 'Student', required: true },
  classId: { type: ObjectId, ref: 'Class', required: true },
  academicYear: { type: String, required: true },
  grades: [{ _id: false, area: { type: String, required: true }, grade: { type: String, enum: ['A', 'B', 'C', 'D', 'E'], required: true } }],
  remarks: { type: String, trim: true, maxlength: 300 },
  enteredByName: { type: String }
}, { timestamps: true });
coScholasticSchema.index({ studentId: 1, classId: 1, academicYear: 1 }, { unique: true });

module.exports = {
  TicketModel: (c) => c.model('Ticket', ticketSchema),
  VisitorModel: (c) => c.model('Visitor', visitorSchema),
  GatePassModel: (c) => c.model('GatePass', gatePassSchema),
  FinalReportModel: (c) => c.model('FinalReport', finalReportSchema),
  CoScholasticModel: (c) => c.model('CoScholastic', coScholasticSchema)
};
