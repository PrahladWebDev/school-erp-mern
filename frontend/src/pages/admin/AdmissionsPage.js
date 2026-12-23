import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { enquiryAPI } from '../../api';
import { Card, PageLoader, SearchInput, Pagination, Modal } from '../../components/common';
import { Field } from '../../components/common/forms';
import { fmtDate, fmtDateTime, dateInput, todayStr, titleCase, errMsg } from '../../utils/helpers';

const STATUSES = ['new', 'contacted', 'visited', 'applied', 'admitted', 'closed'];
const COLOR = { new: 'info', contacted: 'primary', visited: 'warning', applied: 'warning', admitted: 'success', closed: 'gray' };
const SOURCES = ['walk_in', 'phone', 'website', 'referral', 'advertisement', 'other'].map(s => ({ value: s, label: titleCase(s) }));
const BLANK = { studentName: '', gender: '', dateOfBirth: '', classSought: '', previousSchool: '', guardianName: '', relation: 'father', mobile: '', email: '', address: '', source: 'walk_in', followUpDate: '', note: '' };

export default function AdmissionsPage() {
  const navigate = useNavigate();
  const { school, user } = useSelector(s => s.auth);
  const isAdmin = user?.role === 'school_admin';
  const [filters, setFilters] = useState({ status: '', search: '', due: '', page: 1 });
  const [data, setData] = useState({ enquiries: [], counts: {}, pagination: {} });
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    const params = Object.fromEntries(Object.entries({ ...filters, limit: 25 }).filter(([, v]) => v));
    return enquiryAPI.getAll(params).then(r => setData(r.data.data)).catch(err => toast.error(errMsg(err, 'Failed to load enquiries'))).finally(() => setLoading(false));
  }, [filters]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const set = (k) => (v) => setForm(f => ({ ...f, [k]: v }));
  const save = async () => {
    if (!form.studentName.trim() || !form.classSought.trim() || !form.guardianName.trim() || !form.mobile.trim()) return toast.error('Student, class, parent and mobile are required');
    setSaving(true);
    try {
      const { _id, notes, enquiryNumber, status, ...body } = form;
      if (_id) await enquiryAPI.update(_id, { ...body, ...(status !== 'admitted' && { status }) }); else await enquiryAPI.create(body);
      toast.success('Enquiry saved'); setForm(null); load();
    } catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const open = (e) => setForm({ ...BLANK, ...Object.fromEntries(Object.keys(BLANK).filter(k => e[k]).map(k => [k, e[k]])), _id: e._id, status: e.status, notes: e.notes, enquiryNumber: e.enquiryNumber, dateOfBirth: dateInput(e.dateOfBirth), followUpDate: dateInput(e.followUpDate), note: '' });
  const link = `${window.location.origin}/apply/${school?.schoolCode}`;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Admission Enquiries</h1><p>Follow each family from first call to admission</p></div>
        <div className="row-actions">
          <button className="btn btn-outline" onClick={() => { navigator.clipboard?.writeText(link); toast.success('Link copied. Turn on online admissions in School Settings to accept forms.'); }}><Icon e="🔗" size={16} /> Online Form Link</button>
          <button className="btn btn-primary" onClick={() => setForm(BLANK)}>+ New Enquiry</button>
        </div>
      </div>

      <div className="card mb-4">
        <div className="filter-bar mb-4"><SearchInput value={filters.search} onChange={v => setFilters(f => ({ ...f, search: v, page: 1 }))} placeholder="Student, parent, mobile or enquiry no..." /></div>
        <div className="seg">
          <button className={!filters.status && !filters.due ? 'on' : ''} onClick={() => setFilters(f => ({ ...f, status: '', due: '', page: 1 }))}>All</button>
          <button className={filters.due ? 'on' : ''} onClick={() => setFilters(f => ({ ...f, status: '', due: 'true', page: 1 }))}><Icon e="⏰" size={16} /> Follow up now</button>
          {STATUSES.map(s => <button key={s} className={filters.status === s ? 'on' : ''} onClick={() => setFilters(f => ({ ...f, status: s, due: '', page: 1 }))}>{titleCase(s)} ({data.counts[s] || 0})</button>)}
        </div>
      </div>

      {loading ? <PageLoader /> : <Card>
        {!data.enquiries.length ? <p style={{ textAlign: 'center', padding: 32, color: 'var(--gray-500)' }}>No enquiries found.</p> : (
          <div className="table-wrapper"><table>
            <thead><tr><th>Enquiry</th><th>Student</th><th>Class</th><th>Parent</th><th>Follow up</th><th>Status</th><th /></tr></thead>
            <tbody>{data.enquiries.map(e => (
              <tr key={e._id}>
                <td>{e.enquiryNumber}<div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{fmtDateTime(e.createdAt)} · {titleCase(e.source)}</div></td>
                <td><strong>{e.studentName}</strong></td><td>{e.classSought}</td>
                <td>{e.guardianName}<div><a href={`tel:${e.mobile}`} style={{ fontSize: '0.92rem' }}>{e.mobile}</a></div></td>
                <td style={{ color: e.followUpDate && dateInput(e.followUpDate) <= todayStr() && !['admitted', 'closed'].includes(e.status) ? 'var(--danger)' : undefined }}>{fmtDate(e.followUpDate)}</td>
                <td><span className={`badge badge-${COLOR[e.status]}`}>{titleCase(e.status)}</span></td>
                <td><div className="row-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => open(e)}>Open</button>
                  {e.status === 'admitted'
                    ? isAdmin && e.studentId && <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/admin/students/${e.studentId}`)}>Student</button>
                    : <button className="btn btn-primary btn-sm" onClick={() => navigate(`/admin/students/add?enquiry=${e._id}`)}>Admit</button>}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pagination page={filters.page} pages={data.pagination.pages} onPage={p => setFilters(f => ({ ...f, page: p }))} />
      </Card>}

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?._id ? `Enquiry ${form.enquiryNumber}` : 'New Enquiry'} size="modal-lg" footer={<>
        <button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button></>}>
        {form && <>
          <div className="form-grid">
            <Field label="Student name" required value={form.studentName} onChange={set('studentName')} />
            <Field label="Class wanted" required value={form.classSought} onChange={set('classSought')} placeholder="Class 5" />
            <Field label="Parent name" required value={form.guardianName} onChange={set('guardianName')} />
            <Field label="Mobile" required type="tel" maxLength={10} value={form.mobile} onChange={set('mobile')} />
            <Field label="Date of birth" type="date" value={form.dateOfBirth} onChange={set('dateOfBirth')} />
            <Field label="Gender" value={form.gender} onChange={set('gender')} options={[{ value: '', label: 'Not given' }, { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }, { value: 'other', label: 'Other' }]} />
            <Field label="Email" type="email" value={form.email} onChange={set('email')} />
            <Field label="Previous school" value={form.previousSchool} onChange={set('previousSchool')} />
            <Field label="Address" full value={form.address} onChange={set('address')} />
            <Field label="Source" value={form.source} onChange={set('source')} options={SOURCES} />
            <Field label="Next follow up" type="date" value={form.followUpDate} onChange={set('followUpDate')} />
            {form._id && form.status !== 'admitted' && <Field label="Status" full value={form.status} onChange={set('status')} options={STATUSES.filter(s => s !== 'admitted').map(s => ({ value: s, label: titleCase(s) }))} />}
            <Field label="Add a note" full type="textarea" value={form.note} onChange={set('note')} placeholder="What was discussed?" />
          </div>
          {form.notes?.length > 0 && [...form.notes].reverse().map(n => (
            <div key={n._id} style={{ borderLeft: '3px solid var(--gray-200)', padding: '4px 12px', marginBottom: 8, fontSize: '0.97rem' }}>{n.text}
              <div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{n.byName} · {fmtDateTime(n.at)}</div></div>
          ))}
        </>}
      </Modal>
    </div>
  );
}
