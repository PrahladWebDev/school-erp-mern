'use strict';
const router = require('express').Router();
const { tickets: ctrl } = require('../controllers/frontDeskController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');

// Families see their own requests; the admin and receptionist see all
router.use(protect, schoolBoundary, restrictTo('super_admin', 'school_admin', 'receptionist', 'parent', 'student'));
router.get('/', ctrl.list);
router.post('/', ctrl.create);
router.get('/:id', ctrl.get);
router.post('/:id/messages', ctrl.reply);
router.patch('/:id/status', ctrl.setStatus);

module.exports = router;
