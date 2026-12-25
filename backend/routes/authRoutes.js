'use strict';

const { uploadAvatar } = require('../config/cloudinary');
const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { readLogin } = require('../utils/loginId');
const authController = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { validate, SCHEMAS } = require('../middleware/validateMiddleware');

const limit = (options) => rateLimit({
  windowMs: 15 * 60 * 1000, standardHeaders: true, legacyHeaders: false, ...options
});

// 10 wrong passwords per account + address, then a 15 minute wait
const loginLimiter = limit({
  max: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const who = readLogin(req.body?.email); // +91 or spaces must not give extra tries
    return `${req.ip}|${who.email || who.mobile || ''}`;
  },
  message: { success: false, message: 'Too many wrong attempts. Please try again after 15 minutes.' }
});
const resetLimiter = limit({
  max: 5, message: { success: false, message: 'Too many reset requests. Please try again after 15 minutes.' }
});

router.post('/login', loginLimiter, validate(SCHEMAS.login), authController.login);
router.post('/refresh', authController.refreshToken);
router.post('/forgot-password', resetLimiter, authController.forgotPassword);
router.post('/reset-password/:token', limit({ max: 20 }), authController.resetPassword);

// Protected
router.use(protect);
router.get('/me', authController.getMe);
router.post('/logout', authController.logout);
router.put('/change-password', authController.changePassword);
router.put('/update-profile', authController.updateProfile);
router.post('/avatar', uploadAvatar.single('photo'), authController.uploadAvatar);

module.exports = router;
