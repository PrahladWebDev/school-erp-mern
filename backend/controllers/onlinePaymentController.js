'use strict';

/**
 * Parents and students paying fees online.
 *   UPI QR   → they enter the UTR → the office checks the bank and approves
 *   Razorpay → the server checks Razorpay's signature → done, nobody has to approve
 * Both end in settle(), which makes the same receipt as the fee counter.
 */
const QRCode = require('qrcode');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const School = require('../models/global/School');
const PaymentConfig = require('../models/global/PaymentConfig');
const getTenantModels = require('../models/tenant/index');
const { getTenantConnection } = require('../config/database');
const razorpay = require('../services/razorpayService');
const { collect } = require('./feesController');
const { suggestLateFee } = require('../services/feeService');
const { notify } = require('../services/notificationService');
const { assertStudentAccess } = require('../utils/access');
const { seal, open } = require('../utils/secretBox');
const { nextSeq, yy } = require('../utils/counter');
const { pick, paginate, pageInfo, round2 } = require('../utils/helpers');
const { logger } = require('../utils/logger');

const wrap = (fn) => async (req, res, next) => { try { await fn(req, res, next); } catch (err) { next(err); } };
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const OFFICE = ['school_admin', 'accountant'];
const UPI_ID = /^[a-zA-Z0-9._-]{2,100}@[a-zA-Z][a-zA-Z0-9]{1,49}$/;
const KEY_ID = /^rzp_(test|live)_[A-Za-z0-9]{6,40}$/;
const isTest = (keyId) => /^rzp_test_/.test(keyId || '');

const readConfig = (schoolId) => PaymentConfig.findOne({ schoolId }).select('+razorpaySecretEnc +webhookSecretEnc').lean();
const upiReady = (c) => !!(c?.upiEnabled && c.upiId);
const razorpayReady = (c) => !!(c?.razorpayEnabled && c.razorpayKeyId && c.razorpaySecretEnc);
const keysOf = (c) => {
  if (!c?.razorpayKeyId || !c.razorpaySecretEnc) throw new AppError('Razorpay is not set up for this school', 400);
  return { keyId: c.razorpayKeyId, keySecret: open(c.razorpaySecretEnc) };
};

// ─── School Settings → Online Fee Payment ──────────────────────────────────────
// Secrets go in but never come back out
const publicSettings = (c, schoolCode) => ({
  ...{ upiEnabled: false, upiId: '', upiName: '', razorpayEnabled: false, razorpayKeyId: '' },
  ...pick(c, ['upiEnabled', 'upiId', 'upiName', 'razorpayEnabled', 'razorpayKeyId']),
  hasSecret: !!c?.razorpaySecretEnc, hasWebhookSecret: !!c?.webhookSecretEnc, testMode: isTest(c?.razorpayKeyId),
  webhookPath: `/public/razorpay/${schoolCode}/webhook`
});

const getSettings = wrap(async (req, res) => {
  const school = await School.findById(req.user.schoolId).select('schoolCode').lean();
  if (!school) throw new AppError('School not found', 404);
  res.json({ success: true, data: { settings: publicSettings(await readConfig(school._id), school.schoolCode) } });
});

const saveSettings = wrap(async (req, res) => {
  const school = await School.findById(req.user.schoolId).select('schoolCode').lean();
  if (!school) throw new AppError('School not found', 404);
  const text = (k) => (typeof req.body[k] === 'string' ? req.body[k].trim() : '');
  const old = await readConfig(school._id);
  const set = {
    upiEnabled: req.body.upiEnabled === true, upiId: text('upiId'), upiName: text('upiName').slice(0, 80),
    razorpayEnabled: req.body.razorpayEnabled === true, razorpayKeyId: text('razorpayKeyId')
  };
  if (set.upiId && !UPI_ID.test(set.upiId)) throw new AppError('Enter a valid UPI ID, for example school@sbi', 400);
  if (set.upiEnabled && !set.upiId) throw new AppError('Enter the school\'s UPI ID', 400);
  if (set.razorpayKeyId && !KEY_ID.test(set.razorpayKeyId)) throw new AppError('The Key ID must start with rzp_live_ or rzp_test_', 400);

  const secret = text('razorpayKeySecret');
  const webhookSecret = text('webhookSecret');
  const newKeyId = set.razorpayKeyId !== (old?.razorpayKeyId || '');
  if (set.razorpayKeyId && newKeyId && !secret) throw new AppError('Enter the Key Secret that belongs to this Key ID', 400);
  if (secret && !set.razorpayKeyId) throw new AppError('Enter the Razorpay Key ID', 400);
  if (set.razorpayEnabled && !(secret || (old?.razorpaySecretEnc && set.razorpayKeyId))) throw new AppError('Enter the Razorpay Key ID and Key Secret', 400);
  if (webhookSecret && webhookSecret.length < 8) throw new AppError('The webhook secret needs at least 8 characters', 400);
  if (secret) {
    await razorpay.checkKeys({ keyId: set.razorpayKeyId, keySecret: secret }); // wrong keys are refused here, not when a parent pays
    set.razorpaySecretEnc = seal(secret);
  }
  if (webhookSecret) set.webhookSecretEnc = seal(webhookSecret);

  await PaymentConfig.updateOne({ schoolId: school._id }, { $set: set, ...(!set.razorpayKeyId && { $unset: { razorpaySecretEnc: 1, webhookSecretEnc: 1 } }) }, { upsert: true });
  res.json({ success: true, message: 'Online payment settings saved', data: { settings: publicSettings(await readConfig(school._id), school.schoolCode) } });
});

