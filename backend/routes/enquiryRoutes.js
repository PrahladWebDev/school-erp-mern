'use strict';
const router = require('express').Router();
const { enquiries: ctrl } = require('../controllers/operationsController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');

router.use(protect, schoolBoundary, restrictTo('super_admin', 'school_admin', 'receptionist'));
router.get('/', ctrl.list);
router.post('/', ctrl.create);
router.get('/:id', ctrl.get);
router.put('/:id', ctrl.update);

module.exports = router;
