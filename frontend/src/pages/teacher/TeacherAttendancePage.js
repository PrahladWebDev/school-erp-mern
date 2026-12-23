import React, { useEffect, useState } from 'react';
import { Icon, withIcon } from '../../components/common/Icon';
import { useSelector } from 'react-redux';
import { attendanceAPI, classAPI, studentAPI } from '../../api';
import { Card, PageLoader } from '../../components/common';
import { todayStr } from '../../utils/helpers';
import toast from 'react-hot-toast';

const STATUS_OPTS = [
  { value: 'present', label: 'P',  color: '#16a34a', bg: '#f0fdf4' },
  { value: 'absent',  label: 'A',  color: '#dc2626', bg: '#fef2f2' },
  { value: 'late',    label: 'L',  color: '#d97706', bg: '#fffbeb' },
  { value: 'leave',   label: 'LE', color: '#0284c7', bg: '#f0f9ff' },
];

const ROLE_LABEL = {
  school_admin: 'Admin',
  teacher: 'Teacher',
  super_admin: 'Super Admin',
};

export default function TeacherAttendancePage() {
  const { school, user } = useSelector(s => s.auth);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [records, setRecords] = useState({});
  const [markedInfo, setMarkedInfo] = useState(null);
  const [form, setForm] = useState({
    classId: '', section: '', date: todayStr()
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [alreadyMarked, setAlreadyMarked] = useState(false);
  const [holiday, setHoliday] = useState(null);

  useEffect(() => {
    classAPI.getAll({ academicYear: school?.currentAcademicYear })
      .then(r => setClasses(r.data.data.classes || []))
      .catch(() => toast.error('Failed to load classes'));
  }, [school]);

  const loadData = async () => {
    if (!form.classId || !form.date) return;
    setLoading(true);
    try {
      const [attRes, stuRes] = await Promise.all([
        attendanceAPI.get({ classId: form.classId, section: form.section, date: form.date }),
        studentAPI.getAll({
          classId: form.classId, section: form.section,
          status: 'active', limit: 500, sortBy: 'rollNumber',
          academicYear: school?.currentAcademicYear
        })
      ]);
      const stuList = stuRes.data.data.students || [];
      setStudents(stuList);

      const { attendance = [], holiday: holidayName, onLeave = [] } = attRes.data.data;
      setHoliday(holidayName);

      // One register per section: "All Sections" reads every one of them
      const init = {};
      attendance.forEach(reg => reg.records.forEach(r => {
        const sid = r.studentId?._id || r.studentId;
        if (sid) init[sid] = r.status;
      }));
      const last = [...attendance].sort((x, y) => new Date(y.markedAt) - new Date(x.markedAt))[0];
      setAlreadyMarked(attendance.length > 0);
      setMarkedInfo(last ? { markedByName: last.markedByName, markedByRole: last.markedByRole, markedAt: last.markedAt } : null);
      // Not marked yet → present, unless a leave is approved for this day
      // A section that already has a register (card scanning): missing means absent
      const started = new Set(attendance.map(reg => reg.section || ''));
      stuList.forEach(s => { if (!init[s._id]) init[s._id] = onLeave.includes(s._id) ? 'leave' : started.has(s.section || '') ? 'absent' : 'present'; });
      setRecords(init);
    } catch {
      toast.error('Failed to load attendance data');
    } finally { setLoading(false); }
  };

  useEffect(() => { loadData(); }, [form.classId, form.section, form.date]);

  const handleMark = async () => {
    if (!form.classId) return toast.error('Select a class');
    if (students.length === 0) return toast.error('No students found');
    setSaving(true);
    try {
      await attendanceAPI.mark({
        classId: form.classId,
        section: form.section || undefined,
        date: form.date,
        academicYear: school?.currentAcademicYear,
        records: students.map(s => ({ studentId: s._id, status: records[s._id] || 'present' }))
      });
      toast.success(alreadyMarked ? 'Attendance updated!' : 'Attendance marked!');
      setAlreadyMarked(true);
      setMarkedInfo({
        markedByName: user?.name || 'Teacher',
        markedByRole: user?.role || 'teacher',
        markedAt: new Date().toISOString(),
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to mark attendance');
    } finally { setSaving(false); }
  };

  const selectedClassDef = classes.find(c => c._id === form.classId);
  const counts = { present: 0, absent: 0, late: 0, leave: 0 };
  Object.values(records).forEach(s => { if (counts[s] !== undefined) counts[s]++; });

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Mark Attendance</h1></div>
      </div>

      <Card title="Select Class & Date">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 16 }}>
          <div className="form-group">
            <label className="form-label">Class *</label>
            <select className="form-select" value={form.classId}
              onChange={e => setForm(f => ({ ...f, classId: e.target.value, section: '' }))}>
              <option value="">Select Class</option>
              {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Section</label>
            <select className="form-select" value={form.section}
              onChange={e => setForm(f => ({ ...f, section: e.target.value }))}>
              <option value="">All Sections</option>
              {(selectedClassDef?.sections || []).map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Date *</label>
            <input className="form-input" type="date" value={form.date}
              max={todayStr()}
              onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
          </div>
        </div>
      </Card>

      {holiday ? <div className="note note-info">This day is a holiday: {holiday}. Attendance is not needed.</div> : loading ? <PageLoader message="Loading students..." /> : students.length > 0 ? (
        <Card title={`Students (${students.length})`}>
          {/* Already marked banner showing who did it */}
          {alreadyMarked && (
            <div style={{
              background: 'var(--warning-bg)', border: '1px solid #fde68a', borderRadius: 8,
              padding: '10px 14px', marginBottom: 16, fontSize: '0.97rem', color: '#92400e',
              display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'
            }}>
              <span><Icon e="⚠️" size={16} /> Attendance already marked</span>
              {markedInfo?.markedByRole && (
                <span style={{
                  background: markedInfo.markedByRole === 'teacher' ? '#16a34a' : '#1e3a5f',
                  color: '#fff', borderRadius: 99, padding: '1px 8px', fontSize: '0.85rem', fontWeight: 600
                }}>
                  {ROLE_LABEL[markedInfo.markedByRole] || markedInfo.markedByRole}
                </span>
              )}
              {markedInfo?.markedByName && <span>{markedInfo.markedByName}</span>}
              {markedInfo?.markedAt && (
                <span style={{ fontSize: '0.9rem', color: '#b45309' }}>
                  · {new Date(markedInfo.markedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
              <span>— You can update it below.</span>
            </div>
          )}

          {/* Summary bar */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10, marginBottom: 16 }}>
            {STATUS_OPTS.map(o => (
              <div key={o.value} style={{ textAlign: 'center', padding: '8px', background: o.bg, borderRadius: 8 }}>
                <div style={{ fontSize: '1.3rem', fontWeight: 700, color: o.color }}>{counts[o.value]}</div>
                <div style={{ fontSize: '0.85rem', color: o.color, fontWeight: 600, }}>{o.value}</div>
              </div>
            ))}
          </div>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>#</th><th>Adm. No</th><th>Student</th><th>Sec</th>
                  {STATUS_OPTS.map(o => <th key={o.value} style={{ textAlign: 'center', minWidth: 44 }}>{o.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {students.map((s, i) => {
                  const cur = records[s._id] || 'present';
                  const opt = STATUS_OPTS.find(o => o.value === cur);
                  return (
                    <tr key={s._id} style={{ background: opt?.bg + '55' }}>
                      <td style={{ color: 'var(--gray-400)', fontSize: '0.92rem' }}>{i + 1}</td>
                      <td style={{ fontWeight: 500, fontSize: '0.95rem' }}>{s.admissionNumber}</td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{s.firstName} {s.lastName}</div>
                        {s.rollNumber && <div style={{ fontSize: '0.85rem', color: 'var(--gray-400)' }}>Roll: {s.rollNumber}</div>}
                      </td>
                      <td style={{ color: 'var(--gray-400)' }}>{s.section || '—'}</td>
                      {STATUS_OPTS.map(o => (
                        <td key={o.value} style={{ textAlign: 'center' }}>
                          <button
                            onClick={() => setRecords(r => ({ ...r, [s._id]: o.value }))}
                            title={o.value}
                            style={{
                              width: 36, height: 36, borderRadius: 8, border: '2px solid',
                              borderColor: cur === o.value ? o.color : 'transparent',
                              background: cur === o.value ? o.bg : 'var(--gray-100)',
                              color: cur === o.value ? o.color : 'var(--gray-400)',
                              fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer'
                            }}
                          >{o.label}</button>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 16 }}>
            <button className="btn btn-primary" onClick={handleMark} disabled={saving}>
              {withIcon(saving ? 'Saving...' : alreadyMarked ? '✓ Update Attendance' : '✓ Submit Attendance')}
            </button>
          </div>
        </Card>
      ) : form.classId ? (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--gray-400)' }}>
          No students found for selected class/section
        </div>
      ) : null}
    </div>
  );
}
