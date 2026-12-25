import React, { useEffect, useState } from 'react';
import { Icon } from './Icon';
import toast from 'react-hot-toast';
import { studentAPI, parentAPI } from '../../api';
import { Modal, Avatar } from './index';
import { nameOf } from '../../utils/helpers';

// ─── Labelled input / select / textarea ────────────────────────────────────────
export function Field({ label, value, onChange, type = 'text', options, required, full, placeholder, hint, ...rest }) {
  const common = { value: value ?? '', onChange: e => onChange(e.target.value), required, placeholder, ...rest };
  return (
    <div className="form-group" style={full ? { gridColumn: '1/-1' } : undefined}>
      <label className="form-label">{label}{required && <span className="required"> *</span>}
        {options ? (
          <select className="form-select" {...common}>
            {options.map(o => (typeof o === 'object'
              ? <option key={o.value} value={o.value}>{o.label}</option>
              : <option key={o} value={o}>{o}</option>))}
          </select>
        ) : type === 'textarea'
          ? <textarea className="form-input" rows={3} {...common} />
          : <input className="form-input" type={type} {...common} />}
      </label>
      {hint && <div style={{ fontSize: '0.88rem', color: 'var(--gray-400)', marginTop: 4 }}>{hint}</div>}
    </div>
  );
}

// ─── Search and pick one active student ────────────────────────────────────────
export function StudentPicker({ value, onChange, label = 'Student' }) {
  const [query, setQuery] = useState('');
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (value || !query.trim()) { setList([]); return undefined; }
    let current = true;
    setBusy(true);
    const t = setTimeout(() => {
      studentAPI.getAll({ search: query.trim(), limit: 8 })
        .then(r => current && setList(r.data.data.students || []))
        .catch(() => current && setList([]))
        .finally(() => current && setBusy(false));
    }, 300);
    return () => { current = false; clearTimeout(t); };
  }, [query, value]);

  const line = (s) => `${s.admissionNumber} · ${s.class?.name || ''}${s.section ? ` ${s.section}` : ''}`;
  return (
    <div className="form-group" style={{ gridColumn: '1/-1' }}>
      <label className="form-label">{label} <span className="required">*</span></label>
      {value ? (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid var(--gray-200)', borderRadius: 8, padding: '8px 12px', background: 'var(--gray-50)' }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: '1rem' }}>{nameOf(value)}</div>
            <div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{line(value)}</div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onChange(null); setQuery(''); }}>Change</button>
        </div>
      ) : (
        <>
          <input className="form-input" value={query} onChange={e => setQuery(e.target.value)} aria-label={label}
            placeholder="Type a name, admission no. or parent mobile" autoComplete="off" />
          {query.trim() && (
            <div style={{ border: '1px solid var(--gray-200)', borderRadius: 8, marginTop: 4, maxHeight: 220, overflowY: 'auto' }}>
              {busy && !list.length ? <div style={{ padding: 12, fontSize: '0.95rem', color: 'var(--gray-500)' }}>Searching...</div>
                : !list.length ? <div style={{ padding: 12, fontSize: '0.95rem', color: 'var(--gray-500)' }}>No active student found</div>
                  : list.map(s => (
                    <button type="button" key={s._id} className="picker-row" onClick={() => onChange(s)}>
                      <strong>{nameOf(s)}</strong>
                      <span>{line(s)}</span>
                    </button>
                  ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── Newly created logins, shown once ──────────────────────────────────────────
export function CredentialsModal({ creds, warnings = [], onClose, title = '🔑 Login details' }) {
  if (!creds) return null; // nothing to show yet
  const text = creds.map(c => `${c.name || ''}${c.role ? ` (${c.role})` : ''}\nLogin: ${c.email}\nPassword: ${c.password}`).join('\n\n');
  return (
    <Modal isOpen onClose={onClose} title={title} footer={<>
      {creds.length > 0 && (
        <button className="btn btn-ghost" onClick={() => { navigator.clipboard?.writeText(text); toast.success('Copied'); }}><Icon e="📋" size={16} /> Copy all</button>
      )}
      <button className="btn btn-primary" onClick={onClose}>Done</button>
    </>}>
      {warnings.map(w => <div key={w} className="note note-warning">{w}</div>)}
      {creds.map(c => (
        <div key={c.email} style={{ background: 'var(--gray-50)', border: '1px solid var(--gray-200)', borderRadius: 8, padding: 14, marginBottom: 10, fontSize: '0.97rem' }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>{c.name} {c.role && <span className="badge badge-primary" style={{ textTransform: 'capitalize' }}>{c.role}</span>}</div>
          <div>Login: <code>{c.email}</code></div>
          <div>Password: <code>{c.password}</code></div>
        </div>
      ))}
      {creds.some(c => ['parent', 'student', 'teacher'].includes(c.role) || !c.role) && <p style={{ fontSize: '0.95rem', color: 'var(--gray-500)' }}>They can also log in with the mobile number saved for them, instead of this email.</p>}
      {creds.length > 0 && <div className="note note-warning">Save these now. The password is not shown again, and a new one must be set at first login.</div>}
    </Modal>
  );
}

// ─── Parent portal: which child is being viewed (remembered between pages) ─────
export function useChildren() {
  const [children, setChildren] = useState([]);
  const [childId, setId] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    parentAPI.getChildren()
      .then(r => {
        const list = r.data.data.children || [];
        setChildren(list);
        const saved = sessionStorage.getItem('childId');
        setId(list.some(c => c._id === saved) ? saved : (list[0]?._id || ''));
      })
      .catch(() => toast.error('Failed to load your children'))
      .finally(() => setLoading(false));
  }, []);
  const setChildId = (id) => { sessionStorage.setItem('childId', id); setId(id); };
  return { children, child: children.find(c => c._id === childId) || null, setChildId, loading };
}

export function ChildPicker({ children: kids, child, setChildId }) {
  if (!child) return null;
  return (
    <div className="card mb-4" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <Avatar src={child.photo?.url} name={nameOf(child)} />
      {kids.length > 1 ? (
        <select className="form-select" style={{ width: 240 }} aria-label="Select child" value={child._id} onChange={e => setChildId(e.target.value)}>
          {kids.map(c => <option key={c._id} value={c._id}>{nameOf(c)}</option>)}
        </select>
      ) : <strong>{nameOf(child)}</strong>}

      <span style={{ fontSize: '0.95rem', color: 'var(--gray-500)' }}>
        {child.class?.name}{child.section ? ` ${child.section}` : ''} · {child.admissionNumber}
      </span>
    </div>
  );
}

export const NoChild = () => (
  <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--gray-500)' }}>
    No child is linked to this login. Please ask the school office to add your mobile number to your child's record.
  </div>
);
