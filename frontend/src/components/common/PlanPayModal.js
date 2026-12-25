import React from 'react';
import { Icon } from './Icon';
import { Modal } from './index';
import { inr, titleCase } from '../../utils/helpers';

// How a school pays for its plan. The plan starts only when the super admin
// records the payment on the Billing page, so nothing here says "paid".
export default function PlanPayModal({ data, onClose }) {
  const { amount, planName, cycle, schoolCode, info, upi } = data;
  const contact = [info.contactPhone, info.contactEmail].filter(Boolean);
  return (
    <Modal isOpen onClose={onClose} title="Pay for Your Plan" footer={<button className="btn btn-primary" onClick={onClose}>Done</button>}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ color: 'var(--gray-500)' }}>{planName} · {titleCase(cycle)}</div>
        <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{inr(amount)}</div>
        {upi && <>
          <img src={upi.qr} alt="UPI QR code" style={{ width: 220, maxWidth: '100%', background: '#fff', borderRadius: 8, margin: '8px auto', display: 'block' }} />
          <div translate="no"><strong>{info.upiName || info.businessName}</strong> · <code>{info.upiId}</code></div>
          <a className="btn btn-outline btn-sm" style={{ margin: '12px 0' }} href={upi.link}><Icon e="📱" size={16} /> Open UPI App</a>
        </>}
      </div>
      <div className="note note-info" style={{ marginTop: 12 }}>
        {upi ? 'After paying, send the UTR number and your school code to the ERP provider. Your plan starts when they record the payment.' : 'Please contact the ERP provider to pay. Your plan starts when they record the payment.'}
      </div>
      <p style={{ margin: 0 }}><span>School code</span>: <strong translate="no">{schoolCode}</strong>{contact.length > 0 && <><br /><span>ERP provider</span>: <span translate="no">{contact.join(' · ')}</span></>}</p>
    </Modal>
  );
}
