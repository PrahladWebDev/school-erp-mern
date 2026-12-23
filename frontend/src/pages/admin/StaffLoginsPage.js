import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { staffUserAPI } from '../../api';
import { Card, PageLoader, Modal } from '../../components/common';
import { Field, CredentialsModal } from '../../components/common/forms';
import { OFFICE_ROLES, ROLE_LABELS } from '../../utils/roles';
import { fmtDateTime, errMsg } from '../../utils/helpers';

const CAN = {
  accountant: 'Fees, accounting and payroll', librarian: 'Library',
  receptionist: 'Admissions, visitors, gate passes, helpdesk and card scanning', transport_manager: 'Transport routes and students'
};
const BLANK = { name: '', email: '', mobile: '', role: 'accountant' };

export default function StaffLoginsPage() {
  const [users, setUsers] = useState(null);
  const [form, setForm] = useState(null);
  const [creds, setCreds] = useState(null);
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => staffUserAPI.getAll().then(r => setUsers(r.data.data.users)).catch(err => { toast.error(errMsg(err)); setUsers([]); }), []);
  useEffect(() => { load(); }, [load]);

  const act = async (fn) => {
    setSaving(true);
    try {
      const { data } = await fn();
      toast.success(data.message); setForm(null); load();
      if (data.data.credentials) setCreds([{ ...data.data.credentials, role: ROLE_LABELS[data.data.credentials.role] }]);
    } catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const save = () => {
    if (!form.name.trim() || !form.email.trim()) return toast.error('Name and email are required');
    const { _id, name, email, mobile, role } = form;
    act(() => (_id ? staffUserAPI.update(_id, { name, mobile, role }) : staffUserAPI.create({ name, email, mobile, role })));
  };
  if (!users) return <PageLoader />;
  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Staff Logins</h1><p>Office staff see only their own pages. Teachers get their login on the Teachers page.</p></div>
        <button className="btn btn-primary" onClick={() => setForm(BLANK)}>+ Add Login</button>
      </div>
      <Card><div className="table-wrapper"><table>
        <thead><tr><th>Name</th><th>Role</th><th>Can open</th><th>Last login</th><th>Status</th><th /></tr></thead>
        <tbody>{users.map(u => <tr key={u._id}>
          <td><strong>{u.name}</strong><div style={{ fontSize: '0.78rem', color: 'var(--gray-500)' }}>{u.email}</div></td>
          <td>{ROLE_LABELS[u.role]}</td><td style={{ fontSize: '0.85rem' }}>{CAN[u.role]}</td><td>{fmtDateTime(u.lastLogin)}</td>
          <td><span className={`badge badge-${u.isActive ? 'success' : 'gray'}`}>{u.isActive ? 'Active' : 'Blocked'}</span></td>
          <td><div className="row-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => setForm({ ...u, mobile: u.mobile || '' })}>Edit</button>
            <button className="btn btn-ghost btn-sm" disabled={saving} onClick={() => window.confirm(`Create a new password for ${u.name}?`) && act(() => staffUserAPI.resetPassword(u._id))}>Reset Password</button>
            <button className="btn btn-ghost btn-sm" disabled={saving} onClick={() => act(() => staffUserAPI.update(u._id, { isActive: !u.isActive }))}>{u.isActive ? 'Block' : 'Unblock'}</button>
          </div></td></tr>)}
        {!users.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--gray-500)' }}>No office logins yet.</td></tr>}</tbody></table></div></Card>
      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?._id ? 'Edit Login' : 'Add Login'} footer={<><button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving...' : 'Save'}</button></>}>
        {form && <div className="form-grid">
          <Field label="Role" full value={form.role} onChange={v => setForm(f => ({ ...f, role: v }))} options={OFFICE_ROLES.map(r => ({ value: r, label: ROLE_LABELS[r] }))} hint={CAN[form.role]} />
          <Field label="Name" required value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} />
          <Field label="Mobile" type="tel" maxLength={10} value={form.mobile} onChange={v => setForm(f => ({ ...f, mobile: v }))} />
          <Field label="Email (used to log in)" required full type="email" disabled={!!form._id} value={form.email} onChange={v => setForm(f => ({ ...f, email: v }))} />
        </div>}
      </Modal>
      <CredentialsModal creds={creds} onClose={() => setCreds(null)} />
    </div>
  );
}
