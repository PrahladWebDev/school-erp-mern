import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { authAPI } from '../../api';
import AuthShell from '../../components/common/AuthShell';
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
    <AuthShell title="Set a new password" text="At least 8 characters">
      <form onSubmit={submit}>
        <Field label="New password" type="password" required autoComplete="new-password" value={form.password} onChange={v => setForm(f => ({ ...f, password: v }))} />
        <Field label="Type it again" type="password" required autoComplete="new-password" value={form.confirm} onChange={v => setForm(f => ({ ...f, confirm: v }))} />
        <button className="btn btn-primary btn-lg w-full" disabled={saving}>{saving ? 'Saving...' : 'Save Password'}</button>
        <p className="auth-link"><Link to="/login">Back to login</Link></p>
      </form>
    </AuthShell>
  );
}
