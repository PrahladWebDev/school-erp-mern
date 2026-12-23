'use strict';
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { publicForm: ctrl } = require('../controllers/operationsController');

router.get('/schools/:code', ctrl.school);
router.post('/schools/:code/apply', rateLimit({
  windowMs: 60 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: 'Too many applications from this connection. Please try again later.' }
}), ctrl.apply);

module.exports = router;
