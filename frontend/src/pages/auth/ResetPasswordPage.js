import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { authAPI } from '../../api';
import { Field } from '../../components/common/forms';
import { errMsg } from '../../utils/helpers';

export default function ResetPasswordPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (form.password.length < 8) return toast.error('Password must be at least 8 characters');
    if (form.password !== form.confirm) return toast.error('Passwords do not match');
    setSaving(true);
    try { await authAPI.resetPassword(token, { newPassword: form.password }); toast.success('Password changed. Please log in.'); navigate('/login'); }
    catch (err) { toast.error(errMsg(err, 'Could not reset the password')); }
    finally { setSaving(false); }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: 'linear-gradient(135deg, var(--primary-dark), var(--primary))' }}>
      <form onSubmit={submit} className="card" style={{ width: '100%', maxWidth: 400, padding: 32 }}>
        <h2 style={{ fontSize: '1.4rem', marginBottom: 20 }}>Set a new password</h2>
        <Field label="New password" type="password" required autoComplete="new-password" value={form.password} onChange={v => setForm(f => ({ ...f, password: v }))} hint="At least 8 characters" />
        <Field label="Type it again" type="password" required autoComplete="new-password" value={form.confirm} onChange={v => setForm(f => ({ ...f, confirm: v }))} />
        <button className="btn btn-primary w-full" style={{ justifyContent: 'center' }} disabled={saving}>{saving ? 'Saving...' : 'Save Password'}</button>
        <div style={{ textAlign: 'center', marginTop: 16 }}><Link to="/login" style={{ color: 'var(--primary)', fontSize: '0.875rem' }}>Back to login</Link></div>
      </form>
    </div>
  );
}
