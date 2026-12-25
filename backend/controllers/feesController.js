'use strict';

const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const pdfService = require('../services/pdfService');
const { notify, resolveStudentRecipients } = require('../services/notificationService');
const {
  buildInstalments, spreadDiscount, studentFields, refreshOverdue, suggestLateFee, nextReceiptNumber
} = require('../services/feeService');
const { assertStudentAccess } = require('../utils/access');
const { searchRegex, pick, paginate, pageInfo, round2 } = require('../utils/helpers');
const { istMomentRange, dayKey, dayString, todayKey } = require('../utils/dates');

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const oid = (id) => {
  if (!mongoose.isValidObjectId(id)) throw new AppError('Invalid id', 400);
  return new mongoose.Types.ObjectId(String(id));
};
const OPEN = ['pending', 'partial', 'overdue'];

// ─── FEE STRUCTURE ─────────────────────────────────────────────────────────────
const createFeeStructure = async (req, res, next) => {
  try {
    const { FeeStructure, Class } = req.tenantDb;
    const body = pick(req.body, ['name', 'academicYear', 'classId', 'applicableTo', 'feeItems']);
    if (!body.name?.trim()) return next(new AppError('Fee structure name is required', 400));
    if (!Array.isArray(body.feeItems) || !body.feeItems.length) return next(new AppError('Add at least one fee item', 400));
    if (body.feeItems.some(i => !(Number(i.amount) > 0) || !i.label?.trim())) {
      return next(new AppError('Every fee item needs a label and an amount', 400));
    }
    if (body.applicableTo === 'class') {
      const cls = body.classId && await Class.findById(body.classId).lean();
      if (!cls) return next(new AppError('Select the class for this fee structure', 400));
      body.className = cls.name;
    } else delete body.classId;

    const structure = await FeeStructure.create({
      ...body,
      academicYear: body.academicYear || req.school.currentAcademicYear,
      createdBy: req.user._id, createdByName: req.user.name || 'Admin', createdByRole: req.user.role
    });
    res.status(201).json({ success: true, message: 'Fee structure created', data: { structure } });
  } catch (err) { next(err); }
};

const getAllFeeStructures = async (req, res, next) => {
  try {
    const { FeeStructure } = req.tenantDb;
    const { academicYear, classId, isActive } = req.query;
    const filter = {};
    if (academicYear) filter.academicYear = academicYear;
    if (classId) filter.$or = [{ classId }, { applicableTo: 'all' }];
    if (isActive !== undefined) filter.isActive = isActive === 'true';
    const structures = await FeeStructure.find(filter).populate('classId', 'name').sort({ createdAt: -1 }).lean();
    res.json({ success: true, data: { structures } });
  } catch (err) { next(err); }
};

const updateFeeStructure = async (req, res, next) => {
  try {
    const { FeeStructure, FeePayment } = req.tenantDb;
    const structure = await FeeStructure.findById(req.params.id);
    if (!structure) return next(new AppError('Fee structure not found', 404));
    if (req.body.feeItems && await FeePayment.exists({ feeStructureId: structure._id })) {
      return next(new AppError('Already assigned to students, so amounts cannot change. Create a new structure instead.', 400));
    }
    structure.set(pick(req.body, ['name', 'isActive', 'feeItems']));
    await structure.save();
    res.json({ success: true, message: 'Fee structure updated', data: { structure } });
  } catch (err) { next(err); }
};

const deleteFeeStructure = async (req, res, next) => {
  try {
    const { FeeStructure, FeePayment } = req.tenantDb;
    if (await FeePayment.exists({ feeStructureId: req.params.id })) {
      return next(new AppError('Already assigned to students. Mark it inactive instead.', 400));
    }
    const gone = await FeeStructure.findByIdAndDelete(req.params.id);
    if (!gone) return next(new AppError('Fee structure not found', 404));
    res.json({ success: true, message: 'Fee structure deleted' });
  } catch (err) { next(err); }
};

