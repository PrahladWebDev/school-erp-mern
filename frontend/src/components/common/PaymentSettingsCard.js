import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { schoolAPI, API_BASE } from '../../api';
import { Card } from './index';
import { Field } from './forms';
import { errMsg } from '../../utils/helpers';

const ON_OFF = [{ value: 'no', label: 'Off' }, { value: 'yes', label: 'On' }];
const toForm = (s) => ({ ...s, upiEnabled: s.upiEnabled ? 'yes' : 'no', razorpayEnabled: s.razorpayEnabled ? 'yes' : 'no', razorpayKeySecret: '', webhookSecret: '' });

// School Settings → Online Fee Payment. Saved secrets never come back to the browser.
export default function PaymentSettingsCard() {
  const [f, setF] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { schoolAPI.getPaymentSettings().then(r => setF(toForm(r.data.data.settings))).catch(err => toast.error(errMsg(err))); }, []);
  if (!f) return null;
  const set = (k) => (v) => setF(x => ({ ...x, [k]: v }));
  const save = async () => {
    setSaving(true);
    try {
      const { data } = await schoolAPI.savePaymentSettings({
        upiEnabled: f.upiEnabled === 'yes', upiId: f.upiId, upiName: f.upiName,
        razorpayEnabled: f.razorpayEnabled === 'yes', razorpayKeyId: f.razorpayKeyId, razorpayKeySecret: f.razorpayKeySecret, webhookSecret: f.webhookSecret
      });
      toast.success(data.message); setF(toForm(data.data.settings));
    } catch (err) { toast.error(errMsg(err), { duration: 6000 }); } finally { setSaving(false); }
  };
  const base = API_BASE.startsWith('http') ? API_BASE : `${window.location.origin}${API_BASE}`;
  const quiet = { fontSize: '0.95rem', color: 'var(--gray-500)' };
  return (
    <Card title="Online Fee Payment" className="mt-4" action={<button className="btn btn-primary btn-sm" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save Payment Settings'}</button>}>
      <p style={quiet}>The money goes straight to your school's own bank account.</p>
      <h4 style={{ margin: '4px 0 10px' }}>UPI QR Code</h4>
      <div className="form-grid">
        <Field label="UPI QR" value={f.upiEnabled} onChange={set('upiEnabled')} options={ON_OFF} hint="Parents enter the UTR number, and the office approves it in Fees" />
        <Field label="School's UPI ID" value={f.upiId} onChange={set('upiId')} placeholder="school@sbi" />
        <Field label="Name on the UPI account" full value={f.upiName} onChange={set('upiName')} />
      </div>
      <h4 style={{ margin: '14px 0 10px' }}>Razorpay {f.testMode && <span className="badge badge-warning">Test mode</span>}</h4>
      <div className="form-grid">
        <Field label="Razorpay payments" value={f.razorpayEnabled} onChange={set('razorpayEnabled')} options={ON_OFF} hint="Checked and recorded automatically" />
        <Field label="Key ID" value={f.razorpayKeyId} onChange={set('razorpayKeyId')} placeholder="rzp_live_..." autoComplete="off" />
        <Field label="Key Secret" type="password" autoComplete="new-password" value={f.razorpayKeySecret} onChange={set('razorpayKeySecret')} hint={f.hasSecret ? 'Saved. Leave blank to keep it.' : 'From the Razorpay dashboard, API Keys'} />
        <Field label="Webhook Secret" type="password" autoComplete="new-password" value={f.webhookSecret} onChange={set('webhookSecret')} hint={f.hasWebhookSecret ? 'Saved. Leave blank to keep it.' : 'Make up a long password and enter the same one in Razorpay'} />
      </div>
      <p style={quiet}>In the Razorpay dashboard, open Webhooks and add this address. Tick payment.authorized, payment.captured and order.paid.</p>
      <code style={{ display: 'block', overflowWrap: 'anywhere', fontSize: '0.92rem' }}>{base}{f.webhookPath}</code>
      {f.razorpayEnabled === 'yes' && !f.hasWebhookSecret && <div className="note note-warning mt-4">Without the webhook, a payment is missed when the parent closes the browser too early.</div>}
    </Card>
  );
}