// ─── Starting a payment ────────────────────────────────────────────────────────
const getOptions = wrap(async (req, res) => {
  const c = await readConfig(req.school._id);
  res.json({ success: true, data: { upi: upiReady(c), razorpay: razorpayReady(c), testMode: razorpayReady(c) && isTest(c.razorpayKeyId) } });
});

// The amount always comes from the fee records, never from the browser
const start = async (req, method, extra = {}) => {
  const { FeePayment, OnlinePayment, Student } = req.tenantDb;
  const { studentId, feePaymentIds } = req.body;
  const ids = Array.isArray(feePaymentIds) ? [...new Set(feePaymentIds.map(String))] : [];
  if (!mongoose.isValidObjectId(studentId) || !ids.length || ids.length > 60 || !ids.every(id => /^[a-f\d]{24}$/i.test(id))) throw new AppError('Select at least one fee', 400);
  await assertStudentAccess(req, studentId);

  const [student, fees] = await Promise.all([
    Student.findById(studentId).populate('class', 'name').lean(), FeePayment.find({ _id: { $in: ids }, studentId }).sort({ dueDate: 1, createdAt: 1 }).lean()
  ]);
  if (!student || fees.length !== ids.length) throw new AppError('Fee record not found for this student', 404);
  if (fees.some(f => !(f.dueAmount > 0))) throw new AppError('One of these fees is already paid. Refresh the page.', 409);
  if (await OnlinePayment.exists({ studentId, status: { $in: ['pending', 'processing', 'review'] }, 'items.feePaymentId': { $in: ids } })) {
    throw new AppError('A payment for this fee is already being checked by the school. Please wait for it.', 409);
  }
  const items = fees.map(f => {
    const lateFee = suggestLateFee(f, req.school.feeSettings);
    return { feePaymentId: f._id, label: f.feeLabel || 'Fee', lateFee, amount: round2(f.dueAmount + lateFee) };
  });
  const seq = await nextSeq(OnlinePayment.db, `online-${yy()}`);
  return new OnlinePayment({
    reference: `OP${yy()}${String(seq).padStart(6, '0')}`, method, studentId,
    studentName: `${student.firstName || ''} ${student.lastName || ''}`.trim(), admissionNumber: student.admissionNumber,
    className: student.class?.name, section: student.section,
    items, amount: round2(items.reduce((s, i) => s + i.amount, 0)),
    submittedBy: req.user._id, submittedByName: req.user.name, ...extra
  });
};

