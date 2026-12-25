import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Icon } from '../../components/common/Icon';
import { feesAPI } from '../../api';
import { Card, PageLoader, Pagination, Modal } from '../../components/common';
import { Field } from '../../components/common/forms';
import { inr, fmtDateTime, errMsg, downloadPdf } from '../../utils/helpers';

export const ONLINE_STATUS = {
  created: ['Not completed', 'gray'], pending: ['Waiting for approval', 'warning'], processing: ['Being recorded', 'info'],
  paid: ['Paid', 'success'], rejected: ['Rejected', 'danger'], review: ['Needs attention', 'danger']
};
const VIEWS = [['waiting', 'To check'], ['paid', 'Paid'], ['rejected', 'Rejected'], ['all', 'All']];

// Fees → Online Payments: the office checks each UTR in the bank, then approves
export default function OnlinePayments() {
  const [view, setView] = useState('waiting');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [ask, setAsk] = useState(null); // { type: 'approve' | 'reject', p }
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => feesAPI.getOnline({ status: view, page }).then(r => setData(r.data.data))
    .catch(err => { toast.error(errMsg(err, 'Failed to load payments')); setData({ payments: [], pagination: {} }); }), [view, page]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn) => {
    setBusy(true);
    try { toast.success((await fn()).data.message); setAsk(null); } catch (err) { toast.error(errMsg(err), { duration: 7000 }); }
    setBusy(false); load();
  };
  if (!data) return <PageLoader />;
  const p = ask?.p;
  return (
    <Card title="Online Payments" action={<div className="seg">{VIEWS.map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => { setView(k); setPage(1); }}>{l}</button>)}</div>}>
      {view === 'waiting' && <div className="note note-info">Approve a UPI payment only after you see the same UTR and amount in the school's bank account. A screenshot is not proof.</div>}
      <div className="table-wrapper"><table>
        <thead><tr><th>Date</th><th>Student</th><th>For</th><th>UTR / Payment ID</th><th>Amount</th><th>Status</th><th /></tr></thead>
        <tbody>
          {data.payments.map(x => {
            const [label, color] = ONLINE_STATUS[x.status];
            const waiting = ['pending', 'review'].includes(x.status);
            return (
              <tr key={x._id}>
                <td>{fmtDateTime(x.submittedAt || x.createdAt)}<div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{x.reference}</div></td>
                <td><strong>{x.studentName}</strong><div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{x.admissionNumber} · {x.className} {x.section}</div></td>
                <td style={{ fontSize: '0.92rem' }}>{x.items.map(i => i.label).join(', ')}</td>
                <td><code>{x.utr || x.paymentId || '—'}</code><div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{x.method === 'upi' ? 'UPI QR' : 'Razorpay'}</div></td>
                <td><strong>{inr(x.amount)}</strong></td>
                <td><span className={`badge badge-${color}`}>{label}</span>{x.note && <div style={{ fontSize: '0.88rem', color: 'var(--danger)' }}>{x.note}</div>}{x.reviewedByName && <div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{x.reviewedByName}</div>}</td>
                <td><div className="row-actions">
                  {waiting && <button className="edit-only btn btn-primary btn-sm" disabled={busy} onClick={() => setAsk({ type: 'approve', p: x })}>{x.status === 'review' ? 'Try Again' : 'Approve'}</button>}
                  {waiting && <button className="edit-only btn btn-ghost btn-sm" disabled={busy} onClick={() => { setReason(''); setAsk({ type: 'reject', p: x }); }}>{x.status === 'review' ? 'Refunded' : 'Reject'}</button>}
                  {x.status === 'created' && x.method === 'razorpay' && <button className="edit-only btn btn-ghost btn-sm" disabled={busy} onClick={() => act(() => feesAPI.checkOnline(x._id))}>Check</button>}
                  {x.receiptNumber && <button className="btn btn-ghost btn-sm" onClick={() => downloadPdf(feesAPI.getReceipt(x.receiptNumber), `${x.receiptNumber}.pdf`).catch(err => toast.error(errMsg(err)))}><Icon e="📄" size={16} /> PDF</button>}
                </div></td>
              </tr>
            );
          })}
          {!data.payments.length && <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--gray-500)', padding: 32 }}>{view === 'waiting' ? 'No payments to check.' : 'No payments here.'}</td></tr>}
        </tbody>
      </table></div>
      <Pagination page={page} pages={data.pagination.pages} onPage={setPage} />

      <Modal isOpen={ask?.type === 'approve'} onClose={() => setAsk(null)} title="Approve Payment" footer={<>
        <button className="btn btn-ghost" onClick={() => setAsk(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={busy} onClick={() => act(() => feesAPI.approveOnline(p._id))}>{busy ? 'Saving...' : 'Approve'}</button></>}>
        {p && <><div style={{ fontSize: '1.6rem', fontWeight: 700 }}>{inr(p.amount)}</div>
          <p>{p.studentName} · <code>{p.utr || p.paymentId}</code></p>
          <div className="note note-warning">{p.method === 'upi' ? 'Have you seen this UTR and this exact amount in the bank account? Approving marks the fee as paid and makes the receipt.' : 'Razorpay already has this money. This tries to update the fee again.'}</div></>}
      </Modal>
      <Modal isOpen={ask?.type === 'reject'} onClose={() => setAsk(null)} title={p?.status === 'review' ? 'Mark as Refunded' : 'Reject Payment'} footer={<>
        <button className="btn btn-ghost" onClick={() => setAsk(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || !reason.trim()} onClick={() => act(() => feesAPI.rejectOnline(p._id, reason))}>{busy ? 'Saving...' : 'Save'}</button></>}>
        {p?.status === 'review' && <div className="note note-warning">Return the money in the Razorpay dashboard first. This only closes the entry here.</div>}
        <Field label="Reason (the parent sees this)" required value={reason} onChange={setReason} placeholder={p?.status === 'review' ? 'Paid twice, money returned' : 'This UTR is not in our bank account'} />
      </Modal>
    </Card>
  );
}
