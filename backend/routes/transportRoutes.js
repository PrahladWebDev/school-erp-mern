'use strict';
const router = require('express').Router();
const { transport: ctrl } = require('../controllers/operationsController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');

router.use(protect, schoolBoundary, restrictTo('super_admin', 'school_admin', 'transport_manager'));
router.get('/', ctrl.list);
router.post('/', ctrl.create);
router.delete('/students/:studentId', ctrl.unassign);
router.put('/:id', ctrl.update);
router.delete('/:id', ctrl.remove);
router.get('/:id/students', ctrl.passengers);
router.post('/:id/students', ctrl.assign);

module.exports = router;
