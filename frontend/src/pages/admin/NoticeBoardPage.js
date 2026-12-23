import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { noticeAPI } from '../../api';
import { Card, PageLoader, EmptyState, Modal, ConfirmDialog } from '../../components/common';
import { todayStr, fmtDate, dateInput } from '../../utils/helpers';
import toast from 'react-hot-toast';

export default function NoticeBoardPage() {
  const { user } = useSelector(s => s.auth);
  const [notices, setNotices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [deleteId, setDeleteId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ title: '', content: '', category: 'general', targetAudience: 'all', publishDate: todayStr() });

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await noticeAPI.getAll({ limit: 50 });
      setNotices(data.data.notices || []);
    } catch { toast.error('Failed to load notices'); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async () => {
    if (!form.title || !form.content) return toast.error('Title and content are required');
    setSaving(true);
    try {
      const { _id, ...body } = form;
      if (_id) await noticeAPI.update(_id, { ...body, expiryDate: body.expiryDate || null }); else await noticeAPI.create(body);
      toast.success(_id ? 'Notice updated' : 'Notice published!');
      setModal(false);
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
    finally { setSaving(false); }
  };

  const openNew = () => { setForm({ title: '', content: '', category: 'general', targetAudience: 'all', publishDate: todayStr() }); setModal(true); };
  const openEdit = (n) => { setForm({ _id: n._id, title: n.title, content: n.content, category: n.category, targetAudience: n.targetAudience?.length > 1 ? n.targetAudience : n.targetAudience?.[0] || 'all', publishDate: dateInput(n.publishDate), expiryDate: dateInput(n.expiryDate) }); setModal(true); };

  const handleDelete = async () => {
    try { await noticeAPI.delete(deleteId); toast.success('Notice deleted'); setDeleteId(null); load(); }
    catch { toast.error('Failed to delete'); }
  };

  if (loading) return <PageLoader />;

  const AUDIENCE_LABELS = { all: 'All', students: 'Students', teachers: 'Teachers', parents: 'Parents', staff: 'Staff' };
  const CATEGORY_LABELS = { general: 'General', exam: 'Exam', holiday: 'Holiday', event: 'Event', circular: 'Circular', fees: 'Fees', urgent: 'Urgent', other: 'Other' };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Notice Board</h1></div>
        <button className="btn btn-primary" onClick={openNew}>+ Post Notice</button>
      </div>

      {notices.length === 0
        ? <EmptyState icon="📢" title="No notices" action={<button className="btn btn-primary" onClick={openNew}>+ Post Notice</button>} />
        : <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {notices.map(n => (
            <Card key={n._id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                    <span className="badge badge-primary">{CATEGORY_LABELS[n.category] || n.category}</span>
                    {[].concat(n.targetAudience || []).map(a => <span key={a} className="badge badge-gray">{AUDIENCE_LABELS[a] || a}</span>)}
                    {!n.isActive && <span className="badge badge-danger">Inactive</span>}
                  </div>
                  <h3 translate="no" style={{ margin: '0 0 6px', fontSize: '1rem', fontWeight: 600 }}>{n.title}</h3>
                  <p translate="no" style={{ color: 'var(--gray-500)', fontSize: '0.97rem', margin: '0 0 8px' }}>{n.content}</p>
                  <div style={{ fontSize: '0.88rem', color: 'var(--gray-400)' }}>
                    Posted: {fmtDate(n.publishDate)} {n.expiryDate ? `• Expires: ${fmtDate(n.expiryDate)}` : ''}
                  </div>
                </div>
                <div className="row-actions" style={{ marginLeft: 12 }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => openEdit(n)}>Edit</button>
                  <button className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => setDeleteId(n._id)}>Delete</button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      }

      <Modal isOpen={modal} onClose={() => setModal(false)} title={form._id ? 'Edit Notice' : 'Post Notice'}
        footer={<><button className="btn btn-ghost" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={handleCreate} disabled={saving}>{saving ? 'Saving...' : form._id ? 'Save' : 'Post Notice'}</button></>}>
        <div className="form-grid">
          <div className="form-group" style={{ gridColumn: '1/-1' }}><label className="form-label">Title *</label>
            <input className="form-input" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Notice title" />
          </div>
          <div className="form-group"><label className="form-label">Category</label>
            <select className="form-select" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="form-group"><label className="form-label">Target Audience</label>
            <select className="form-select" value={[].concat(form.targetAudience).join()} onChange={e => setForm(f => ({ ...f, targetAudience: e.target.value.split(',') }))}>
              {[].concat(form.targetAudience).length > 1 && <option value={form.targetAudience.join()}>{form.targetAudience.map(a => AUDIENCE_LABELS[a] || a).join(', ')}</option>}
              {Object.entries(AUDIENCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="form-group"><label className="form-label">Publish Date</label>
            <input className="form-input" type="date" value={form.publishDate} onChange={e => setForm(f => ({ ...f, publishDate: e.target.value }))} />
          </div>
          <div className="form-group"><label className="form-label">Expiry Date</label>
            <input className="form-input" type="date" value={form.expiryDate || ''} onChange={e => setForm(f => ({ ...f, expiryDate: e.target.value }))} />
          </div>
          <div className="form-group" style={{ gridColumn: '1/-1' }}><label className="form-label">Content *</label>
            <textarea className="form-input" rows={4} value={form.content} onChange={e => setForm(f => ({ ...f, content: e.target.value }))} placeholder="Notice content..." />
          </div>
        </div>
      </Modal>

      <ConfirmDialog isOpen={!!deleteId} onClose={() => setDeleteId(null)} onConfirm={handleDelete}
        title="Delete Notice" message="Are you sure you want to delete this notice?" confirmLabel="Delete" danger />
    </div>
  );
}