// ─── ASSIGN (one student, or a whole class/section) ────────────────────────────
const assignFeeToStudent = async (req, res, next) => {
  try {
    const { FeePayment, FeeStructure, Student } = req.tenantDb;
    const { studentId, classId, section, feeStructureId, discount = 0, discountReason, dueDate } = req.body;

    const structure = await FeeStructure.findById(feeStructureId).lean();
    if (!structure) return next(new AppError('Fee structure not found', 404));
    if (!structure.isActive) return next(new AppError('This fee structure is inactive', 400));

    const filter = studentId ? { _id: studentId } : { class: classId, status: 'active', ...(section && { section: section.toUpperCase() }) };
    const students = await Student.find(filter).populate('class', 'name').lean();
    if (!students.length) return next(new AppError(studentId ? 'Student not found' : 'No active students in this class', 404));
    if (structure.applicableTo === 'class' && students.some(s => String(s.class?._id) !== String(structure.classId))) {
      return next(new AppError(`"${structure.name}" is only for ${structure.className || 'another class'}`, 400));
    }

    const already = new Set((await FeePayment.distinct('studentId', {
      feeStructureId, studentId: { $in: students.map(s => s._id) }
    })).map(String));
    const todo = students.filter(s => !already.has(String(s._id)));
    if (!todo.length) {
      return next(new AppError(studentId ? 'This fee is already assigned to the student' : 'This fee is already assigned to every student in the class', 409));
    }

    const docs = [];
    for (const s of todo) {
      let rows = structure.feeItems.flatMap(item => buildInstalments({
        item, academicYear: structure.academicYear,
        startMonth: req.school.academicStartMonth, dueDay: req.school.feeSettings?.dueDay,
        dueDate: dueDate ? dayKey(dueDate) : undefined, joinedOn: s.admissionDate
      }).map(r => ({ ...r, feeType: item.feeType })));
      const total = rows.reduce((t, r) => t + r.amount, 0);
      if (discount > total) return next(new AppError(`Discount is more than the fee (${inr(total)})`, 400));
      rows = spreadDiscount(rows, discount);
      rows.forEach(r => docs.push(new FeePayment({
        ...studentFields(s),
        academicYear: structure.academicYear, feeStructureId,
        feeType: r.feeType, feeLabel: r.label, period: r.period,
        totalAmount: r.amount, discount: r.discount, discountReason,
        dueDate: r.dueDate, createdBy: req.user._id
      })));
    }
    // insertMany skips the save hook, so save in groups to get due and status right
    for (let i = 0; i < docs.length; i += 100) await Promise.all(docs.slice(i, i + 100).map(d => d.save()));

    const recipientIds = await resolveStudentRecipients(req.tenantDb, todo.map(s => s._id), { students: true, guardians: true });
    await notify(req.tenantDb, {
      title: 'New Fee Added', message: `${structure.name} (${structure.academicYear}) has been added to your fee account.`,
      type: 'fees', recipientIds, relatedId: structure._id,
      createdBy: req.user._id, createdByName: req.user.name, schoolId: req.schoolId
    });

    res.status(201).json({
      success: true,
      message: `Fee assigned to ${todo.length} student(s)${already.size ? `, ${already.size} already had it` : ''}`,
      data: { students: todo.length, skipped: already.size, records: docs.length, ...(studentId && { payments: docs }) }
    });
  } catch (err) { next(err); }
};

