import React, { useEffect, useState, useCallback } from 'react';
import { Icon, withIcon } from '../../components/common/Icon';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { fetchStudents } from '../../store/slices/studentSlice';
import { fetchClasses } from '../../store/slices/classSlice';
import { studentAPI } from '../../api';
import { SearchInput, Pagination, PageLoader, EmptyState, Avatar, ConfirmDialog, Modal } from '../../components/common';
import { downloadCsv, todayStr, nameOf, dateInput } from '../../utils/helpers';
import toast from 'react-hot-toast';

const cleanParams = (filters) => Object.fromEntries(Object.entries(filters).filter(([, v]) => v));

export default function StudentsPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { list: students, pagination, loading } = useSelector(s => s.students);
  const { list: classes } = useSelector(s => s.classes);
  const { school } = useSelector(s => s.auth);

  const [searchParams] = useSearchParams(); // ?classId= from the Classes page
  const [filters, setFilters] = useState({ search:'', classId: searchParams.get('classId') || '', section:'', status:'active', gender:'', page:1, limit:20 });
  const [deleteId, setDeleteId] = useState(null);
  const [statsModal, setStatsModal] = useState(false);
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(() => {
    dispatch(fetchStudents(cleanParams(filters)));
  }, [dispatch, filters]);

  // Short wait while typing, so each key press does not call the server
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => { if (school?.currentAcademicYear) dispatch(fetchClasses({ academicYear: school.currentAcademicYear })); }, [dispatch, school?.currentAcademicYear]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const params = { ...cleanParams(filters), limit: 500 };
      const rows = [];
      for (let page = 1, pages = 1; page <= pages; page++) {
        const { data } = await studentAPI.getAll({ ...params, page });
        pages = data.data.pagination.pages;
        rows.push(...data.data.students);
      }
      downloadCsv(`students-${todayStr()}.csv`, [
        ['Admission No', 'Roll No', 'Name', 'Class', 'Section', 'Gender', 'Date of Birth', 'Category', 'Parent', 'Parent Mobile', 'Status'],
        ...rows.map(s => [s.admissionNumber, s.rollNumber, nameOf(s), s.class?.name, s.section, s.gender, dateInput(s.dateOfBirth), s.category, s.guardians?.[0]?.name, s.guardians?.[0]?.mobile, s.status])
      ]);
    } catch { toast.error('Export failed'); }
    finally { setExporting(false); }
  };

  const handleDelete = async () => {
    try {
      await studentAPI.delete(deleteId);
      toast.success('Student deactivated');
      setDeleteId(null);
      load();
    } catch { toast.error('Failed to deactivate student'); }
  };

  const openStats = async () => {
    setStatsModal(true);
    setStatsLoading(true);
    try {
      const { data } = await studentAPI.getStats({ academicYear: school?.currentAcademicYear });
      setStats(data.data);
    } catch { toast.error('Failed to load stats'); }
    finally { setStatsLoading(false); }
  };

  const setFilter = (key, val) => setFilters(f => ({ ...f, [key]: val, page: 1 }));

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <h1>Students</h1>
          <p>{school?.oldSession ? `${pagination?.total || 0} students studied here in ${school.currentAcademicYear}` : `${pagination?.total || 0} students match these filters`}</p>
        </div>
        <div className="page-header-actions">
          <button className="btn btn-outline" onClick={openStats}><Icon e="📊" size={16} /> Stats</button>
          <button className="btn btn-outline" onClick={exportCsv} disabled={exporting}>{withIcon(exporting ? 'Exporting...' : '⬇ Export')}</button>
          <button className="edit-only btn btn-outline" onClick={() => navigate('/admin/students/import')}><Icon e="⬆" size={16} /> Import CSV</button>
          <button className="edit-only btn btn-primary" onClick={() => navigate('/admin/students/add')}>+ Admit Student</button>
        </div>
      </div>

      {/* Filters */}
      <div className="card mb-5">
        <div className="filter-bar">
          <SearchInput value={filters.search} onChange={v => setFilter('search', v)} placeholder="Search by name, admission no..." />
          <select className="form-select" style={{ width:160 }} value={filters.classId} onChange={e => setFilter('classId', e.target.value)}>
            <option value="">All Classes</option>
            {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
          <select className="form-select" style={{ width:120 }} value={filters.section} onChange={e => setFilter('section', e.target.value)}>
            <option value="">All Sections</option>
            {(classes.find(c => c._id === filters.classId)?.sections || [...new Set(classes.flatMap(c => c.sections || []))].sort()).map(s => <option key={s} value={s}>Section {s}</option>)}
          </select>
          {!school?.oldSession && <select className="form-select" style={{ width:130 }} value={filters.status} onChange={e => setFilter('status', e.target.value)}>
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="transferred">Transferred</option>
            <option value="graduated">Passed Out</option>
            <option value="dropout">Dropout</option>
          </select>}
          <select className="form-select" style={{ width:120 }} value={filters.gender} onChange={e => setFilter('gender', e.target.value)}>
            <option value="">All Gender</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
          <button className="btn btn-ghost btn-sm" onClick={() => setFilters({ search:'', classId:'', section:'', status:'active', gender:'', page:1, limit:20 })}>
            Reset
          </button>
        </div>
      </div>

      {/* Table */}
      {loading ? <PageLoader /> : (
        <div className="card">
          {students.length === 0 ? (
            <EmptyState icon="👨‍🎓" title="No students found" description="Try adjusting your filters or admit a new student."
              action={<button className="edit-only btn btn-primary" onClick={() => navigate('/admin/students/add')}>Admit Student</button>} />
          ) : (
            <>
              <div className="table-wrapper">
                <table>
                  <thead><tr>
                    <th>Student</th><th>Adm. No</th><th>Class</th><th>Gender</th>
                    <th>Parent Mobile</th><th>{school?.oldSession ? 'Status now' : 'Status'}</th><th>Actions</th>
                  </tr></thead>
                  <tbody>
                    {students.map(s => (
                      <tr key={s._id}>
                        <td>
                          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                            <Avatar src={s.photo?.url} name={`${s.firstName} ${s.lastName||''}`} size="sm" />
                            <div>
                              <div style={{ fontWeight:500 }}>{s.firstName} {s.lastName}</div>
                              <div style={{ fontSize: '0.88rem', color:'var(--gray-400)' }}>Roll: {s.rollNumber || '—'}</div>
                            </div>
                          </div>
                        </td>
                        <td style={{ fontSize: '0.97rem' }}>{s.admissionNumber}</td>
                        <td>{s.class?.name}{s.section ? ` / ${s.section}` : ''}</td>
                        <td style={{ textTransform:'capitalize' }}>{s.gender}</td>
                        <td>{s.guardians?.[0]?.mobile || '—'}</td>
                        <td><span className={`badge badge-${s.status==='active'?'success':s.status==='transferred'?'info':'gray'}`}>{s.status}</span></td>
                        <td>
                          <div style={{ display:'flex', gap:6 }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/admin/students/${s._id}`)}>View</button>
                            <button className="edit-only btn btn-ghost btn-sm" onClick={() => navigate(`/admin/students/${s._id}/edit`)}>Edit</button>
                            {s.status === 'active' && <button className="edit-only btn btn-ghost btn-sm" style={{ color:'var(--danger)' }} onClick={() => setDeleteId(s._id)}>Deactivate</button>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={filters.page} pages={pagination?.pages} onPage={p => setFilters(f => ({ ...f, page:p }))} />
            </>
          )}
        </div>
      )}

      <ConfirmDialog
        isOpen={!!deleteId} onClose={() => setDeleteId(null)} onConfirm={handleDelete}
        title="Deactivate Student" message="The student's login will stop working. You can make the student active again from the profile page."
        confirmLabel="Deactivate" danger
      />

      {/* Stats Modal */}
      <Modal isOpen={statsModal} onClose={() => setStatsModal(false)} title="📊 Student Statistics">
        {statsLoading ? <PageLoader /> : stats ? (
          <div>
            <div style={{ display:'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap:12, marginBottom:20 }}>
              <div style={{ background:'var(--primary-50,#eff6ff)', borderRadius:10, padding:'14px 16px', textAlign:'center' }}>
                <div style={{ fontSize:'1.8rem', fontWeight:700, color:'var(--primary)' }}>{stats.total}</div>
                <div style={{ fontSize: '0.88rem', color:'var(--gray-500)' }}>Total Students</div>
              </div>
              <div style={{ background:'var(--success-bg)', borderRadius:10, padding:'14px 16px', textAlign:'center' }}>
                <div style={{ fontSize:'1.8rem', fontWeight:700, color:'var(--success)' }}>{stats.active}</div>
                <div style={{ fontSize: '0.88rem', color:'var(--gray-500)' }}>Active</div>
              </div>
              <div style={{ background:'var(--danger-bg)', borderRadius:10, padding:'14px 16px', textAlign:'center' }}>
                <div style={{ fontSize:'1.8rem', fontWeight:700, color:'var(--danger)' }}>{stats.inactive}</div>
                <div style={{ fontSize: '0.88rem', color:'var(--gray-500)' }}>Inactive</div>
              </div>
            </div>

            {stats.genderDist?.length > 0 && (
              <div style={{ marginBottom:20 }}>
                <div style={{ fontWeight:600, fontSize: '0.97rem', marginBottom:8 }}>Gender Distribution</div>
                <div style={{ display:'flex', gap:12 }}>
                  {stats.genderDist.map(g => (
                    <div key={g._id} style={{ flex:1, background:'var(--gray-50,#f9fafb)', borderRadius:8, padding:'10px 14px', textAlign:'center' }}>
                      <div style={{ fontWeight:600, textTransform:'capitalize' }}>{g._id || 'Unknown'}</div>
                      <div style={{ fontSize:'1.4rem', fontWeight:700 }}>{g.count}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {stats.classDist?.length > 0 && (
              <div>
                <div style={{ fontWeight:600, fontSize: '0.97rem', marginBottom:8 }}>Students per Class</div>
                <div className="table-wrapper">
                  <table>
                    <thead><tr><th>Class</th><th>Count</th></tr></thead>
                    <tbody>
                      {stats.classDist.map(c => (
                        <tr key={c._id}>
                          <td>{c._id}</td>
                          <td><strong>{c.count}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        ) : <div style={{ textAlign:'center', color:'var(--gray-400)', padding:24 }}>No stats available</div>}
      </Modal>
    </div>
  );
}
