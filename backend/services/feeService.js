'use strict';

const { round2, fullName } = require('../utils/helpers');
const { sessionRange, todayKey, dayKey, DAY_MS } = require('../utils/dates');
const { nextSeq, maxSuffix, yy } = require('../utils/counter');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Turn one fee item into the instalments a student actually owes.
 * monthly → 12, quarterly → 4, otherwise 1. A student who joined in the middle
 * of the session is not charged for the months before joining.
 */
const buildInstalments = ({ item, academicYear, startMonth = 4, dueDay = 10, dueDate, joinedOn }) => {
  const step = { monthly: 1, quarterly: 3 }[item.frequency];
  const label = item.label;
  const session = sessionRange(academicYear, startMonth);
  if (!step || !session) return [{ label, period: '', amount: item.amount, dueDate: dueDate || item.dueDate || undefined }];

  const joined = joinedOn ? new Date(joinedOn) : null;
  const joinedMidway = joined && joined > session.start && joined < session.end;
  const out = [];
  for (let i = 0; i < 12; i += step) {
    const first = new Date(Date.UTC(session.start.getUTCFullYear(), session.start.getUTCMonth() + i, 1));
    const end = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + step, 1));
    if (joinedMidway && end <= joined) continue;
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + step - 1, 1));
    const name = (d) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    const period = step === 1 ? name(first) : `${MONTHS[first.getUTCMonth()]}-${name(last)}`;
    out.push({
      label: `${label} (${period})`, period, amount: item.amount,
      dueDate: new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), dueDay))
    });
  }
  return out;
};

// Share a discount across instalments in proportion, to the exact paisa
const spreadDiscount = (rows, discount) => {
  const total = rows.reduce((s, r) => s + r.amount, 0);
  let left = round2(discount);
  return rows.map((r, i) => {
    const share = i === rows.length - 1 ? left : Math.min(left, round2(total ? discount * r.amount / total : 0));
    left = round2(left - share);
    return { ...r, discount: share };
  });
};

// Fields every fee record copies from the student
const studentFields = (s) => ({
  studentId: s._id,
  studentName: fullName(s),
  admissionNumber: s.admissionNumber,
  classId: s.class?._id || s.class,
  className: s.class?.name,
  section: s.section
});

// Pending/partial records whose due date has passed become overdue
const refreshOverdue = (FeePayment) => FeePayment.updateMany(
  { status: { $in: ['pending', 'partial'] }, dueAmount: { $gt: 0 }, dueDate: { $lt: todayKey() } },
  { $set: { status: 'overdue' } }
);

// Late fee the school's rule suggests today; the cashier can change it
const suggestLateFee = (fee, settings = {}) => {
  if (!fee.dueDate || !(fee.dueAmount > 0) || !settings.lateFeeAmount || !settings.lateFeeType || settings.lateFeeType === 'none') return 0;
  const days = Math.floor((todayKey() - dayKey(fee.dueDate)) / DAY_MS) - (settings.graceDays || 0);
  if (days <= 0) return 0;
  let amount = settings.lateFeeType === 'flat' ? settings.lateFeeAmount : settings.lateFeeAmount * days;
  if (settings.lateFeeMax) amount = Math.min(amount, settings.lateFeeMax);
  return Math.max(0, round2(amount - (fee.lateFee || 0)));
};

const nextReceiptNumber = async (tenantDb) => {
  const { FeePayment, Receipt } = tenantDb;
  const prefix = `RCP${yy()}`;
  const seq = await nextSeq(FeePayment.db, `receipt-${yy()}`, async () => {
    const rx = new RegExp(`^${prefix}`);
    const [a, b] = await Promise.all([
      FeePayment.distinct('paymentHistory.receiptNumber', { 'paymentHistory.receiptNumber': rx }),
      Receipt.distinct('receiptNumber', { receiptNumber: rx })
    ]);
    return maxSuffix([...a, ...b], prefix);
  });
  return `${prefix}${String(seq).padStart(6, '0')}`;
};

module.exports = { buildInstalments, spreadDiscount, studentFields, refreshOverdue, suggestLateFee, nextReceiptNumber };
