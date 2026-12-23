'use strict';
const router = require('express').Router();
const { visitors, gatePasses } = require('../controllers/frontDeskController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');

router.use(protect, schoolBoundary, restrictTo('super_admin', 'school_admin', 'receptionist'));
router.get('/visitors', visitors.list);
router.post('/visitors', visitors.create);
router.post('/visitors/:id/checkout', visitors.checkOut);
router.get('/gate-passes', gatePasses.list);
router.post('/gate-passes', gatePasses.create);
router.post('/gate-passes/:id/resend', gatePasses.resend);
router.post('/gate-passes/:id/verify', gatePasses.verify);
router.post('/gate-passes/:id/approve', gatePasses.approve); // admin only
router.post('/gate-passes/:id/cancel', gatePasses.cancel);
router.get('/gate-passes/:id/pdf', gatePasses.pdf);

module.exports = router;
