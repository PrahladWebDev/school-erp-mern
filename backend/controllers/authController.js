'use strict';

const { deleteFile } = require('../config/cloudinary');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/global/User');
const School = require('../models/global/School');
const AppError = require('../utils/AppError');
const { logger } = require('../utils/logger');
const { subscriptionState } = require('../utils/subscription');
const { sendEmail, isEmailConfigured } = require('../services/emailService');
const { getTenantConnection } = require('../config/database');
const getTenantModels = require('../models/tenant/index');

// ─── Helper: Send Token Response ──────────────────────────────────────────────
const sendTokenResponse = async (user, statusCode, res, message = 'Success') => {
  const accessToken = user.generateAccessToken();
  const refreshToken = user.generateRefreshToken();

  // Save refresh token
  await User.updateOne({ _id: user._id }, { refreshToken });

  res.status(statusCode).json({
    success: true,
    message,
    data: {
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        mobile: user.mobile,
        role: user.role,
        schoolId: user.schoolId,
        schoolCode: user.schoolCode,
        profileId: user.profileId,
        mustChangePassword: !!user.mustChangePassword,
        avatar: user.avatar,
        preferences: user.preferences
      },
      accessToken,
      refreshToken,
      expiresIn: process.env.JWT_EXPIRES_IN || '7d'
    }
  });
};

// ─── @POST /api/auth/login ─────────────────────────────────────────────────────
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return next(new AppError('Email and password are required', 400));
    }

    // Find user with password
    const user = await User.findOne({ email: email.toLowerCase().trim() })
      .select('+password +refreshToken');

    if (!user) {
      return next(new AppError('Invalid email or password', 401));
    }

    // Verify password
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return next(new AppError('Invalid email or password', 401));
    }

    // Check active
    if (!user.isActive) {
      return next(new AppError('Your account has been deactivated. Contact your administrator.', 401));
    }

    // A suspended or inactive school blocks its users at login
    if (user.schoolId) {
      const school = await School.findById(user.schoolId).select('status').lean();
      if (!school || school.status !== 'active') {
        return next(new AppError('Your school account is not active. Please contact support.', 403));
      }
    }

    // Update last login info
    await User.findByIdAndUpdate(user._id, {
      $set: { lastLogin: new Date(), lastLoginIP: req.ip },
    });

    logger.info(`User logged in: ${user.email} (${user.role})`);
    await sendTokenResponse(user, 200, res, 'Logged in successfully');
  } catch (err) {
    next(err);
  }
};

// ─── @POST /api/auth/refresh ───────────────────────────────────────────────────
const refreshToken = async (req, res, next) => {
  try {
    const { refreshToken: token } = req.body;
    if (!token) return next(new AppError('Refresh token required', 400));

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    } catch (err) {
      return next(new AppError('Invalid or expired refresh token', 401));
    }

    const user = await User.findById(decoded.id).select('+refreshToken');
    if (!user || !user.isActive || user.refreshToken !== token || User.tokenIsStale(user, decoded.iat)) {
      return next(new AppError('Invalid refresh token', 401));
    }

    await sendTokenResponse(user, 200, res, 'Token refreshed');
  } catch (err) {
    next(err);
  }
};

// ─── @POST /api/auth/logout ────────────────────────────────────────────────────
const logout = async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.user._id, { $unset: { refreshToken: 1 } });
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
};

// ─── @GET /api/auth/me ─────────────────────────────────────────────────────────
const getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).lean();
    if (!user) return next(new AppError('User not found', 404));

    // Attach school info if applicable
    let school = null;
    if (user.schoolId) {
      school = await School.findById(user.schoolId)
        .select('+dbUri name schoolCode slug logo primaryColor currentAcademicYear academicStartMonth lateAfter libraryLoanDays subscription status address phone email feeSettings')
        .lean();
    }

    // For students: inject classId from their tenant Student record so
    // pages like StudentTimetablePage don't need an extra API call.
    const userOut = { ...user };
    if (user.role === 'student' && user.profileId && school && !subscriptionState(school).locked) {
      try {
        const tenantConn = await getTenantConnection(user.schoolId.toString(), school.dbUri);
        const { Student } = getTenantModels(tenantConn);
        const studentDoc = await Student.findById(user.profileId).select('class section').lean();
        if (studentDoc?.class) userOut.classId = studentDoc.class;
        if (studentDoc?.section) userOut.section = studentDoc.section;
      } catch {
        // non-fatal — frontend falls back to fetching the profile separately
      }
    }

    if (school) {
      delete school.dbUri; // never leaves the server
      const { locked, status, daysLeft, endDate } = subscriptionState(school);
      // Only the admin needs to know about dates; everyone needs to know about a lock
      school.subscription = user.role === 'school_admin' ? { locked, status, daysLeft, endDate } : { locked };
    }

    res.json({
      success: true,
      data: { user: userOut, school }
    });
  } catch (err) {
    next(err);
  }
};

