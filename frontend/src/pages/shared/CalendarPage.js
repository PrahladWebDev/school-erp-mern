import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { sessionDay } from '../../utils/session';
import toast from 'react-hot-toast';
import { calendarAPI } from '../../api';
import { Card, Modal } from '../../components/common';
import { Field } from '../../components/common/forms';
import { fmtDate, dateInput, todayStr, errMsg } from '../../utils/helpers';

const TYPES = [{ value: 'holiday', label: 'Holiday' }, { value: 'event', label: 'Event' }, { value: 'exam', label: 'Exam' }, { value: 'meeting', label: 'Meeting' }];
const COLOR = { holiday: 'danger', event: 'success', exam: 'warning', meeting: 'info' };
const pad = (n) => String(n).padStart(2, '0');

// School calendar: the admin edits, everyone else views
export default function CalendarPage() {
  const { user, school } = useSelector(s => s.auth);
  const isAdmin = user?.role === 'school_admin' && !school?.oldSession;
  const [month, setMonth] = useState(() => sessionDay(school).slice(0, 7));
  const [events, setEvents] = useState([]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const load = useCallback(() => calendarAPI.getAll({ from: `${month}-01`, to: `${month}-${pad(lastDay)}` })
    .then(r => setEvents(r.data.data.events || [])).catch(() => toast.error('Failed to load the calendar')), [month, lastDay]);
  useEffect(() => { load(); }, [load]);

  const cells = useMemo(() => {
    const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // weeks start on Monday
    return [...Array(lead).fill(null), ...Array.from({ length: lastDay }, (_, i) => `${month}-${pad(i + 1)}`)];
  }, [y, m, month, lastDay]);
  const move = (n) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); setMonth(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`); };
  const on = (day) => events.filter(e => dateInput(e.startDate) <= day && dateInput(e.endDate) >= day);

  const save = async () => {
    if (!form.title.trim() || !form.startDate) return toast.error('Title and date are required');
    setSaving(true);
    try {
      const { _id, ...body } = form;
      if (_id) await calendarAPI.update(_id, body); else await calendarAPI.create(body);
      toast.success('Calendar updated'); setForm(null); load();
    } catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const remove = async () => {
    if (!window.confirm(`Remove "${form.title}"?`)) return;
    try { await calendarAPI.delete(form._id); setForm(null); load(); } catch (err) { toast.error(errMsg(err)); }
  };
  const edit = (e) => isAdmin && setForm({ _id: e._id, title: e.title, type: e.type, startDate: dateInput(e.startDate), endDate: dateInput(e.endDate), description: e.description || '' });

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>School Calendar</h1>{isAdmin && <p>Attendance cannot be marked on a holiday</p>}</div>
        {isAdmin && <button className="edit-only btn btn-primary" onClick={() => setForm({ title: '', type: 'holiday', startDate: todayStr(), endDate: '', description: '', notifyAll: false })}>+ Add</button>}
      </div>
      <Card title={new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })} action={
        <div className="row-actions"><button className="btn btn-ghost btn-sm" aria-label="Previous month" onClick={() => move(-1)}>‹</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setMonth(sessionDay(school).slice(0, 7))}>{school?.oldSession ? 'Session end' : 'Today'}</button>
          <button className="btn btn-ghost btn-sm" aria-label="Next month" onClick={() => move(1)}>›</button></div>}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div key={d} style={{ textAlign: 'center', fontSize: '0.88rem', fontWeight: 600, color: 'var(--gray-500)' }}>{d}</div>)}
          {cells.map((day, i) => (
            <div key={day || `x${i}`} style={{ minHeight: 74, padding: 4, borderRadius: 6, border: day ? `1px solid ${day === todayStr() ? 'var(--primary)' : 'var(--gray-200)'}` : 'none', overflow: 'hidden' }}>
              {day && <>
                <div style={{ fontSize: '0.88rem', fontWeight: day === todayStr() ? 700 : 400, color: i % 7 === 6 ? 'var(--danger)' : undefined }}>{Number(day.slice(8))}</div>
                {on(day).map(e => <div key={e._id} className={`badge badge-${COLOR[e.type]}`} title={e.title} onClick={() => edit(e)} style={{ display: 'block', borderRadius: 4, marginTop: 2, fontSize: '0.82rem', padding: '1px 4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: isAdmin ? 'pointer' : 'default' }}>{e.title}</div>)}
              </>}
            </div>
          ))}
        </div>
      </Card>
      <Card title="This month" className="mt-4">
        {!events.length ? <p style={{ color: 'var(--gray-500)', margin: 0 }}>Nothing planned.</p> : events.map(e => (
          <div key={e._id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--gray-100)' }}>
            <div><strong translate="no">{e.title}</strong> <span className={`badge badge-${COLOR[e.type]}`}>{e.type}</span>
              <div style={{ fontSize: '0.92rem', color: 'var(--gray-500)' }}>{fmtDate(e.startDate)}{dateInput(e.endDate) !== dateInput(e.startDate) && ` to ${fmtDate(e.endDate)}`}{e.description && ` · ${e.description}`}</div></div>
            {isAdmin && <button className="edit-only btn btn-ghost btn-sm" onClick={() => edit(e)}>Edit</button>}
          </div>
        ))}
      </Card>
      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?._id ? 'Edit' : 'Add to Calendar'} footer={<>
        {form?._id && <button className="btn btn-ghost" style={{ color: 'var(--danger)', marginRight: 'auto' }} onClick={remove}>Remove</button>}
        <button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={saving}>Save</button></>}>
        {form && <div className="form-grid">
          <Field label="Title" required full value={form.title} onChange={v => setForm(f => ({ ...f, title: v }))} />
          <Field label="Type" full value={form.type} onChange={v => setForm(f => ({ ...f, type: v }))} options={TYPES} />
          <Field label="From" required type="date" value={form.startDate} onChange={v => setForm(f => ({ ...f, startDate: v }))} />
          <Field label="To" type="date" min={form.startDate} value={form.endDate} onChange={v => setForm(f => ({ ...f, endDate: v }))} hint="Leave blank for one day" />
          <Field label="Details" full value={form.description} onChange={v => setForm(f => ({ ...f, description: v }))} />
          {!form._id && <label style={{ gridColumn: '1/-1', display: 'flex', gap: 8, fontSize: '0.97rem' }}><input type="checkbox" checked={form.notifyAll} onChange={e => setForm(f => ({ ...f, notifyAll: e.target.checked }))} /> Notify teachers, parents and students</label>}
        </div>}
      </Modal>
    </div>
  );
}
