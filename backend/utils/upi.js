'use strict';

const QRCode = require('qrcode');

const UPI_ID = /^[a-zA-Z0-9._-]{2,100}@[a-zA-Z][a-zA-Z0-9]{1,49}$/;

// QR and link that open any UPI app with the amount filled in
const upiQr = async ({ upiId, name, amount, note }) => {
  const q = { pa: upiId, pn: name, am: Number(amount).toFixed(2), cu: 'INR', tn: note };
  // UPI apps want %20, not the + that URLSearchParams makes
  const link = `upi://pay?${Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%40/g, '@')}`).join('&')}`;
  return { link, qr: await QRCode.toDataURL(link, { margin: 1, width: 440 }) };
};

module.exports = { UPI_ID, upiQr };
