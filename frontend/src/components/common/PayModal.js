import { Icon } from './Icon';
import React, { useEffect, useRef, useState } from 'react';
import { Modal } from './index';
import { inr } from '../../utils/helpers';

const METHODS = [['upi', '📱', 'UPI'], ['card', '💳', 'Card'], ['netbanking', '🏦', 'Net Banking']];

/**
 * Pay button screen. No payment gateway is connected, so no money moves and
 * nothing is saved: the balance changes only when the office records a payment.
 * To go live, replace the timer in `pay` with the gateway call and let the
 * SERVER record the payment after it verifies it.
 */
export default function PayModal({ open, amount, label, onClose }) {
  const [method, setMethod] = useState('upi');
  const [step, setStep] = useState('choose'); // choose → paying → done
  const timer = useRef();
  useEffect(() => { if (open) setStep('choose'); return () => clearTimeout(timer.current); }, [open]);

  const pay = () => { setStep('paying'); timer.current = setTimeout(() => setStep('done'), 1500); };

  if (step === 'done') {
    return (
      <Modal isOpen={open} onClose={onClose} title="Payment Successful" footer={<button className="btn btn-primary" onClick={onClose}>Done</button>}>
        <div style={{ textAlign: 'center', padding: '12px 0' }}>
          <div className="pay-tick" aria-hidden="true"><Icon e="✓" size={16} /></div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700, margin: '14px 0 4px' }}>{inr(amount)}</div>
          <div style={{ color: 'var(--gray-500)' }}>{label}</div>
          <div className="note note-info" style={{ marginTop: 18, textAlign: 'left' }}>This is a demo payment. No money was taken, so the balance stays the same until the office records the payment.</div>
        </div>
      </Modal>
    );
  }
  return (
    <Modal isOpen={open} onClose={() => step !== 'paying' && onClose()} title="Pay Online" footer={<>
      <button className="btn btn-ghost" onClick={onClose} disabled={step === 'paying'}>Cancel</button>
      <button className="btn btn-primary" onClick={pay} disabled={step === 'paying'}>{step === 'paying' ? 'Processing...' : <>Pay {inr(amount)}</>}</button></>}>
      <div style={{ textAlign: 'center', marginBottom: 18 }}>
        <div style={{ color: 'var(--gray-500)', fontSize: '0.97rem' }}>{label}</div>
        <div style={{ fontSize: '2rem', fontWeight: 700 }}>{inr(amount)}</div>
      </div>
      <div role="radiogroup" aria-label="Payment method" style={{ display: 'grid', gap: 8 }}>
        {METHODS.map(([key, icon, name]) => (
          <label key={key} className={`pay-method ${method === key ? 'on' : ''}`}>
            <input type="radio" name="pay-method" checked={method === key} disabled={step === 'paying'} onChange={() => setMethod(key)} />
            <Icon e={icon} /><strong>{name}</strong>
          </label>
        ))}
      </div>
    </Modal>
  );
}
