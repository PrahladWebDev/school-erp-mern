import React, { useState } from 'react';
import { useDispatch } from 'react-redux';
import toast from 'react-hot-toast';
import { authAPI } from '../../api';
import { fetchMe, logoutUser } from '../../store/slices/authSlice';
import AuthShell from '../common/AuthShell';
import { Field } from '../common/forms';
import { errMsg } from '../../utils/helpers';

// Shown instead of the app until a school-generated password is replaced
export default function ForcePasswordChange() {
  const dispatch = useDispatch();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const set = (k) => (v) => setForm(f => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    if (form.newPassword.length < 8) return toast.error('New password must be at least 8 characters');
    if (form.newPassword !== form.confirm) return toast.error('Passwords do not match');
    setSaving(true);
    try { await authAPI.changePassword(form); toast.success('Password saved'); await dispatch(fetchMe()); }
    catch (err) { toast.error(errMsg(err, 'Could not change the password')); setSaving(false); }
  };

  return (
    <AuthShell title="Set your own password" text="Your school gave you a temporary password. Choose a new one to continue.">
      <form onSubmit={submit}>
        <Field label="Temporary password" type="password" required autoComplete="current-password" value={form.currentPassword} onChange={set('currentPassword')} />
        <Field label="New password" type="password" required autoComplete="new-password" value={form.newPassword} onChange={set('newPassword')} hint="At least 8 characters" />
        <Field label="Type it again" type="password" required autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
        <button className="btn btn-primary btn-lg w-full" disabled={saving}>{saving ? 'Saving...' : 'Save and Continue'}</button>
        <button type="button" className="btn btn-ghost w-full mt-4" onClick={() => dispatch(logoutUser())}>Log out</button>
      </form>
    </AuthShell>
  );
}
