'use strict';

// What people type in the login box: an email, or a mobile number in any common
// form (98765 43210, +91-9876543210, 09876543210). Neither → {}
const readLogin = (value) => {
  const s = String(value ?? '').trim().toLowerCase();
  if (s.includes('@')) return { email: s };
  const digits = s.replace(/[\s()+.-]/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(digits) ? { mobile: digits } : {};
};

// Logins of people without an email look like parent.9876543210@SCHOOLCODE.school
const isMadeUpEmail = (user) => !!user.schoolCode && user.email.endsWith(`@${user.schoolCode.toLowerCase()}.school`);

module.exports = { readLogin, isMadeUpEmail };