// ─── COLLECT ───────────────────────────────────────────────────────────────────
const collect = async (req, studentId, items, details) => {
  const { FeePayment, Receipt } = req.tenantDb;
  const records = await FeePayment.find({ _id: { $in: items.map(i => i.feePaymentId) }, studentId });
  if (records.length !== items.length) throw new AppError('Fee record not found for this student', 404);
  const byId = new Map(records.map(r => [String(r._id), r]));

  // Check everything before saving anything
  for (const item of items) {
    const r = byId.get(String(item.feePaymentId));
    const due = round2(r.dueAmount + (item.lateFee || 0));
    if (item.amount > due) throw new AppError(`${r.feeLabel}: amount is more than the due ${inr(due)}`, 400);
  }
  if (details.paymentMode !== 'cash' && details.transactionId &&
      await Receipt.exists({ transactionId: details.transactionId, status: 'valid', paymentMode: { $ne: 'cash' } })) {
    throw new AppError(`Transaction ID ${details.transactionId} was already used on another receipt`, 409);
  }

  const receiptNumber = await nextReceiptNumber(req.tenantDb);
  const now = new Date();
  const saved = [];
  let receipt;
  try {
    for (const item of items) {
      const r = byId.get(String(item.feePaymentId));
      if (item.lateFee) r.lateFee = round2((r.lateFee || 0) + item.lateFee);
      r.paymentHistory.push({ amount: item.amount, ...details, receiptNumber, collectedBy: req.user._id, paymentDate: now });
      await r.save();
      saved.push({ r, lateFee: item.lateFee || 0 });
    }
    const first = records[0];
    receipt = await Receipt.create({
      receiptNumber, studentId,
      ...pick(first, ['studentName', 'admissionNumber', 'className', 'section', 'academicYear']),
      items: items.map(i => {
        const r = byId.get(String(i.feePaymentId));
        return { feePaymentId: r._id, label: r.feeLabel, amount: i.amount, lateFee: i.lateFee || 0, balance: r.dueAmount };
      }),
      totalAmount: round2(items.reduce((s, i) => s + i.amount, 0)),
      ...details, paymentDate: now, collectedBy: req.user._id, collectedByName: req.user.name
    });
  } catch (err) {
    // All or nothing: undo the records already saved for this receipt
    for (const { r, lateFee } of saved) {
      const fresh = await FeePayment.findById(r._id);
      fresh.paymentHistory = fresh.paymentHistory.filter(p => p.receiptNumber !== receiptNumber);
      fresh.lateFee = round2((fresh.lateFee || 0) - lateFee);
      await fresh.save();
    }
    throw err;
  }

  const balance = records.reduce((s, r) => s + r.dueAmount, 0);
  const recipientIds = await resolveStudentRecipients(req.tenantDb, [studentId], { students: true, guardians: true });
  await notify(req.tenantDb, {
    title: 'Fee Payment Received',
    message: `Payment of ${inr(receipt.totalAmount)} received. Receipt No: ${receiptNumber}.${balance > 0 ? ` Remaining on these fees: ${inr(balance)}.` : ''}`,
    type: 'fees', recipientIds, relatedId: receipt._id,
    createdBy: req.user._id, createdByName: req.user.name, schoolId: req.schoolId
  });
  return { receipt, records };
};

const PAY_FIELDS = ['paymentMode', 'transactionId', 'chequeNumber', 'bankName', 'remarks'];

const collectPayment = async (req, res, next) => {
  try {
    const feeRecord = await req.tenantDb.FeePayment.findById(req.params.feePaymentId).lean();
    if (!feeRecord) return next(new AppError('Fee record not found', 404));
    const { receipt, records } = await collect(req, feeRecord.studentId,
      [{ feePaymentId: feeRecord._id, amount: req.body.amount, lateFee: req.body.lateFee }], pick(req.body, PAY_FIELDS));
    res.json({
      success: true, message: 'Payment collected successfully',
      data: { feeRecord: records[0], receiptNumber: receipt.receiptNumber, receipt }
    });
  } catch (err) { next(err); }
};

const collectMultiple = async (req, res, next) => {
  try {
    const { receipt } = await collect(req, req.body.studentId, req.body.items, pick(req.body, PAY_FIELDS));
    res.status(201).json({ success: true, message: 'Payment collected successfully', data: { receipt, receiptNumber: receipt.receiptNumber } });
  } catch (err) { next(err); }
};

// ─── STUDENT LEDGER ────────────────────────────────────────────────────────────
const getStudentFees = async (req, res, next) => {
  try {
    const { FeePayment, Receipt } = req.tenantDb;
    const { studentId } = req.params;
    await assertStudentAccess(req, studentId, ['accountant']);
    await refreshOverdue(FeePayment);

    const filter = { studentId };
    if (req.query.academicYear) filter.academicYear = req.query.academicYear;
    const [rows, receipts] = await Promise.all([
      FeePayment.find(filter).sort({ dueDate: 1, createdAt: 1 }).lean(),
      Receipt.find({ studentId }).sort({ paymentDate: -1 }).lean()
    ]);
    const fees = rows.map(f => ({ ...f, suggestedLateFee: suggestLateFee(f, req.school.feeSettings) }));
    const sum = (k) => round2(fees.reduce((s, f) => s + (f[k] || 0), 0));

    res.json({
      success: true,
      data: {
        fees, receipts,
        summary: {
          totalAmount: sum('totalAmount'), paidAmount: sum('paidAmount'), dueAmount: sum('dueAmount'),
          discount: sum('discount'), lateFee: sum('lateFee'),
          overdueAmount: round2(fees.filter(f => f.status === 'overdue').reduce((s, f) => s + f.dueAmount, 0)),
          totalFees: fees.length,
          paidFees: fees.filter(f => f.status === 'paid').length,
          pendingFees: fees.filter(f => OPEN.includes(f.status)).length
        }
      }
    });
  } catch (err) { next(err); }
};

