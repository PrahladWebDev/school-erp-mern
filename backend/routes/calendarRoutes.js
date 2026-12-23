'use strict';
const router = require('express').Router();
const { calendar: ctrl } = require('../controllers/operationsController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');

const admin = restrictTo('super_admin', 'school_admin');
router.use(protect, schoolBoundary);
router.get('/', ctrl.list);
router.post('/', admin, ctrl.create);
router.put('/:id', admin, ctrl.update);
router.delete('/:id', admin, ctrl.remove);

module.exports = router;