const startUpi = wrap(async (req, res) => {
  const c = await readConfig(req.school._id);
  if (!upiReady(c)) throw new AppError('This school does not take UPI payments online yet', 400);
  const p = await start(req, 'upi');
  const name = c.upiName || req.school.name;
  const q = { pa: c.upiId, pn: name, am: p.amount.toFixed(2), cu: 'INR', tn: `${p.reference} ${p.admissionNumber || ''}`.trim() };
  // UPI apps want %20, not the + that URLSearchParams makes
  const link = `upi://pay?${Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%40/g, '@')}`).join('&')}`;
  const qr = await QRCode.toDataURL(link, { margin: 1, width: 440 });
  await p.save();
  res.status(201).json({ success: true, data: { id: p._id, reference: p.reference, amount: p.amount, items: p.items, upiId: c.upiId, upiName: name, link, qr } });
});

const own = async (req) => {
  const p = mongoose.isValidObjectId(req.params.id) && await req.tenantDb.OnlinePayment.findById(req.params.id);
  if (!p) throw new AppError('Payment not found. Please start again.', 404);
  await assertStudentAccess(req, p.studentId, ['accountant']);
  return p;
};

const UTR_USED = 'This UTR number was already used for another payment';
const submitUtr = wrap(async (req, res) => {
  const { OnlinePayment, Receipt } = req.tenantDb;
  const utr = String(req.body.utr || '').replace(/\s/g, '');
  if (!/^\d{12}$/.test(utr)) throw new AppError('The UTR number has 12 digits. Find it in your UPI app under the payment details.', 400);
  const p = await own(req);
  if (p.method !== 'upi') throw new AppError('This is not a UPI payment', 400);
  if (await Receipt.exists({ transactionId: utr, status: 'valid', paymentMode: { $ne: 'cash' } })) throw new AppError(UTR_USED, 409);
  if (await OnlinePayment.exists({ _id: { $ne: p._id }, studentId: p.studentId, status: { $in: ['pending', 'processing', 'review'] }, 'items.feePaymentId': { $in: p.items.map(i => i.feePaymentId) } })) {
    throw new AppError('A payment for this fee is already being checked by the school. Please wait for it.', 409);
  }
  const saved = await OnlinePayment.findOneAndUpdate({ _id: p._id, status: 'created' },
    { $set: { status: 'pending', utr, activeUtr: utr, submittedAt: new Date() } }, { new: true })
    .catch(err => { throw err.code === 11000 ? new AppError(UTR_USED, 409) : err; });
  if (!saved) throw new AppError('The UTR for this payment was already sent', 409);
  await notify(req.tenantDb, {
    title: 'UPI Payment to Check', type: 'fees', priority: 'high', recipientRoles: OFFICE, relatedId: saved._id, schoolId: req.schoolId,
    message: `${saved.studentName} (${saved.admissionNumber}) says ${inr(saved.amount)} was paid by UPI. UTR ${utr}. Check the bank, then approve it in Fees.`,
    createdBy: req.user._id, createdByName: req.user.name
  });
  res.json({ success: true, message: 'Sent to the school. The fee shows as paid after the office checks it.', data: { payment: saved } });
});

const startRazorpay = wrap(async (req, res) => {
  const c = await readConfig(req.school._id);
  if (!razorpayReady(c)) throw new AppError('This school does not take Razorpay payments yet', 400);
  const keys = keysOf(c);
  const p = await start(req, 'razorpay', { keyId: keys.keyId });
  const order = await razorpay.createOrder(keys, {
    amount: p.amount, receipt: p.reference,
    notes: { reference: p.reference, school: req.school.schoolCode, student: p.studentName, admission_no: p.admissionNumber || '' }
  });
  p.orderId = order.id;
  await p.save();
  res.status(201).json({
    success: true,
    data: { id: p._id, reference: p.reference, orderId: order.id, keyId: keys.keyId, amount: p.amount, paise: razorpay.toPaise(p.amount), schoolName: req.school.name, testMode: isTest(keys.keyId), prefill: { name: req.user.name, contact: req.user.mobile || '' } }
  });
});

// ─── Writing a received payment to the fee records, exactly once ───────────────
const REMARK = (p) => `Online payment ${p.reference}`;
const wait = (ms) => new Promise(r => setTimeout(r, ms));

/**
 * ctx: { tenantDb, schoolId, user }. `from` lists the states it may start in.
 * The browser and Razorpay's webhook often arrive together: only the one that
 * moves the record to "processing" writes, the other waits for its answer.
 */
const settle = async (ctx, id, from, extra = {}) => {
  const { OnlinePayment, Receipt } = ctx.tenantDb;
  const before = await OnlinePayment.findOneAndUpdate(
    { _id: id, $or: [{ status: { $in: from } }, { status: 'processing', processingAt: { $lt: new Date(Date.now() - 120000) } }] },
    { $set: { status: 'processing', processingAt: new Date(), ...extra } });
  if (!before) {
    for (let i = 0; i < 20; i++) {
      const now = await OnlinePayment.findById(id);
      if (now.status !== 'processing') return now;
      await wait(250);
    }
    throw new AppError('This payment is still being recorded. Refresh in a minute.', 409);
  }
  const p = await OnlinePayment.findById(id);
  const transactionId = p.method === 'upi' ? p.utr : p.paymentId;
  const finish = (set) => OnlinePayment.findByIdAndUpdate(id, { $set: set, $unset: { processingAt: 1, ...(set.status === 'paid' ? { note: 1 } : { reviewedByName: 1, reviewedAt: 1 }) } }, { new: true });
  const back = p.method === 'upi' ? 'pending' : before.status === 'processing' ? 'created' : before.status;
  try {
    // A server restart half way: the receipt may already be there
    let receipt = await Receipt.findOne({ transactionId, remarks: REMARK(p), status: 'valid' }).lean();
    for (let tries = 1; !receipt; tries++) {
      try {
        ({ receipt } = await collect({ tenantDb: ctx.tenantDb, schoolId: ctx.schoolId, user: ctx.user }, p.studentId,
          p.items.map(i => ({ feePaymentId: i.feePaymentId, amount: i.amount, lateFee: i.lateFee })),
          { paymentMode: p.method === 'upi' ? 'upi' : 'online', transactionId, remarks: REMARK(p) }));
      } catch (err) {
        if (err.name !== 'VersionError' || tries >= 4) throw err; // the counter saved the same fee at this moment
        await wait(100 * tries);
      }
    }
    return await finish({ status: 'paid', receiptNumber: receipt.receiptNumber });
  } catch (err) {
    if (p.method === 'razorpay' && err.isOperational) {
      // The money has arrived, but the fee was paid another way meanwhile. The office decides.
      const held = await finish({ status: 'review', note: err.message });
      logger.warn(`Razorpay payment ${p.paymentId} needs review: ${err.message}`);
      if (before.status !== 'review') {
        await notify(ctx.tenantDb, {
          title: 'Online Payment Needs Attention', type: 'fees', priority: 'high', recipientRoles: OFFICE, relatedId: p._id, schoolId: ctx.schoolId,
          message: `Razorpay received ${inr(p.amount)} from ${p.studentName}, but the fee was not updated: ${err.message}. Open Fees → Online Payments.`
        });
      }
      return held;
    }
    await finish({ status: back });
    throw err;
  }
};

const BY_RAZORPAY = { _id: null, name: 'Razorpay (online)' };

// `rp` is a payment that really came from Razorpay (their API or a signed webhook)
const acceptRazorpay = async (ctx, keys, p, rp) => {
  if (rp.order_id !== p.orderId || rp.amount !== razorpay.toPaise(p.amount) || rp.currency !== 'INR') throw new AppError('The payment does not match this fee', 400);
  let done = rp;
  if (rp.status === 'authorized') done = await razorpay.capture(keys(), rp);
  if (done.status !== 'captured') return p;
  return settle(ctx, p._id, ['created'], { paymentId: rp.id });
};

const answer = (res, p) => {
  const text = { paid: 'Payment received', review: 'Your money was received. The school office will update the fee.' }[p.status];
  res.json({ success: true, message: text || 'No payment has been received for this yet', data: { payment: p } });
};

const verifyRazorpay = wrap(async (req, res) => {
  const p = await own(req);
  if (p.method !== 'razorpay') throw new AppError('This is not a Razorpay payment', 400);
  const paymentId = String(req.body.razorpay_payment_id || '');
  const keys = keysOf(await readConfig(req.school._id));
  if (!razorpay.signedBy(keys.keySecret, `${p.orderId}|${paymentId}`, req.body.razorpay_signature)) throw new AppError('The payment could not be verified', 400);
  answer(res, await acceptRazorpay({ tenantDb: req.tenantDb, schoolId: req.schoolId, user: BY_RAZORPAY }, () => keys, p, await razorpay.getPayment(keys, paymentId)));
});

// Ask Razorpay directly: for a browser that closed too early, or a school without a webhook
const checkRazorpay = wrap(async (req, res) => {
  const p = await own(req);
  if (p.method !== 'razorpay') throw new AppError('This is not a Razorpay payment', 400);
  if (p.status !== 'created') return answer(res, p);
  const keys = keysOf(await readConfig(req.school._id));
  const rp = (await razorpay.orderPayments(keys, p.orderId)).find(x => ['captured', 'authorized'].includes(x.status));
  return answer(res, rp ? await acceptRazorpay({ tenantDb: req.tenantDb, schoolId: req.schoolId, user: BY_RAZORPAY }, () => keys, p, rp) : p);
});

// Razorpay calls this itself (no login). Each school has its own address and secret.
// A locked or suspended school is still served, because the parent's money has already moved.
const webhook = wrap(async (req, res) => {
  const school = await School.findOne({ schoolCode: String(req.params.code).toUpperCase() }).select('+dbUri').lean();
  const c = school && await readConfig(school._id);
  if (!c?.webhookSecretEnc || !req.rawBody || !razorpay.signedBy(open(c.webhookSecretEnc), req.rawBody, req.headers['x-razorpay-signature'])) {
    throw new AppError('Wrong signature', 400);
  }
  const event = JSON.parse(req.rawBody.toString('utf8'));
  const rp = event.payload?.payment?.entity;
  if (['payment.authorized', 'payment.captured', 'order.paid'].includes(event.event) && rp?.order_id) {
    const tenantDb = getTenantModels(await getTenantConnection(school._id, school.dbUri));
    const p = await tenantDb.OnlinePayment.findOne({ orderId: String(rp.order_id) });
    // Other payments in the school's Razorpay account are none of our business
    if (p) await acceptRazorpay({ tenantDb, schoolId: school._id, user: BY_RAZORPAY }, () => keysOf(c), p, rp);
  }
  res.json({ success: true });
});

// ─── Lists ─────────────────────────────────────────────────────────────────────
const HIDE_OPEN_QR = { $nor: [{ method: 'upi', status: 'created' }] };

const listForStudent = wrap(async (req, res) => {
  await assertStudentAccess(req, req.params.studentId, ['accountant']);
  const payments = await req.tenantDb.OnlinePayment.find({ studentId: req.params.studentId, ...HIDE_OPEN_QR })
    .select('reference method status items amount utr paymentId receiptNumber note createdAt').sort({ createdAt: -1 }).limit(20).lean();
  res.json({ success: true, data: { payments } });
});

const listAll = wrap(async (req, res) => {
  const { OnlinePayment } = req.tenantDb;
  const { page, limit, skip } = paginate(req.query, 100, 25);
  const waiting = { status: { $in: ['pending', 'review'] } };
  const filter = { all: HIDE_OPEN_QR, paid: { status: 'paid' }, rejected: { status: 'rejected' } }[req.query.status] || waiting;
  const [payments, total, open_] = await Promise.all([
    OnlinePayment.find(filter).sort({ createdAt: filter === waiting ? 1 : -1 }).skip(skip).limit(limit).lean(),
    OnlinePayment.countDocuments(filter), OnlinePayment.countDocuments(waiting)
  ]);
  res.json({ success: true, data: { payments, waiting: open_, pagination: pageInfo(total, page, limit) } });
});

// ─── The office decides ────────────────────────────────────────────────────────
const approve = wrap(async (req, res) => {
  const p = await own(req);
  const from = p.method === 'upi' ? 'pending' : 'review';
  if (p.status !== from) throw new AppError('This payment is not waiting for approval', 409);
  const done = await settle({ tenantDb: req.tenantDb, schoolId: req.schoolId, user: req.user }, p._id, [from], { reviewedByName: req.user.name, reviewedAt: new Date() });
  if (done.status !== 'paid') throw new AppError(done.note || 'The payment could not be recorded', 409);
  res.json({ success: true, message: `Approved. Receipt ${done.receiptNumber} created.`, data: { payment: done } });
});

const reject = wrap(async (req, res) => {
  const reason = String(req.body.reason || '').trim().slice(0, 300);
  if (!reason) throw new AppError('Give a reason. The parent will see it.', 400);
  const p = await own(req);
  const done = await req.tenantDb.OnlinePayment.findOneAndUpdate({ _id: p._id, status: p.method === 'upi' ? 'pending' : 'review' },
    { $set: { status: 'rejected', note: reason, reviewedByName: req.user.name, reviewedAt: new Date() }, $unset: { activeUtr: 1 } }, { new: true });
  if (!done) throw new AppError('This payment is not waiting for approval', 409);
  await notify(req.tenantDb, {
    title: 'Online Payment Not Accepted', type: 'fees', priority: 'high', recipientIds: [done.submittedBy], relatedId: done._id, schoolId: req.schoolId,
    message: `${inr(done.amount)} for ${done.studentName}${done.utr ? `, UTR ${done.utr}` : ''}: ${reason}`, createdBy: req.user._id, createdByName: req.user.name
  });
  res.json({ success: true, message: 'Payment rejected. The parent has been told.', data: { payment: done } });
});

module.exports = {
  getSettings, saveSettings, getOptions, startUpi, submitUtr, startRazorpay, verifyRazorpay, checkRazorpay, webhook,
  listForStudent, listAll, approve, reject
};
