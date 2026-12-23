'use strict';
const router = require('express').Router();
const ctrl = require('../controllers/staffUserController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');

router.use(protect, schoolBoundary, restrictTo('school_admin'));
router.get('/', ctrl.list);
router.post('/', ctrl.create);
router.put('/:id', ctrl.update);
router.post('/:id/reset-password', ctrl.resetPassword);

module.exports = router;
