'use strict';
const express = require('express');
const router = express.Router();
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');

router.use(protect, schoolBoundary);

// Parent portal - view children data
router.get('/children', restrictTo('parent'), async (req, res, next) => {
  try {
    const { Student } = req.tenantDb;
    const children = await Student.find({
      'guardians.userId': req.user._id
    }).populate('class', 'name').populate('transport.routeId', 'name vehicleNumber driverName driverMobile stops').lean();
    res.json({ success: true, data: { children } });
  } catch (err) { next(err); }
});

module.exports = router;