const updateConcession = async (req, res, next) => {
  try {
    const { FeePayment } = req.tenantDb;
    const discount = Number(req.body.discount);
    const fee = await FeePayment.findById(req.params.feePaymentId);
    if (!fee) return next(new AppError('Fee record not found', 404));
    const max = round2(fee.totalAmount + (fee.lateFee || 0) - (fee.scholarship || 0) - fee.paidAmount);
    if (!(discount >= 0) || discount > max) return next(new AppError(`Concession must be between ₹0 and ${inr(max)}`, 400));
    if (discount > 0 && !req.body.reason?.trim()) return next(new AppError('Reason for the concession is required', 400));
    fee.discount = discount;
    fee.discountReason = req.body.reason;
    await fee.save();
    res.json({ success: true, message: 'Concession saved', data: { fee } });
  } catch (err) { next(err); }
};

const deleteFeeRecord = async (req, res, next) => {
  try {
    const { FeePayment } = req.tenantDb;
    const gone = await FeePayment.findOneAndDelete({ _id: req.params.feePaymentId, paymentHistory: { $size: 0 } });
    if (!gone) return next(new AppError('Only a fee with no payments can be removed', 400));
    res.json({ success: true, message: 'Fee record removed' });
  } catch (err) { next(err); }
};

// ─── PENDING & DEFAULTERS ──────────────────────────────────────────────────────
const pendingFilter = async (req) => {
  await refreshOverdue(req.tenantDb.FeePayment);
  const { classId, section, academicYear, status, search } = req.query;
  const filter = { status: { $in: OPEN }, dueAmount: { $gt: 0 } };
  if (OPEN.includes(status)) filter.status = status;
  const year = req.oldSession || academicYear;
  if (year) filter.academicYear = year;
  if (classId && year) {
    filter.classId = oid(classId);
    if (section) filter.section = section.toUpperCase();
  } else if (classId) {
    // By the class the student is in now, so dues from last year are not missed
    filter.studentId = { $in: await req.tenantDb.Student.distinct('_id', { class: oid(classId), ...(section && { section: section.toUpperCase() }) }) };
  }
  if (search?.trim()) filter.$or = [{ studentName: searchRegex(search) }, { admissionNumber: searchRegex(search) }];
  return filter;
};

const getPendingFees = async (req, res, next) => {
  try {
    const { FeePayment } = req.tenantDb;
    const filter = await pendingFilter(req);
    const { page, limit, skip } = paginate(req.query);
    const [fees, total, sum] = await Promise.all([
      FeePayment.find(filter).sort({ dueDate: 1, studentName: 1 }).skip(skip).limit(limit).lean(),
      FeePayment.countDocuments(filter),
      FeePayment.aggregate([{ $match: filter }, { $group: { _id: null, totalDue: { $sum: '$dueAmount' } } }])
    ]);
    res.json({
      success: true,
      data: {
        fees: fees.map(f => ({ ...f, suggestedLateFee: suggestLateFee(f, req.school.feeSettings) })),
        totalDueAmount: round2(sum[0]?.totalDue || 0),
        pagination: pageInfo(total, page, limit)
      }
    });
  } catch (err) { next(err); }
};

