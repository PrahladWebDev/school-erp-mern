'use strict';
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const device = require('../controllers/deviceController');
const { webhook } = require('../controllers/onlinePaymentController');
const { demoLogins } = require('../controllers/demoController');
const { publicForm: ctrl } = require('../controllers/operationsController');

router.get('/schools/:code', ctrl.school);
router.get('/demo-logins', demoLogins);
router.post('/schools/:code/apply', rateLimit({
  windowMs: 60 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: 'Too many applications from this connection. Please try again later.' }
}), ctrl.apply);

// Biometric / RFID machine: POST { code } with the key from School Settings
router.post('/devices/:code/attendance', rateLimit({ windowMs: 60 * 1000, max: 600, standardHeaders: true, legacyHeaders: false }), device.punch);

// Razorpay tells us about a payment. Checked with the school's own webhook secret.
router.post('/razorpay/:code/webhook', webhook);

module.exports = router;
