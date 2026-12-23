import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useParams, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { feesAPI, studentAPI } from '../../api';
import { Card, PageLoader, Modal } from '../../components/common';
import { Field, StudentPicker } from '../../components/common/forms';
import { inr, fmtDate, fmtDateTime, downloadPdf, errMsg, titleCase, nameOf } from '../../utils/helpers';

const STATUS_COLOR = { paid: 'success', partial: 'warning', pending: 'info', overdue: 'danger', waived: 'gray' };
const MODES = ['cash', 'upi', 'online', 'bank_transfer', 'cheque', 'dd'].map(m => ({ value: m, label: titleCase(m) }));
const EMPTY = { paymentMode: 'cash', transactionId: '', chequeNumber: '', bankName: '', remarks: '' };

// Fee counter: tick the fees being paid, take one payment, print one receipt
export default function FeeCollectionPage() {
  const isAdmin = useSelector(s => s.auth.user?.role) === 'school_admin'; // concession and cancelling
  const { studentId } = useParams();
  const navigate = useNavigate();
  const [student, setStudent] = useState(null);
  const [data, setData] = useState({ fees: [], receipts: [], summary: {} });
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState({}); // feeId → { amount, lateFee }
  const [pay, setPay] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [showPaid, setShowPaid] = useState(false);
  const [concession, setConcession] = useState(null);

  const load = useCallback(async (id) => {
    const { data: res } = await feesAPI.getStudentFees(id);
    setData(res.data);
    setPicked({});
  }, []);

  useEffect(() => {
    if (!studentId) { setStudent(null); setData({ fees: [], receipts: [], summary: {} }); return; }
    setLoading(true);
    Promise.all([studentAPI.getById(studentId), load(studentId)])
      .then(([r]) => setStudent(r.data.data.student))
      .catch(err => toast.error(errMsg(err, 'Failed to load student')))
      .finally(() => setLoading(false));
  }, [studentId, load]);

  const open = data.fees.filter(f => f.dueAmount > 0);
  const closed = data.fees.filter(f => !(f.dueAmount > 0));
  const add = (f) => ({ amount: String(+(f.dueAmount + f.suggestedLateFee).toFixed(2)), lateFee: String(f.suggestedLateFee || 0) });
  const toggle = (f) => setPicked(p => {
    const next = { ...p };
    if (next[f._id]) delete next[f._id]; else next[f._id] = add(f);
    return next;
  });
  const pickAll = (list) => setPicked(Object.fromEntries(list.map(f => [f._id, add(f)])));
  const setRow = (f, key, value) => setPicked(p => {
    const row = { ...p[f._id], [key]: value };
    if (key === 'lateFee') row.amount = String(+(f.dueAmount + (Number(value) || 0)).toFixed(2));
    return { ...p, [f._id]: row };
  });
  const total = Object.values(picked).reduce((s, r) => s + (Number(r.amount) || 0), 0);

  const receipt = (no) => downloadPdf(feesAPI.getReceipt(no), `${no}.pdf`).catch(err => toast.error(errMsg(err, 'Could not open the receipt')));

  const collect = async () => {
    const items = Object.entries(picked).map(([feePaymentId, r]) => ({ feePaymentId, amount: Number(r.amount), lateFee: Number(r.lateFee) || 0 }));
    if (items.some(i => !(i.amount > 0))) return toast.error('Enter an amount for every ticked fee');
    if (['upi', 'online', 'bank_transfer'].includes(pay.paymentMode) && !pay.transactionId.trim()) return toast.error('Enter the transaction ID');
    if (['cheque', 'dd'].includes(pay.paymentMode) && !pay.chequeNumber.trim()) return toast.error('Enter the cheque or DD number');
    setSaving(true);
    try {
      const { data: res } = await feesAPI.collectMultiple({ studentId, items, ...pay });
      toast.success(`Collected ${inr(res.data.receipt.totalAmount)}. Receipt ${res.data.receiptNumber}`);
      setPay(EMPTY);
      receipt(res.data.receiptNumber);
      await load(studentId);
    } catch (err) { toast.error(errMsg(err, 'Payment failed')); }
    finally { setSaving(false); }
  };

  const cancelReceipt = async (no) => {
    const reason = window.prompt(`Cancel receipt ${no}? The amount becomes due again.\n\nReason:`);
    if (!reason?.trim()) return;
    try { const { data: r } = await feesAPI.cancelReceipt(no, reason); toast.success(r.message); load(studentId); }
    catch (err) { toast.error(errMsg(err)); }
  };

  const saveConcession = async () => {
    try {
      await feesAPI.setConcession(concession.id, { discount: Number(concession.discount) || 0, reason: concession.reason });
      toast.success('Concession saved'); setConcession(null); load(studentId);
    } catch (err) { toast.error(errMsg(err)); }
  };
  const removeFee = async (f) => {
    if (!window.confirm(`Remove "${f.feeLabel}" from this student?`)) return;
    try { await feesAPI.deleteFee(f._id); load(studentId); } catch (err) { toast.error(errMsg(err)); }
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Collect Fee</h1><p>Tick the fees being paid. All of them go on one receipt.</p></div>
        <button className="btn btn-ghost" onClick={() => navigate('/admin/fees')}>← Fees</button>
      </div>

      <Card><StudentPicker value={student} onChange={s => navigate(s ? `/admin/fees/collect/${s._id}` : '/admin/fees/collect')} /></Card>

      {loading ? <PageLoader /> : student && studentId && <>
        <div className="grid-3 mt-4 mb-4">
          <div className="stat-card"><div className="stat-info"><div className="stat-value" style={{ color: 'var(--danger)' }}>{inr(data.summary.dueAmount)}</div><div className="stat-label">Total due</div></div></div>
          <div className="stat-card"><div className="stat-info"><div className="stat-value">{inr(data.summary.overdueAmount)}</div><div className="stat-label">Overdue today</div></div></div>
          <div className="stat-card"><div className="stat-info"><div className="stat-value" style={{ color: 'var(--success)' }}>{inr(data.summary.paidAmount)}</div><div className="stat-label">Paid so far</div></div></div>
        </div>

        <Card title={`Unpaid fees of ${nameOf(student)}`} action={open.length > 0 && (
          <div className="row-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => pickAll(open.filter(f => f.status === 'overdue'))}>Tick overdue</button>
            <button className="btn btn-ghost btn-sm" onClick={() => pickAll(open)}>Tick all</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setPicked({})}>Clear</button>
          </div>)}>
          {!open.length ? <p style={{ color: 'var(--gray-500)', textAlign: 'center', padding: 20 }}>{data.fees.length ? 'Nothing is due.' : 'No fee is assigned to this student yet. Use Fees → Assign Fee.'}</p> : (
            <div className="table-wrapper"><table>
              <thead><tr><th /><th>Fee</th><th>Due date</th><th>Status</th><th>Due</th><th>Late fee</th><th>Pay now</th><th /></tr></thead>
              <tbody>{open.map(f => {
                const row = picked[f._id];
                return (
                  <tr key={f._id}>
                    <td><input type="checkbox" checked={!!row} onChange={() => toggle(f)} aria-label={`Pay ${f.feeLabel}`} /></td>
                    <td><strong>{f.feeLabel || titleCase(f.feeType)}</strong>
                      <div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{inr(f.totalAmount)}{f.discount > 0 && ` − ${inr(f.discount)} concession`}{f.paidAmount > 0 && ` · ${inr(f.paidAmount)} paid`} · {f.academicYear}</div></td>
                    <td>{fmtDate(f.dueDate)}</td>
                    <td><span className={`badge badge-${STATUS_COLOR[f.status]}`}>{f.status}</span></td>
                    <td><strong>{inr(f.dueAmount)}</strong></td>
                    <td>{row ? <input className="form-input" style={{ width: 90 }} type="number" min="0" value={row.lateFee} aria-label="Late fee" onChange={e => setRow(f, 'lateFee', e.target.value)} /> : (f.suggestedLateFee ? inr(f.suggestedLateFee) : '—')}</td>
                    <td>{row && <input className="form-input" style={{ width: 110 }} type="number" min="1" value={row.amount} aria-label="Amount to pay" onChange={e => setRow(f, 'amount', e.target.value)} />}</td>
                    <td><div className="row-actions">
                      {isAdmin && <button className="edit-only btn btn-ghost btn-sm" onClick={() => setConcession({ id: f._id, label: f.feeLabel, discount: f.discount || '', reason: f.discountReason || '' })}>Concession</button>}
                      {isAdmin && !f.paymentHistory?.length && <button className="edit-only btn btn-ghost btn-sm" aria-label={`Remove ${f.feeLabel}`} onClick={() => removeFee(f)}><Icon e="✕" size={16} /></button>}
                    </div></td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}

          {Object.keys(picked).length > 0 && (
            <div style={{ borderTop: '1px solid var(--gray-200)', marginTop: 16, paddingTop: 16 }}>
              <div className="form-grid">
                <Field label="Payment mode" value={pay.paymentMode} onChange={v => setPay(p => ({ ...p, paymentMode: v }))} options={MODES} />
                {['upi', 'online', 'bank_transfer'].includes(pay.paymentMode) && <Field label="Transaction ID" required value={pay.transactionId} onChange={v => setPay(p => ({ ...p, transactionId: v }))} />}
                {['cheque', 'dd'].includes(pay.paymentMode) && <>
                  <Field label="Cheque / DD number" required value={pay.chequeNumber} onChange={v => setPay(p => ({ ...p, chequeNumber: v }))} />
                  <Field label="Bank" value={pay.bankName} onChange={v => setPay(p => ({ ...p, bankName: v }))} />
                </>}
                <Field label="Remarks" value={pay.remarks} onChange={v => setPay(p => ({ ...p, remarks: v }))} />
              </div>
              <button className="btn btn-primary btn-lg" onClick={collect} disabled={saving}>{saving ? 'Saving...' : `Collect ${inr(total)}`}</button>
            </div>
          )}
        </Card>

        {data.receipts.length > 0 && (
          <Card title="Receipts" className="mt-4">
            <div className="table-wrapper"><table>
              <thead><tr><th>Receipt</th><th>Date</th><th>For</th><th>Mode</th><th>Amount</th><th /></tr></thead>
              <tbody>{data.receipts.map(r => (
                <tr key={r._id} style={r.status === 'cancelled' ? { opacity: 0.6 } : undefined}>
                  <td><strong>{r.receiptNumber}</strong></td><td>{fmtDateTime(r.paymentDate)}</td>
                  <td style={{ fontSize: '0.92rem' }}>{r.items.map(i => i.label).join(', ')}</td>
                  <td>{titleCase(r.paymentMode)}</td><td><strong>{inr(r.totalAmount)}</strong></td>
                  <td><div className="row-actions">
                    <button className="btn btn-ghost btn-sm" onClick={() => receipt(r.receiptNumber)}><Icon e="📄" size={16} /> PDF</button>
                    {r.status === 'cancelled' ? <span className="badge badge-danger" title={r.cancelReason}>Cancelled</span>
                      : isAdmin && <button className="edit-only btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => cancelReceipt(r.receiptNumber)}>Cancel</button>}
                  </div></td>
                </tr>
              ))}</tbody>
            </table></div>
          </Card>
        )}

        {closed.length > 0 && (
          <Card title={`Cleared fees (${closed.length})`} className="mt-4" action={<button className="btn btn-ghost btn-sm" onClick={() => setShowPaid(v => !v)}>{showPaid ? 'Hide' : 'Show'}</button>}>
            {showPaid && closed.map(f => (
              <div key={f._id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: '0.97rem' }}>
                <span>{f.feeLabel || titleCase(f.feeType)} · {f.academicYear}</span>
                <span>{inr(f.paidAmount)} <span className={`badge badge-${STATUS_COLOR[f.status]}`}>{f.status}</span></span>
              </div>
            ))}
          </Card>
        )}
      </>}

      <Modal isOpen={!!concession} onClose={() => setConcession(null)} title={`Concession: ${concession?.label}`} footer={<>
        <button className="btn btn-ghost" onClick={() => setConcession(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={saveConcession}>Save</button></>}>
        {concession && <>
          <Field label="Concession amount (₹)" type="number" min="0" value={concession.discount} onChange={v => setConcession(c => ({ ...c, discount: v }))} />
          <Field label="Reason" value={concession.reason} onChange={v => setConcession(c => ({ ...c, reason: v }))} placeholder="Staff child, sibling, RTE..." />
        </>}
      </Modal>
    </div>
  );
}
