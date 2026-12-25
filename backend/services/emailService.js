'use strict';

const { logger } = require('../utils/logger');

let transporter = null;

const isEmailConfigured = () => {
  const { SMTP_HOST, SMTP_EMAIL, SMTP_PASSWORD } = process.env;
  return !!(SMTP_HOST && SMTP_EMAIL && SMTP_PASSWORD && !SMTP_EMAIL.startsWith('your_email'));
};

const sendEmail = async ({ to, subject, html, text }) => {
  if (!isEmailConfigured()) {
    logger.warn(`Email not sent to ${to}: SMTP settings are missing in .env`);
    return false;
  }
  if (!transporter) {
    const nodemailer = require('nodemailer');
    const port = parseInt(process.env.SMTP_PORT, 10) || 587;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST, port, secure: port === 465,
      auth: { user: process.env.SMTP_EMAIL, pass: process.env.SMTP_PASSWORD }
    });
  }
  await transporter.sendMail({
    from: `"${process.env.FROM_NAME || 'School ERP'}" <${process.env.FROM_EMAIL || process.env.SMTP_EMAIL}>`,
    to, subject, html, text
  });
  return true;
};

module.exports = { sendEmail, isEmailConfigured };