const getDefaulters = async (req, res, next) => {
  try {
    const { FeePayment } = req.tenantDb;
    const filter = await pendingFilter({ tenantDb: req.tenantDb, oldSession: req.oldSession, query: { status: 'overdue', ...req.query } });
    const list = await FeePayment.aggregate([
      { $match: filter },
      { $group: {
        _id: '$studentId', studentName: { $first: '$studentName' }, admissionNumber: { $first: '$admissionNumber' },
        dueAmount: { $sum: '$dueAmount' }, records: { $sum: 1 }, oldestDue: { $min: '$dueDate' }
      } },
      { $lookup: { from: 'students', localField: '_id', foreignField: '_id', as: 's' } },
      { $unwind: '$s' },
      { $lookup: { from: 'classes', localField: 's.class', foreignField: '_id', as: 'c' } },
      { $project: {
        studentName: 1, admissionNumber: 1, records: 1, oldestDue: 1, dueAmount: { $round: ['$dueAmount', 2] },
        className: { $first: '$c.name' }, section: '$s.section', studentStatus: '$s.status',
        guardianName: { $first: '$s.guardians.name' }, guardianMobile: { $first: '$s.guardians.mobile' }
      } },
      { $sort: { dueAmount: -1 } }
    ]);
    res.json({ success: true, data: { defaulters: list, totalDue: round2(list.reduce((s, d) => s + d.dueAmount, 0)) } });
  } catch (err) { next(err); }
};

const sendReminders = async (req, res, next) => {
  try {
    const { FeePayment } = req.tenantDb;
    await refreshOverdue(FeePayment);
    const ids = Array.isArray(req.body.studentIds) ? req.body.studentIds.slice(0, 2000).map(oid) : [];
    if (!ids.length) return next(new AppError('Select at least one student', 400));
    const dues = await FeePayment.aggregate([
      { $match: { studentId: { $in: ids }, status: 'overdue' } },
      { $group: { _id: '$studentId', name: { $first: '$studentName' }, due: { $sum: '$dueAmount' } } }
    ]);
    let sent = 0;
    for (const d of dues) {
      const recipientIds = await resolveStudentRecipients(req.tenantDb, [d._id], { students: false, guardians: true });
      const done = await notify(req.tenantDb, {
        title: 'Fee Reminder', priority: 'high', type: 'fees', recipientIds,
        message: `${inr(round2(d.due))} is overdue for ${d.name}. Please pay at the school office.`,
        createdBy: req.user._id, createdByName: req.user.name, schoolId: req.schoolId
      });
      if (done) sent++;
    }
    res.json({ success: true, message: `Reminder sent to the parents of ${sent} student(s)`, data: { sent, noParentLogin: dues.length - sent } });
  } catch (err) { next(err); }
};

// ─── RECEIPTS & DAY BOOK ───────────────────────────────────────────────────────
// Payments taken before receipts had their own collection live on the fee record
const findReceipt = async (req, receiptNumber) => {
  const { Receipt, FeePayment } = req.tenantDb;
  const receipt = await Receipt.findOne({ receiptNumber }).lean();
  if (receipt) return receipt;
  const fee = await FeePayment.findOne({ 'paymentHistory.receiptNumber': receiptNumber }).lean();
  if (!fee) throw new AppError('Receipt not found', 404);
  const p = fee.paymentHistory.find(x => x.receiptNumber === receiptNumber);
  return {
    ...pick(fee, ['studentId', 'studentName', 'admissionNumber', 'className', 'section', 'academicYear']),
    ...pick(p, ['paymentMode', 'transactionId', 'chequeNumber', 'bankName', 'remarks', 'paymentDate']),
    receiptNumber, status: p.isCancelled ? 'cancelled' : 'valid', totalAmount: p.amount,
    items: [{ label: fee.feeLabel || fee.feeType, amount: p.amount, balance: fee.dueAmount }]
  };
};

