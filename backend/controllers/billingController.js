'use strict';

const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const School = require('../models/global/School');
const { Plan, SubscriptionInvoice } = require('../models/global/Billing');
const pdfService = require('../services/pdfService');
const { subscriptionState } = require('../utils/subscription');
const { nextSeq, yy } = require('../utils/counter');
const { pick, paginate, pageInfo } = require('../utils/helpers');
const { todayKey, dayKey, addDays } = require('../utils/dates');

const wrap = (fn) => async (req, res, next) => { try { await fn(req, res, next); } catch (err) { next(err); } };

// 31 Jan + 1 month → 28 Feb, not 3 March
const addMonths = (d, n) => {
  const day = d.getUTCDate();
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, last)));
};

const usage = (s) => ({ students: s.stats?.totalStudents || 0, teachers: s.stats?.totalTeachers || 0 });

// ─── Super admin ──────────────────────────────────────────────────────────────
const getOverview = wrap(async (req, res) => {
  const [plans, schools] = await Promise.all([
    Plan.all(),
    School.find().select('name schoolCode status subscription stats adminEmail phone').sort({ name: 1 }).lean()
  ]);
  const rows = schools.map(s => ({
    _id: s._id, name: s.name, schoolCode: s.schoolCode, schoolStatus: s.status, adminEmail: s.adminEmail, phone: s.phone,
    plan: s.subscription?.planName, maxStudents: s.subscription?.maxStudents, maxTeachers: s.subscription?.maxTeachers,
    usage: usage(s), ...subscriptionState(s)
  }));
  res.json({ success: true, data: { plans, schools: rows } });
});

const updatePlan = wrap(async (req, res, next) => {
  await Plan.all();
  const plan = await Plan.findByIdAndUpdate(req.params.id, pick(req.body, ['name', 'monthlyPrice', 'yearlyPrice', 'maxStudents', 'maxTeachers', 'isActive']), { new: true, runValidators: true });
  if (!plan) return next(new AppError('Plan not found', 404));
  res.json({ success: true, message: 'Plan saved. Schools get the new limits at their next renewal.', data: { plan } });
});

/**
 * Record a payment and extend the school. Renewing early adds to the days that
 * are left; renewing after expiry starts today.
 */
const renewSchool = wrap(async (req, res, next) => {
  const { cycle, paymentMode, reference } = req.body;
  if (!['monthly', 'yearly'].includes(cycle)) return next(new AppError('Select monthly or yearly', 400));
  const plan = (await Plan.all()).find(p => p._id === req.body.plan);
  if (!plan) return next(new AppError('Select a plan', 400));
  const amount = req.body.amount === undefined || req.body.amount === '' ? plan[`${cycle}Price`] : Number(req.body.amount);
  if (!(amount >= 0)) return next(new AppError('Enter a valid amount', 400));

  const school = await School.findById(req.params.id);
  if (!school) return next(new AppError('School not found', 404));
  if ((school.stats?.totalStudents || 0) > plan.maxStudents) {
    return next(new AppError(`${school.name} has ${school.stats.totalStudents} students, but ${plan.name} allows ${plan.maxStudents}`, 400));
  }

  const today = todayKey();
  const oldEnd = school.subscription?.endDate ? dayKey(school.subscription.endDate) : null;
  // The screen sends the end date it is showing, so a double click renews once
  if (req.body.currentEnd !== undefined && (dayKey(req.body.currentEnd || null)?.getTime() || 0) !== (oldEnd?.getTime() || 0)) {
    return next(new AppError('This school was just renewed. Refresh and check.', 409));
  }
  const periodStart = oldEnd && oldEnd >= today ? addDays(oldEnd, 1) : today;
  const periodEnd = addDays(addMonths(periodStart, cycle === 'yearly' ? 12 : 1), -1);

  // Matching on the old end date stops two renewals at the same moment
  const updated = await School.updateOne(
    { _id: school._id, 'subscription.endDate': school.subscription?.endDate ?? null },
    { $set: {
      'subscription.planName': plan._id, 'subscription.maxStudents': plan.maxStudents, 'subscription.maxTeachers': plan.maxTeachers,
      'subscription.price': amount, 'subscription.billingCycle': cycle, 'subscription.startDate': periodStart,
      'subscription.endDate': periodEnd, 'subscription.isActive': true
    } }
  );
  if (!updated.modifiedCount) return next(new AppError('This school was just renewed. Refresh and check.', 409));

  const seq = await nextSeq(mongoose.connection, `subscription-${yy()}`);
  const invoice = await SubscriptionInvoice.create({
    invoiceNumber: `SUB${yy()}${String(seq).padStart(5, '0')}`, schoolId: school._id, schoolName: school.name,
    plan: plan._id, planName: plan.name, cycle, amount, periodStart, periodEnd,
    paymentMode: amount === 0 ? 'free' : paymentMode, reference, recordedBy: req.user._id
  }).catch(async (err) => {
    await School.updateOne({ _id: school._id }, { $set: { subscription: school.subscription } });
    throw err;
  });
  res.status(201).json({ success: true, message: `${school.name} is active until ${periodEnd.toISOString().slice(0, 10)}`, data: { invoice } });
});

// Correct an end date by hand, or clear it so the school never expires
const setEndDate = wrap(async (req, res, next) => {
  const value = req.body.endDate;
  const endDate = value ? dayKey(value) : null;
  if (value && !endDate) return next(new AppError('Invalid date', 400));
  const school = await School.findByIdAndUpdate(req.params.id, { $set: { 'subscription.endDate': endDate } }, { new: true });
  if (!school) return next(new AppError('School not found', 404));
  res.json({ success: true, message: endDate ? 'End date changed' : 'This school will not expire', data: subscriptionState(school) });
});

const listInvoices = wrap(async (req, res) => {
  const { page, limit, skip } = paginate(req.query);
  const filter = req.query.schoolId ? { schoolId: req.query.schoolId } : {};
  const [invoices, total] = await Promise.all([
    SubscriptionInvoice.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), SubscriptionInvoice.countDocuments(filter)
  ]);
  res.json({ success: true, data: { invoices, pagination: pageInfo(total, page, limit) } });
});

// ─── School admin ─────────────────────────────────────────────────────────────
const getMySubscription = wrap(async (req, res, next) => {
  const school = await School.findById(req.user.schoolId).lean();
  if (!school) return next(new AppError('School not found', 404));
  const [plans, invoices] = await Promise.all([
    Plan.all(), SubscriptionInvoice.find({ schoolId: school._id }).sort({ createdAt: -1 }).limit(50).lean()
  ]);
  res.json({
    success: true,
    data: {
      plans: plans.filter(p => p.isActive), invoices, usage: usage(school),
      current: { ...pick(school.subscription || {}, ['planName', 'maxStudents', 'maxTeachers', 'billingCycle']), ...subscriptionState(school) }
    }
  });
});

const getInvoicePdf = wrap(async (req, res, next) => {
  const filter = { invoiceNumber: req.params.number };
  if (req.user.role !== 'super_admin') filter.schoolId = req.user.schoolId;
  const invoice = await SubscriptionInvoice.findOne(filter).lean();
  if (!invoice) return next(new AppError('Invoice not found', 404));
  const school = await School.findById(invoice.schoolId).lean();
  const pdf = await pdfService.generateSubscriptionInvoice({ school: school || { name: invoice.schoolName }, invoice });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${invoice.invoiceNumber}.pdf"` });
  res.send(pdf);
});

module.exports = { getOverview, updatePlan, renewSchool, setEndDate, listInvoices, getMySubscription, getInvoicePdf };
