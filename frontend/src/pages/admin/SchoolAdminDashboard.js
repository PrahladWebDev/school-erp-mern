import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { dashboardAPI } from '../../api';
import { StatCard, Card, PageLoader } from '../../components/common';
import { inr, fmtDate } from '../../utils/helpers';
import { Icon } from '../../components/common/Icon';
import { ChevronRight } from 'lucide-react';
import OldSessionDashboard from '../../components/common/OldSessionDashboard';
import toast from 'react-hot-toast';

export default function SchoolAdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    dashboardAPI.getSchoolAdmin()
      .then(r => setData(r.data.data))
      .catch(() => toast.error('Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageLoader />;
  if (data?.session) return <OldSessionDashboard data={data.session} />;
  const { stats = {}, recentAdmissions = [], recentNotices = [], notMarked = [], upcoming = [], birthdays = [], holiday } = data || {};
  const { todayAttendance = {}, feeCollection = {} } = stats;

  const { present = 0, absent = 0 } = todayAttendance;
  const marked = present + absent;
  const todo = [
    notMarked.length > 0 && ['✅', 'Attendance not marked', notMarked.join(', '), notMarked.length, '/admin/attendance'],
    stats.pendingLeaves > 0 && ['🌿', 'Leave requests', 'Approve or reject', stats.pendingLeaves, '/admin/leaves'],
    stats.followUps > 0 && ['🗂️', 'Admission follow-ups', 'Families to call today', stats.followUps, '/admin/admissions'],
    stats.overdueBooks > 0 && ['📖', 'Overdue books', 'Remind the borrowers', stats.overdueBooks, '/admin/library']
  ].filter(Boolean);
  const total = Number(feeCollection.total) || 0;
  const share = (n) => `${total ? (Number(n) || 0) / total * 100 : 0}%`;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <h1>School Dashboard</h1>
          <p>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        </div>
        <div className="row-actions">
          <button className="btn btn-outline" onClick={() => navigate('/admin/fees/collect')}><Icon e="💰" />Collect Fee</button>
          <button className="btn btn-primary" onClick={() => navigate('/admin/students/add')}><Icon e="🎓" />Admit Student</button>
        </div>
      </div>

      <div className="grid-4 mb-5">
        <StatCard icon="👨‍🎓" label="Students" value={stats.totalStudents} />
        <StatCard icon="👩‍🏫" label="Teachers" value={stats.totalTeachers} color="var(--info)" bg="var(--info-bg)" />
        <StatCard icon="💵" label="Fees received today" value={inr(stats.collectedToday)} color="var(--success)" bg="var(--success-bg)" />
        <StatCard icon="⏰" label="Overdue fees" value={stats.pendingFees} color="var(--danger)" bg="var(--danger-bg)" />
      </div>

      <div className="dash">
        <div>
          <Card title="Today's Attendance" action={<button className="btn btn-outline btn-sm" onClick={() => navigate('/admin/attendance')}>Mark Attendance</button>}>
            {holiday ? <p>Holiday: {holiday}</p> : !marked ? <p>Not marked yet</p> : <>
              <div style={{ fontSize: '2.4rem', fontWeight: 800, lineHeight: 1.1, marginBottom: 10 }}>{todayAttendance.attendancePercentage || 0}%</div>
              <div className="split-bar"><i style={{ flex: present, background: 'var(--success)' }} /><i style={{ flex: absent, background: 'var(--danger)' }} /></div>
              <div className="key"><div><i style={{ background: 'var(--success)' }} /><span>Present</span><b>{present}</b></div><div><i style={{ background: 'var(--danger)' }} /><span>Absent</span><b>{absent}</b></div></div>
            </>}
          </Card>

          <Card title="Fees this session" action={<button className="btn btn-outline btn-sm" onClick={() => navigate('/admin/fees')}>Manage Fees</button>}>
            <div style={{ fontSize: '2.4rem', fontWeight: 800, lineHeight: 1.1, marginBottom: 10 }}>{inr(feeCollection.collected)}</div>
            <div className="split-bar"><i style={{ width: share(feeCollection.collected), background: 'var(--primary)' }} /></div>
            <div className="key"><div><i style={{ background: 'var(--primary)' }} /><span>Collected</span><b>{inr(feeCollection.collected)}</b></div><div><i style={{ background: 'var(--gray-300)' }} /><span>Outstanding</span><b>{inr(feeCollection.due)}</b></div><div><span>Total Fees</span><b>{inr(total)}</b></div></div>
          </Card>

          <Card title="Recent Admissions">
            {!recentAdmissions.length ? <p>No recent admissions</p> : <div className="table-wrapper"><table>
              <thead><tr><th>Name</th><th>Adm. No</th><th>Class</th><th>Admitted On</th></tr></thead>
              <tbody>{recentAdmissions.map(s => (
                <tr key={s._id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/admin/students/${s._id}`)}>
                  <td><strong translate="no">{s.firstName} {s.lastName}</strong></td><td>{s.admissionNumber}</td><td>{s.class?.name}{s.section ? ` ${s.section}` : ''}</td><td>{fmtDate(s.admissionDate || s.createdAt)}</td>
                </tr>
              ))}</tbody>
            </table></div>}
          </Card>
        </div>

        <div>
          <Card title="To do today">
            {birthdays.length > 0 && <p style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}><Icon e="🎂" /><span translate="no">{birthdays.map(b => `${b.name} (${b.className})`).join(', ')}</span></p>}
            {!todo.length ? <p>Nothing is waiting.</p> : <div className="todo">{todo.map(([icon, title, sub, count, to]) => (
              <button type="button" key={to} className="todo-row" onClick={() => navigate(to)}><Icon e={icon} size={20} /><span>{title}<small>{sub}</small></span><b>{count}</b><ChevronRight size={18} aria-hidden="true" /></button>
            ))}</div>}
          </Card>
          <Card title="Coming Up" action={<button className="btn btn-ghost btn-sm" onClick={() => navigate('/admin/calendar')}>Calendar</button>}>
            {!upcoming.length ? <p>Nothing planned</p> : upcoming.map(e => <div key={e._id} className="list-row"><strong translate="no">{e.title}</strong><small>{fmtDate(e.startDate)}</small></div>)}
          </Card>
          <Card title="Recent Notices" action={<button className="btn btn-ghost btn-sm" onClick={() => navigate('/admin/notices')}>View All</button>}>
            {!recentNotices.length ? <p>No notices</p> : recentNotices.map(n => <div key={n._id} className="list-row"><strong translate="no">{n.title}</strong><small>{fmtDate(n.publishDate)}</small></div>)}
          </Card>
        </div>
      </div>
    </div>
  );
}
