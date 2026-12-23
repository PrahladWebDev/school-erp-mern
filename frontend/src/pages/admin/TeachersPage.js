import React, { useEffect, useState } from 'react';
import { Icon, withIcon } from '../../components/common/Icon';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { fetchTeachers } from '../../store/slices/teacherSlice';
import { teacherAPI } from '../../api';
import { SearchInput, Pagination, PageLoader, EmptyState, Avatar, Modal } from '../../components/common';
import { titleCase } from '../../utils/helpers';
import toast from 'react-hot-toast';

export default function TeachersPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { list: teachers, pagination, loading } = useSelector(s => s.teachers);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('active');
  const [credsModal, setCredsModal] = useState(null);
  const [resetting, setResetting] = useState(null);

  const handleResetCreds = async (teacher) => {
    if (!window.confirm(`Create a new password for ${teacher.firstName}? The current one will stop working.`)) return;
    setResetting(teacher._id);
    try {
      const { data } = await teacherAPI.resetCredentials(teacher._id);
      setCredsModal({ name: `${teacher.firstName} ${teacher.lastName || ''}`.trim(), ...data.data });
      toast.success('Credentials reset!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reset credentials');
    } finally { setResetting(null); }
  };

  useEffect(() => {
    const params = { page, limit:20, status };
    if (search) params.search = search;
    const t = setTimeout(() => dispatch(fetchTeachers(params)), 250);
    return () => clearTimeout(t);
  }, [dispatch, page, search, status]);

  
  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <h1>Teachers</h1>
          <p>{pagination?.total || 0} staff members</p>
        </div>
        <button className="btn btn-primary" onClick={() => navigate('/admin/teachers/add')}>+ Add Teacher</button>
      </div>

      <div className="card mb-5">
        <div className="filter-bar">
          <SearchInput value={search} onChange={v => { setSearch(v); setPage(1); }} placeholder="Search by name, employee ID..." />
          <select className="form-select" style={{ width:150 }} aria-label="Status" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
            {[['active','Active'],['on_leave','On leave'],['inactive','Inactive'],['resigned','Resigned'],['terminated','Terminated'],['all','Everyone']].map(([v,l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      </div>

      {loading ? <PageLoader /> : teachers.length === 0 ? (
        <EmptyState icon="👩‍🏫" title="No teachers found"
          action={<button className="btn btn-primary" onClick={() => navigate('/admin/teachers/add')}>Add Teacher</button>} />
      ) : (
        <div className="card">
          <div className="table-wrapper">
            <table>
              <thead><tr><th>Teacher</th><th>Employee ID</th><th>Designation</th><th>Subjects</th><th>Mobile</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {teachers.map(t => (
                  <tr key={t._id}>
                    <td>
                      <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                        <Avatar src={t.photo?.url} name={`${t.firstName} ${t.lastName||''}`} size="sm" color="#0284c7" />
                        <div>
                          <div style={{ fontWeight:500 }}>{t.firstName} {t.lastName}</div>
                          <div style={{ fontSize: '0.88rem', color:'var(--gray-400)' }}>{t.qualification}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ fontSize: '0.97rem' }}>{t.employeeId}</td>
                    <td>
                      <span className="badge badge-gray">{titleCase(t.designation)}</span>
                    </td>
                    <td style={{ fontSize: '0.92rem' }}>{(t.subjects || []).slice(0,2).join(', ')}{t.subjects?.length > 2 ? '...' : ''}</td>
                    <td>{t.mobile}</td>
                    <td><span className={`badge badge-${t.status==='active'?'success':'gray'}`}>{t.status}</span></td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/admin/teachers/${t._id}/edit`)}>Edit</button>
                        <button className="btn btn-ghost btn-sm" title="Reset login password"
                          disabled={resetting === t._id}
                          onClick={() => handleResetCreds(t)}>
                          {withIcon(resetting === t._id ? '⏳' : '🔑')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pages={pagination?.pages} onPage={setPage} />
        </div>
      )}

      {/* Reset Credentials Modal */}
      <Modal isOpen={!!credsModal} onClose={() => setCredsModal(null)} title="🔑 Teacher Login Credentials">
        {credsModal && (
          <div>
            <div style={{ marginBottom: 12, padding: 12, background: 'var(--success-bg)', borderRadius: 8, border: '1px solid #bbf7d0', fontSize: '0.97rem' }}>
              Credentials reset for <strong>{credsModal.name}</strong>
            </div>
            <div style={{ background: 'var(--gray-50)', borderRadius: 8, padding: 14, border: '1px solid var(--gray-200)' }}>
              <div style={{ fontSize: '0.97rem' }}>
                <div><Icon e="📧" size={16} /> <strong>Email:</strong> <code style={{ background: 'var(--surface)', padding: '2px 8px', borderRadius: 4, border: '1px solid var(--gray-200)' }}>{credsModal.email}</code></div>
                <div style={{ marginTop: 6 }}><Icon e="🔒" size={16} /> <strong>New Password:</strong> <code style={{ background: 'var(--surface)', padding: '2px 8px', borderRadius: 4, border: '1px solid var(--gray-200)', color: 'var(--primary)' }}>{credsModal.password}</code></div>
              </div>
            </div>
            <p style={{ fontSize: '0.92rem', color: 'var(--danger)', marginTop: 12 }}><Icon e="⚠️" size={16} /> Save this password now. It won't be shown again.</p>
            <button className="btn btn-ghost w-full mt-2" onClick={() => {
              navigator.clipboard?.writeText(`Email: ${credsModal.email}\nPassword: ${credsModal.password}`);
              toast.success('Copied!');
            }}><Icon e="📋" size={16} /> Copy</button>
          </div>
        )}
      </Modal>
    </div>
  );
}
