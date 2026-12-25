'use strict';
const express = require('express');
const router = express.Router();
const School = require('../models/global/School');
const { protect, restrictTo } = require('../middleware/authMiddleware');
const { uploadSchoolLogo } = require('../config/cloudinary');
const AppError = require('../utils/AppError');
const billing = require('../controllers/billingController');
const online = require('../controllers/onlinePaymentController');
const { createKey } = require('../controllers/deviceController');
const AuditLog = require('../models/global/AuditLog');
const auditMiddleware = require('../middleware/auditMiddleware');
const { paginate, pageInfo, searchRegex } = require('../utils/helpers');

router.use(protect, auditMiddleware);

router.get('/my-school', async (req, res, next) => {
  try {
    if (!req.user.schoolId) return next(new AppError('No school associated', 404));
    const school = await School.findById(req.user.schoolId).select('-dbUri');
    if (!school) return next(new AppError('School not found', 404));
    res.json({ success: true, data: { school } });
  } catch (err) { next(err); }
});

router.put('/my-school', restrictTo('school_admin', 'super_admin'), async (req, res, next) => {
  try {
    const allowed = [
      'name', 'email', 'phone', 'website', 'address', 'type', 'medium', 'board', 'workingDays', 'primaryColor', 'secondaryColor',
      'currentAcademicYear', 'shortName', 'academicStartMonth', 'principalName', 'affiliationNumber', 'udiseCode',
      'feeSettings', 'libraryFinePerDay', 'libraryLoanDays', 'onlineAdmissionsOpen', 'lateAfter'
    ];
    const year = req.body.currentAcademicYear;
    if (year !== undefined && (!/^\d{4}-\d{4}$/.test(year) || Number(year.slice(5)) !== Number(year.slice(0, 4)) + 1)) {
      return next(new AppError('Academic year must look like 2026-2027', 400));
    }
    const updates = {};
    allowed.forEach(f => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });
    const school = await School.findByIdAndUpdate(req.user.schoolId, updates, { new: true, runValidators: true }).select('-dbUri');
    if (!school) return next(new AppError('School not found', 404));

    res.json({ success: true, message: 'School updated', data: { school } });
  } catch (err) { next(err); }
});

router.post('/my-school/logo', restrictTo('school_admin','super_admin'), uploadSchoolLogo.single('logo'), async (req, res, next) => {
  try {
    if (!req.file) return next(new AppError('No logo uploaded', 400));
    const school = await School.findByIdAndUpdate(req.user.schoolId, { logo: { url: req.file.path, publicId: req.file.filename } }, { new: true }).select('-dbUri');
    res.json({ success: true, message: 'Logo updated', data: { logo: school.logo } });
  } catch (err) { next(err); }
});

// Subscription: open even when the school is locked, so the admin can see why
router.get('/my-subscription', restrictTo('school_admin'), billing.getMySubscription);
router.get('/my-subscription/how-to-pay', restrictTo('school_admin'), billing.getHowToPay);
router.get('/invoices/:number', restrictTo('school_admin'), billing.getInvoicePdf);
router.get('/payment-settings', restrictTo('school_admin'), online.getSettings);
router.put('/payment-settings', restrictTo('school_admin'), online.saveSettings);
router.post('/device-key', restrictTo('school_admin'), createKey);

// Who changed what in this school
router.get('/activity-log', restrictTo('school_admin'), async (req, res, next) => {
  try {
    const { page, limit, skip } = paginate(req.query, 100, 50);
    const filter = { schoolId: req.user.schoolId };
    if (req.query.module) filter.module = req.query.module;
    if (req.query.search?.trim()) filter.userName = searchRegex(req.query.search);
    const [logs, total] = await Promise.all([
      AuditLog.find(filter).select('-userAgent -previousData -newData').sort({ timestamp: -1 }).skip(skip).limit(limit).lean(),
      AuditLog.countDocuments(filter)
    ]);
    res.json({ success: true, data: { logs, pagination: pageInfo(total, page, limit) } });
  } catch (err) { next(err); }
});

module.exports = router;
