import React, { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { helpdeskAPI } from '../../api';
import { Card, PageLoader, Modal, Pagination, SearchInput } from '../../components/common';
import { Field, StudentPicker, useChildren } from '../../components/common/forms';
import { ROLE_LABELS } from '../../utils/roles';
import { fmtDateTime, titleCase, nameOf, errMsg } from '../../utils/helpers';

const CATEGORIES = ['academic', 'fees', 'transport', 'teacher', 'facility', 'safety', 'other'].map(c => ({ value: c, label: titleCase(c) }));
const STATUSES = ['open', 'in_progress', 'resolved', 'closed'];
const COLOR = { open: 'danger', in_progress: 'warning', resolved: 'success', closed: 'gray' };
const BLANK = { category: 'academic', priority: 'normal', subject: '', description: '', studentId: '' };

function ParentChild({ value, onChange }) {
  const { children } = useChildren();
  return <Field label="About" full value={value} onChange={onChange} options={[{ value: '', label: 'General' }, ...children.map(c => ({ value: c._id, label: nameOf(c) }))]} />;
}

export default function HelpdeskPage() {
  const { user } = useSelector(s => s.auth);
  const family = ['parent', 'student'].includes(user?.role);
  const [filters, setFilters] = useState({ status: '', search: '', page: 1 });
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [student, setStudent] = useState(null);
  const [ticket, setTicket] = useState(null);
  const [reply, setReply] = useState('');
  const [internal, setInternal] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => helpdeskAPI.getAll(Object.fromEntries(Object.entries(filters).filter(([, v]) => v)))
    .then(r => setData(r.data.data)).catch(err => { toast.error(errMsg(err)); setData({ tickets: [], counts: {}, pagination: {} }); }), [filters]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const act = async (fn, after) => {
    setSaving(true);
    try { const { data: r } = await fn(); toast.success(r.message); after(r.data); load(); }
    catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const create = () => {
    if (!form.subject.trim() || !form.description.trim()) return toast.error('Subject and details are required');
    const { studentId, ...body } = form;
    const id = family ? studentId : student?._id;
    act(() => helpdeskAPI.create({ ...body, ...(id && { studentId: id }) }), () => setForm(null));
  };
  const send = () => reply.trim() && act(() => helpdeskAPI.reply(ticket._id, { text: reply, internal }), d => { setTicket(d.ticket); setReply(''); setInternal(false); });
  const setStatus = (status) => act(() => helpdeskAPI.setStatus(ticket._id, status), d => setTicket(d.ticket));
  const open = (t) => { setReply(''); setInternal(false); helpdeskAPI.getById(t._id).then(r => setTicket(r.data.data.ticket)).catch(err => toast.error(errMsg(err))); };

  if (!data) return <PageLoader />;
  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Helpdesk</h1><p>{family ? 'Tell the school about a problem and follow it until it is solved' : 'Complaints and requests from families'}</p></div>
        <button className="btn btn-primary" onClick={() => { setForm(BLANK); setStudent(null); }}>+ New Request</button>
      </div>

      <div className="card mb-4">
        {!family && <div className="filter-bar mb-4"><SearchInput value={filters.search} onChange={v => setFilters(f => ({ ...f, search: v, page: 1 }))} placeholder="Subject, number or name..." /></div>}
        <div className="seg">
          <button className={!filters.status ? 'on' : ''} onClick={() => setFilters(f => ({ ...f, status: '', page: 1 }))}>All</button>
          {STATUSES.map(s => <button key={s} className={filters.status === s ? 'on' : ''} onClick={() => setFilters(f => ({ ...f, status: s, page: 1 }))}>{titleCase(s)} ({data.counts[s] || 0})</button>)}
        </div>
      </div>

      <Card>
        {!data.tickets.length ? <p style={{ textAlign: 'center', padding: 32, color: 'var(--gray-500)' }}>No requests here.</p> : <div className="table-wrapper"><table>
          <thead><tr><th>Request</th><th>Student</th>{!family && <th>From</th>}<th>Status</th><th>Last change</th><th /></tr></thead>
          <tbody>{data.tickets.map(t => (
            <tr key={t._id}>
              <td><strong translate="no">{t.subject}</strong>{t.priority === 'urgent' && <> <span className="badge badge-danger">Urgent</span></>}
                <div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{t.ticketNumber} · {titleCase(t.category)}</div></td>
              <td>{t.studentName || '—'}<div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{t.className}</div></td>
              {!family && <td>{t.raisedByName}<div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{ROLE_LABELS[t.raisedByRole]}</div></td>}
              <td><span className={`badge badge-${COLOR[t.status]}`}>{titleCase(t.status)}</span></td>
              <td>{fmtDateTime(t.updatedAt)}</td>
              <td><button className="btn btn-ghost btn-sm" onClick={() => open(t)}>Open</button></td>
            </tr>
          ))}</tbody></table></div>}
        <Pagination page={filters.page} pages={data.pagination.pages} onPage={p => setFilters(f => ({ ...f, page: p }))} />
      </Card>

      <Modal isOpen={!!form} onClose={() => setForm(null)} title="New Request" footer={<>
        <button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={create} disabled={saving}>{saving ? 'Sending...' : 'Send'}</button></>}>
        {form && <div className="form-grid">
          {user.role === 'parent' && <ParentChild value={form.studentId} onChange={v => setForm(f => ({ ...f, studentId: v }))} />}
          {!family && <StudentPicker value={student} onChange={setStudent} />}
          <Field label="Category" value={form.category} onChange={v => setForm(f => ({ ...f, category: v }))} options={CATEGORIES} />
          <Field label="Priority" value={form.priority} onChange={v => setForm(f => ({ ...f, priority: v }))} options={[{ value: 'normal', label: 'Normal' }, { value: 'urgent', label: 'Urgent' }]} />
          <Field label="Subject" required full maxLength={150} value={form.subject} onChange={v => setForm(f => ({ ...f, subject: v }))} />
          <Field label="Details" required full type="textarea" maxLength={2000} value={form.description} onChange={v => setForm(f => ({ ...f, description: v }))} />
        </div>}
      </Modal>

      <Modal isOpen={!!ticket} onClose={() => setTicket(null)} title={ticket?.ticketNumber} size="modal-lg" footer={<>
        {family
          ? ticket?.status !== 'closed' && <button className="btn btn-ghost" disabled={saving} onClick={() => window.confirm('Close this request?') && setStatus('closed')}>Close Request</button>
          : STATUSES.filter(s => s !== ticket?.status).map(s => <button key={s} className="btn btn-ghost btn-sm" disabled={saving} onClick={() => setStatus(s)}>{{ open: 'Reopen', in_progress: 'Start Work', resolved: 'Mark Resolved', closed: 'Close Request' }[s]}</button>)}
        {ticket?.status !== 'closed' && <button className="btn btn-primary" disabled={saving || !reply.trim()} onClick={send}>{saving ? 'Sending...' : 'Send Reply'}</button>}</>}>
        {ticket && <>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
            <strong translate="no" style={{ fontSize: '1.05rem' }}>{ticket.subject}</strong>
            <span className={`badge badge-${COLOR[ticket.status]}`}>{titleCase(ticket.status)}</span>
          </div>
          <div style={{ fontSize: '0.92rem', color: 'var(--gray-500)', marginBottom: 12 }}>{ticket.raisedByName} · {fmtDateTime(ticket.createdAt)}{ticket.studentName && ` · ${ticket.studentName} (${ticket.className})`}</div>
          <p translate="no" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{ticket.description}</p>
          {ticket.messages.map(m => (
            <div key={m._id} style={{ borderLeft: `3px solid ${m.internal ? 'var(--warning)' : String(m.byId) === user._id ? 'var(--primary)' : 'var(--gray-300)'}`, padding: '4px 12px', margin: '10px 0' }}>
              <div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{m.byName} · {fmtDateTime(m.at)}{m.internal && <> · <span>Staff only</span></>}</div>
              <div translate="no" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.text}</div>
            </div>
          ))}
          {ticket.status !== 'closed' && <>
            {family && ticket.status === 'resolved' && <div className="note note-info mt-4">Not solved? Reply here and the request opens again.</div>}
            <Field label="Reply" type="textarea" value={reply} onChange={setReply} />
            {!family && <label style={{ fontSize: '0.95rem', display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={internal} onChange={e => setInternal(e.target.checked)} /> <span>Staff note, hidden from the family</span></label>}
          </>}
        </>}
      </Modal>
    </div>
  );
}
