'use strict';
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/feesController');
const online = require('../controllers/onlinePaymentController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');
const { validate, SCHEMAS } = require('../middleware/validateMiddleware');
const { ADMIN_ROLES } = require('../utils/access');

const admin = restrictTo(...ADMIN_ROLES);
router.use(protect, schoolBoundary);

// The accountant runs the counter. Giving money away (concession, cancelling a
// receipt, deleting a fee) stays with the admin.

// Students and parents: own ledger and receipts only (checked in the controller)
router.get('/student/:studentId', ctrl.getStudentFees);
router.get('/receipt/:receiptNumber', ctrl.getFeeReceipt);

// Paying online: the family starts it, and the server decides the amount
const family = restrictTo('parent', 'student');
router.get('/online/options', online.getOptions);
router.get('/online/student/:studentId', online.listForStudent);
router.post('/online/upi', family, online.startUpi);
router.post('/online/razorpay', family, online.startRazorpay);
router.post('/online/:id/utr', family, online.submitUtr);
router.post('/online/:id/verify', family, online.verifyRazorpay);
router.post('/online/:id/check', restrictTo('parent', 'student', ...ADMIN_ROLES, 'accountant'), online.checkRazorpay);

router.use(restrictTo(...ADMIN_ROLES, 'accountant'));
router.get('/online', online.listAll);
router.post('/online/:id/approve', online.approve);
router.post('/online/:id/reject', online.reject);
router.get('/structures', ctrl.getAllFeeStructures);
router.post('/structures', ctrl.createFeeStructure);
router.put('/structures/:id', ctrl.updateFeeStructure);
router.delete('/structures/:id', admin, ctrl.deleteFeeStructure);
router.get('/pending', ctrl.getPendingFees);
router.get('/defaulters', ctrl.getDefaulters);
router.post('/reminders', ctrl.sendReminders);
router.get('/day-book', ctrl.getDayBook);
router.get('/collection-report', ctrl.getFeeCollectionReport);
router.post('/assign', validate(SCHEMAS.assignFee), ctrl.assignFeeToStudent);
router.post('/collect', validate(SCHEMAS.collectFees), ctrl.collectMultiple);
router.post('/receipt/:receiptNumber/cancel', admin, ctrl.cancelReceipt);
router.post('/:feePaymentId/collect', validate(SCHEMAS.feePayment), ctrl.collectPayment);
router.patch('/:feePaymentId/concession', admin, ctrl.updateConcession);
router.delete('/:feePaymentId', admin, ctrl.deleteFeeRecord);

module.exports = router;
