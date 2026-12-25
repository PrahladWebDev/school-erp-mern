'use strict';

// Talks to Razorpay with one school's own keys, so the money goes to that school
const crypto = require('crypto');
const AppError = require('../utils/AppError');

const API = process.env.RAZORPAY_API_URL || 'https://api.razorpay.com/v1'; // changed only in tests

const call = async ({ keyId, keySecret }, method, path, body) => {
  let res, data;
  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`, 'Content-Type': 'application/json' },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(12000)
    });
    data = await res.json().catch(() => ({}));
  } catch {
    throw new AppError('Razorpay could not be reached. Please try again in a minute.', 503);
  }
  if (res.status === 401) throw new AppError('Razorpay did not accept the school\'s Key ID and Key Secret.', 400);
  if (!res.ok) throw new AppError(`Razorpay: ${data.error?.description || 'the request failed'}`, res.status >= 500 ? 503 : 400);
  return data;
};

const toPaise = (rupees) => Math.round(rupees * 100);

const checkKeys = (keys) => call(keys, 'GET', '/payments?count=1');
const createOrder = (keys, { amount, receipt, notes }) => call(keys, 'POST', '/orders', { amount: toPaise(amount), currency: 'INR', receipt, notes });
const getPayment = (keys, id) => call(keys, 'GET', `/payments/${encodeURIComponent(id)}`);
const orderPayments = async (keys, orderId) => (await call(keys, 'GET', `/orders/${encodeURIComponent(orderId)}/payments`)).items || [];
const capture = (keys, p) => call(keys, 'POST', `/payments/${encodeURIComponent(p.id)}/capture`, { amount: p.amount, currency: p.currency });

const signedBy = (secret, message, signature) => {
  const want = Buffer.from(crypto.createHmac('sha256', secret).update(message).digest('hex'));
  const got = Buffer.from(String(signature || ''));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
};

module.exports = { checkKeys, createOrder, getPayment, orderPayments, capture, signedBy, toPaise };
