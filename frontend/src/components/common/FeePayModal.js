import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Icon } from './Icon';
import { Modal } from './index';
import { feesAPI } from '../../api';
import { inr, errMsg, downloadPdf } from '../../utils/helpers';

let script; // Razorpay's window, loaded only when somebody pays
const loadRazorpay = () => {
  if (window.Razorpay) return Promise.resolve();
  script = script || new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = resolve;
    s.onerror = () => { s.remove(); script = null; reject(new Error('Razorpay could not be opened. Check the internet and try again.')); };
    document.body.appendChild(s);
  });
  return script;
};

/**
 * Pay school fees. UPI: QR → UTR → the office approves. Razorpay: the server
 * checks the payment and makes the receipt. Nothing here decides that a fee is paid.
 */
export default function FeePayModal({ studentId, fees, options, onClose, onChanged }) {
  const [chosen, setChosen] = useState(fees.map(f => f._id));
  const [method, setMethod] = useState(options.razorpay ? 'razorpay' : 'upi');
  const [step, setStep] = useState('choose'); // choose → qr → sent, or choose → done
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState(null);
  const [utr, setUtr] = useState('');
  const [result, setResult] = useState(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const picked = fees.filter(f => chosen.includes(f._id));
  const total = picked.reduce((s, f) => s + f.dueAmount + (f.suggestedLateFee || 0), 0);
  const show = (payment) => {
    onChanged();
    if (!alive.current) return;
    setBusy(false);
    if (['paid', 'review'].includes(payment.status)) { setResult(payment); setStep('done'); }
  };

  const razorpay = async () => {
    const [{ data }] = await Promise.all([feesAPI.startRazorpay(studentId, chosen), loadRazorpay()]);
    const o = data.data;
    let paid = false;
    const box = new window.Razorpay({
      key: o.keyId, order_id: o.orderId, amount: o.paise, currency: 'INR', name: o.schoolName,
      description: `School fees ${o.reference}`, prefill: o.prefill, theme: { color: '#0f3a2b' },
      handler: async (r) => {
        paid = true;
        try { show((await feesAPI.verifyRazorpay(o.id, r)).data.data.payment); }
        catch (err) { onChanged(); toast.error(errMsg(err, 'Your payment is being checked. Please do not pay again.'), { duration: 9000 }); onClose(); }
      },
      // Closed: some UPI apps finish after the window is gone, so ask once
      modal: { ondismiss: async () => { if (!paid) { try { show((await feesAPI.checkOnline(o.id)).data.data.payment); } catch { if (alive.current) setBusy(false); } } } }
    });
    box.open();
  };

  const next = async () => {
    if (!chosen.length) return toast.error('Select at least one fee');
    setBusy(true);
    try {
      if (method === 'razorpay') return await razorpay();
      setQr((await feesAPI.startUpi(studentId, chosen)).data.data);
      setStep('qr'); setBusy(false);
    } catch (err) { toast.error(err.response ? errMsg(err) : err.message); setBusy(false); }
    return undefined;
  };
  const sendUtr = async () => {
    if (!/^\d{12}$/.test(utr.replace(/\s/g, ''))) return toast.error('The UTR number has 12 digits');
    setBusy(true);
    try { await feesAPI.sendUtr(qr.id, utr); setStep('sent'); onChanged(); } catch (err) { toast.error(errMsg(err), { duration: 6000 }); }
    setBusy(false);
    return undefined;
  };
  const toggle = (id) => setChosen(c => (c.includes(id) ? c.filter(x => x !== id) : [...c, id]));

  if (step === 'done') {
    const paid = result.status === 'paid';
    return (
      <Modal isOpen onClose={onClose} title={paid ? 'Payment Successful' : 'Payment Received'} footer={<>
        {paid && <button className="btn btn-outline" onClick={() => downloadPdf(feesAPI.getReceipt(result.receiptNumber), `${result.receiptNumber}.pdf`).catch(err => toast.error(errMsg(err)))}><Icon e="📄" size={16} /> Download Receipt</button>}
        <button className="btn btn-primary" onClick={onClose}>Done</button></>}>
        <div style={{ textAlign: 'center', padding: '12px 0' }}>
          {paid && <div className="pay-tick" aria-hidden="true"><Icon e="✓" size={16} /></div>}
          <div style={{ fontSize: '1.8rem', fontWeight: 700, margin: '14px 0 4px' }}>{inr(result.amount)}</div>
          {paid ? <div style={{ color: 'var(--gray-500)' }}><span>Receipt</span> {result.receiptNumber}</div>
            : <div className="note note-warning" style={{ marginTop: 16, textAlign: 'left' }}>Your money was received. The school office will update the fee. Please do not pay again.</div>}
        </div>
      </Modal>
    );
  }
  if (step === 'sent') {
    return (
      <Modal isOpen onClose={onClose} title="Waiting for Approval" footer={<button className="btn btn-primary" onClick={onClose}>Done</button>}>
        <div className="note note-info">The school office will check this UTR in its bank account. The fee shows as paid, with a receipt, after they approve it.</div>
        <p style={{ margin: 0 }}><strong>{inr(qr.amount)}</strong> · UTR {utr.replace(/\s/g, '')}</p>
      </Modal>
    );
  }
  if (step === 'qr') {
    return (
      <Modal isOpen onClose={onClose} title="Pay by UPI" footer={<>
        <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-primary" onClick={sendUtr} disabled={busy}>{busy ? 'Sending...' : 'I Have Paid'}</button></>}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{inr(qr.amount)}</div>
          <img src={qr.qr} alt="UPI QR code" style={{ width: 220, maxWidth: '100%', background: '#fff', borderRadius: 8, margin: '8px auto', display: 'block' }} />
          <div translate="no"><strong>{qr.upiName}</strong> · <code>{qr.upiId}</code></div>
          <a className="btn btn-outline btn-sm" style={{ margin: '12px 0' }} href={qr.link}><Icon e="📱" size={16} /> Open UPI App</a>
        </div>
        <ol style={{ margin: '4px 0 14px 18px', lineHeight: 1.7 }}>
          <li>Scan the QR with any UPI app and pay the exact amount.</li>
          <li>Copy the 12-digit UTR number from the payment details.</li>
          <li>Enter it below. The office checks it and approves.</li>
        </ol>
        <label className="form-label">UTR number
          <input className="form-input" inputMode="numeric" autoComplete="off" maxLength={16} value={utr} onChange={e => setUtr(e.target.value.replace(/[^\d ]/g, ''))} placeholder="123456789012" />
        </label>
      </Modal>
    );
  }
  return (
    <Modal isOpen onClose={() => !busy && onClose()} title="Pay Online" footer={<>
      <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="btn btn-primary" onClick={next} disabled={busy || !chosen.length}>{busy ? 'Processing...' : <>Pay {inr(total)}</>}</button></>}>
      <div style={{ maxHeight: 260, overflowY: 'auto', marginBottom: 16 }}>
        {fees.map(f => (
          <label key={f._id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 2px', borderBottom: '1px solid var(--gray-100)' }}>
            {fees.length > 1 && <input type="checkbox" checked={chosen.includes(f._id)} disabled={busy} onChange={() => toggle(f._id)} />}
            <span style={{ flex: 1 }}>{f.feeLabel || 'Fee'}{f.suggestedLateFee > 0 && <span style={{ display: 'block', fontSize: '0.88rem', color: 'var(--danger)' }}>Includes late fee {inr(f.suggestedLateFee)}</span>}</span>
            <strong>{inr(f.dueAmount + (f.suggestedLateFee || 0))}</strong>
          </label>
        ))}
      </div>
      <div role="radiogroup" aria-label="Payment method" style={{ display: 'grid', gap: 8 }}>
        {[['razorpay', '💳', 'UPI, Card or Net Banking', 'The receipt comes at once'], ['upi', '📱', 'UPI QR Code', 'The office approves it after checking the bank']].filter(([k]) => options[k]).map(([k, icon, name, hint]) => (
          <label key={k} className={`pay-method ${method === k ? 'on' : ''}`}>
            <input type="radio" name="pay-method" checked={method === k} disabled={busy} onChange={() => setMethod(k)} />
            <Icon e={icon} /><span><strong style={{ display: 'block' }}>{name}</strong><span style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{hint}</span></span>
          </label>
        ))}
      </div>
      {method === 'razorpay' && options.testMode && <div className="note note-warning" style={{ marginTop: 14 }}>Test mode: no real money is taken.</div>}
    </Modal>
  );
}