const getFeeReceipt = async (req, res, next) => {
  try {
    const receipt = await findReceipt(req, req.params.receiptNumber);
    await assertStudentAccess(req, receipt.studentId, ['accountant']);
    const pdf = await pdfService.generateFeeReceipt({ school: req.school, receipt });
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="receipt-${receipt.receiptNumber}.pdf"`,
      'Content-Length': pdf.length
    });
    res.send(pdf);
  } catch (err) { next(err); }
};

const cancelReceipt = async (req, res, next) => {
  try {
    const { Receipt, FeePayment } = req.tenantDb;
    const { receiptNumber } = req.params;
    if (!req.body.reason?.trim()) return next(new AppError('Reason for cancelling is required', 400));
    const found = await findReceipt(req, receiptNumber);
    if (found.status === 'cancelled') return next(new AppError('This receipt is already cancelled', 400));

    const records = await FeePayment.find({ 'paymentHistory.receiptNumber': receiptNumber });
    for (const r of records) {
      r.paymentHistory.forEach(p => { if (p.receiptNumber === receiptNumber) p.isCancelled = true; });
      const lateFee = found.items.find(i => String(i.feePaymentId) === String(r._id))?.lateFee || 0;
      r.lateFee = Math.max(0, round2((r.lateFee || 0) - lateFee));
      await r.save();
    }
    await Receipt.updateOne({ receiptNumber }, {
      status: 'cancelled', cancelReason: req.body.reason.trim(), cancelledByName: req.user.name, cancelledAt: new Date()
    });
    res.json({ success: true, message: `Receipt ${receiptNumber} cancelled. The amount is due again.` });
  } catch (err) { next(err); }
};

const getDayBook = async (req, res, next) => {
  try {
    const { FeePayment } = req.tenantDb;
    const from = req.query.from || dayString(todayKey());
    const to = req.query.to || from;
    // Built from payment entries, so payments from before receipts existed are counted too
    const rows = await FeePayment.aggregate([
      { $match: { 'paymentHistory.paymentDate': istMomentRange(from, to) } },
      { $unwind: '$paymentHistory' },
      { $match: { 'paymentHistory.paymentDate': istMomentRange(from, to), 'paymentHistory.isRefund': { $ne: true } } },
      { $group: {
        _id: '$paymentHistory.receiptNumber', studentName: { $first: '$studentName' }, admissionNumber: { $first: '$admissionNumber' },
        className: { $first: '$className' }, section: { $first: '$section' }, amount: { $sum: '$paymentHistory.amount' },
        paymentMode: { $first: '$paymentHistory.paymentMode' }, transactionId: { $first: '$paymentHistory.transactionId' },
        paymentDate: { $first: '$paymentHistory.paymentDate' }, labels: { $push: '$feeLabel' },
        isCancelled: { $first: { $ifNull: ['$paymentHistory.isCancelled', false] } }
      } },
      { $sort: { paymentDate: -1 } }
    ]);
    const valid = rows.filter(r => !r.isCancelled);
    const byMode = {};
    valid.forEach(r => { byMode[r.paymentMode] = round2((byMode[r.paymentMode] || 0) + r.amount); });
    res.json({
      success: true,
      data: {
        from, to, byMode,
        receipts: rows.map(({ _id, ...r }) => ({ receiptNumber: _id, ...r })),
        total: round2(valid.reduce((s, r) => s + r.amount, 0)), count: valid.length
      }
    });
  } catch (err) { next(err); }
};

const getFeeCollectionReport = async (req, res, next) => {
  try {
    const { FeePayment } = req.tenantDb;
    const { startDate, endDate, classId, academicYear } = req.query;
    const match = {};
    if (academicYear) match.academicYear = academicYear;
    if (classId) match.classId = oid(classId);
    const range = istMomentRange(startDate, endDate);

    const [report, summary] = await Promise.all([
      FeePayment.aggregate([
        { $match: match },
        { $unwind: '$paymentHistory' },
        { $match: {
          'paymentHistory.isCancelled': { $ne: true }, 'paymentHistory.isRefund': { $ne: true },
          ...(Object.keys(range).length && { 'paymentHistory.paymentDate': range })
        } },
        { $group: {
          _id: {
            date: { $dateToString: { format: '%Y-%m-%d', date: '$paymentHistory.paymentDate', timezone: 'Asia/Kolkata' } },
            mode: '$paymentHistory.paymentMode'
          },
          totalCollected: { $sum: '$paymentHistory.amount' }, count: { $sum: 1 }
        } },
        { $sort: { '_id.date': -1 } }
      ]),
      FeePayment.aggregate([
        { $match: match },
        { $group: {
          _id: null, totalFees: { $sum: '$totalAmount' }, totalPaid: { $sum: '$paidAmount' },
          totalDue: { $sum: '$dueAmount' }, totalDiscount: { $sum: '$discount' }
        } }
      ])
    ]);
    res.json({ success: true, data: { report, summary: summary[0] || {} } });
  } catch (err) { next(err); }
};

module.exports = {
  collect, // also used for online payments
  createFeeStructure, getAllFeeStructures, updateFeeStructure, deleteFeeStructure,
  assignFeeToStudent, collectPayment, collectMultiple, getStudentFees, updateConcession, deleteFeeRecord,
  getPendingFees, getDefaulters, sendReminders, getFeeReceipt, cancelReceipt, getDayBook, getFeeCollectionReport
};
