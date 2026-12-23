import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { homeworkAPI, classAPI } from '../../api';
import { Card, PageLoader, EmptyState, Modal } from '../../components/common';
import { todayStr, fmtDate, dateInput } from '../../utils/helpers';
import toast from 'react-hot-toast';

export default function TeacherHomeworkPage() {
  const { school } = useSelector(s => s.auth);
  const [homeworks, setHomeworks] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ classId: '', section: '', subject: '', title: '', description: '', dueDate: '' });

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await homeworkAPI.getAll({ academicYear: school?.currentAcademicYear, limit: 50 });
      setHomeworks(data.data.homeworks || []);
    } catch { toast.error('Failed to load homework'); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    load();
    classAPI.getAll({}).then(r => setClasses(r.data.data.classes || []));
  }, [school]);

  const blank = { classId: '', section: '', subject: '', title: '', description: '', dueDate: '' };
  const openNew = () => { setForm(blank); setModal(true); };
  const openEdit = (hw) => { setForm({ _id: hw._id, classId: hw.classId?._id || '', section: hw.section || '', subject: hw.subject, title: hw.title, description: hw.description || '', dueDate: dateInput(hw.dueDate) }); setModal(true); };

  const handleCreate = async () => {
    if (!form.classId || !form.subject || !form.title || !form.dueDate) return toast.error('Fill all required fields');
    setSaving(true);
    if (form._id) {
      const { _id, classId, ...body } = form;
      try { await homeworkAPI.update(_id, body); toast.success('Homework updated'); setModal(false); load(); }
      catch (err) { toast.error(err.response?.data?.message || 'Failed'); } finally { setSaving(false); }
      return;
    }
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => v && fd.append(k, v));
    // Always include current academic year
    if (school?.currentAcademicYear) fd.append('academicYear', school.currentAcademicYear);
    try {
      await homeworkAPI.create(fd);
      toast.success('Homework assigned!');
      setModal(false);
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Cancel this homework?')) return;
    try {
      await homeworkAPI.delete(id);
      toast.success('Homework cancelled');
      load();
    } catch { toast.error('Failed'); }
  };

  if (loading) return <PageLoader />;
  const selectedClass = classes.find(c => c._id === form.classId);

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Homework Management</h1></div>
        <button className="btn btn-primary" onClick={openNew}>+ Assign Homework</button>
      </div>

      {homeworks.length === 0
        ? <EmptyState icon="📚" title="No homework assigned" description="Assign homework to your classes" action={<button className="btn btn-primary" onClick={openNew}>+ Assign Homework</button>} />
        : <Card title={`Homework (${homeworks.length})`}>
          <div className="table-wrapper">
            <table>
              <thead><tr><th>Subject</th><th>Title</th><th>Class</th><th>Due Date</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {homeworks.map(hw => (
                  <tr key={hw._id}>
                    <td style={{ fontWeight: 500 }}>{hw.subject}</td>
                    <td translate="no">{hw.title}</td>
                    <td>{hw.classId?.name || '—'}{hw.section ? ` - ${hw.section}` : ''}</td>
                    <td>{fmtDate(hw.dueDate)}</td>
                    <td><span className={`badge badge-${hw.status === 'active' ? 'success' : 'gray'}`}>{hw.status}</span></td>
                    <td>
                      {hw.status !== 'cancelled' && <div className="row-actions">
                        <button className="btn btn-ghost btn-sm" onClick={() => openEdit(hw)}>Edit</button>
                        {hw.status === 'active' && <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(hw._id)}>Cancel</button>}
                      </div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      }

      <Modal isOpen={modal} onClose={() => setModal(false)} title={form._id ? 'Edit Homework' : 'Assign Homework'}
        footer={<><button className="btn btn-ghost" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={handleCreate} disabled={saving}>{saving ? 'Saving...' : form._id ? 'Save' : 'Assign'}</button></>}>
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">Class *</label>
            <select className="form-select" value={form.classId} disabled={!!form._id} onChange={e => setForm(f => ({ ...f, classId: e.target.value, section: '' }))}>
              <option value="">Select Class</option>
              {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Section</label>
            <select className="form-select" value={form.section} onChange={e => setForm(f => ({ ...f, section: e.target.value }))}>
              <option value="">All Sections</option>
              {(selectedClass?.sections || []).map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Subject *</label>
            <input className="form-input" value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} placeholder="e.g. Mathematics" />
          </div>
          <div className="form-group">
            <label className="form-label">Due Date *</label>
            <input className="form-input" type="date" value={form.dueDate} min={form._id ? undefined : todayStr()} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} />
          </div>
          <div className="form-group" style={{ gridColumn: '1/-1' }}>
            <label className="form-label">Title *</label>
            <input className="form-input" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Homework title" />
          </div>
          <div className="form-group" style={{ gridColumn: '1/-1' }}>
            <label className="form-label">Description</label>
            <textarea className="form-input" rows={3} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Details / instructions..." />
          </div>
        </div>
      </Modal>
    </div>
  );
}