// ─── @PUT /api/auth/change-password ───────────────────────────────────────────
const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return next(new AppError('Current and new passwords are required', 400));
    }
    if (newPassword.length < 8) {
      return next(new AppError('New password must be at least 8 characters', 400));
    }

    const user = await User.findById(req.user._id).select('+password');
    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return next(new AppError('Current password is incorrect', 400));
    }

    if (currentPassword === newPassword) {
      return next(new AppError('Choose a password different from the current one', 400));
    }

    user.password = newPassword;
    user.mustChangePassword = false;
    await user.save();

    // Other devices are logged out; this one gets fresh tokens
    await sendTokenResponse(user, 200, res, 'Password changed successfully');
  } catch (err) {
    next(err);
  }
};

// ─── @POST /api/auth/forgot-password ──────────────────────────────────────────
const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) return next(new AppError('Email is required', 400));

    // The same answer whether or not the account exists
    const answer = {
      success: true,
      message: 'If that email is registered, a reset link has been sent to it.'
    };

    const user = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (!user || !user.isActive || user.isDemo) return res.json(answer);

    const resetToken = user.generatePasswordResetToken();
    await user.save({ validateBeforeSave: false });

    const link = `${(process.env.CLIENT_URL || 'http://localhost:3000').replace(/\/$/, '')}/reset-password/${resetToken}`;
    if (isEmailConfigured()) {
      // Not awaited: the response time must not reveal whether the account exists
      sendEmail({
        to: user.email,
        subject: 'Reset your School ERP password',
        text: `Hello ${user.name},\n\nOpen this link to set a new password (valid for 30 minutes):\n${link}\n\nIf you did not ask for this, ignore this email.`
      }).catch(err => logger.error('Password reset email failed:', err));
    } else {
      logger.warn('Password reset requested, but SMTP is not configured in .env, so no email was sent.');
    }

    res.json({ ...answer, ...(process.env.NODE_ENV === 'development' && { resetToken }) });
  } catch (err) {
    next(err);
  }
};

// ─── @POST /api/auth/reset-password/:token ────────────────────────────────────
const resetPassword = async (req, res, next) => {
  try {
    if (!req.body.newPassword || req.body.newPassword.length < 8) {
      return next(new AppError('New password must be at least 8 characters', 400));
    }

    const hashedToken = crypto
      .createHash('sha256')
      .update(req.params.token)
      .digest('hex');

    const user = await User.findOne({
      passwordResetToken: hashedToken,
      passwordResetExpires: { $gt: Date.now() }
    });

    if (!user) {
      return next(new AppError('Password reset token is invalid or has expired', 400));
    }

    user.password = req.body.newPassword;
    user.mustChangePassword = false;
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    await user.save();

    await sendTokenResponse(user, 200, res, 'Password reset successfully');
  } catch (err) {
    next(err);
  }
};

// ─── @PUT /api/auth/update-profile ────────────────────────────────────────────
// Own photo. The old file is removed unless it came with the demo.
const uploadAvatar = async (req, res, next) => {
  try {
    if (!req.file) return next(new AppError('No photo uploaded', 400));
    const avatar = { url: req.file.path, publicId: req.file.filename };
    await User.updateOne({ _id: req.user._id }, { avatar });
    const old = req.user.avatar?.publicId;
    // A teacher's or student's photo may be the same file, so only own uploads are removed
    if (old && /avatars\//.test(old)) await deleteFile(old).catch(() => {});
    res.json({ success: true, message: 'Photo updated', data: { avatar } });
  } catch (err) { next(err); }
};

const updateProfile = async (req, res, next) => {
  try {
    const allowedFields = ['name', 'mobile', 'preferences'];
    const updates = {};
    allowedFields.forEach(f => {
      if (req.body[f] !== undefined) updates[f] = req.body[f];
    });

    const user = await User.findByIdAndUpdate(req.user._id, updates, {
      new: true, runValidators: true
    });

    res.json({ success: true, message: 'Profile updated', data: { user } });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  login, refreshToken, logout, getMe,
  changePassword, forgotPassword, resetPassword, updateProfile, uploadAvatar
};
