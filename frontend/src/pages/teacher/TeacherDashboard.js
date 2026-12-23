import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { dashboardAPI } from '../../api';
import { Card, StatCard, PageLoader } from '../../components/common';
import { fmtDate } from '../../utils/helpers';
import toast from 'react-hot-toast';

export default function TeacherDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    dashboardAPI.getTeacher()
      .then(r => setData(r.data.data))
      .catch(() => toast.error('Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageLoader message="Loading dashboard..." />;
  const { homeworks = [], notices = [], pendingLeaves = 0, todayMarked = 0 } = data || {};

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <h1>Teacher Dashboard</h1>
          <p>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</p>
        </div>
        <button className="btn btn-primary" onClick={() => navigate('/teacher/attendance')}>Mark Attendance</button>
      </div>

      <div className="grid-4 mb-5">
        <StatCard icon="📚" label="Active Homework" value={homeworks.length} />
        <StatCard icon="⏳" label="Pending Leaves" value={pendingLeaves} color="var(--warning)" bg="var(--warning-bg)" />
        <StatCard icon="✅" label="Attendance Marked Today" value={todayMarked} color="var(--success)" bg="var(--success-bg)" />
        <StatCard icon="📢" label="Notices" value={notices.length} color="var(--info)" bg="var(--info-bg)" />
      </div>

      <div className="grid-2">
        <Card title="Pending Homework" action={
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/teacher/homework')}>View All</button>
        }>
          {homeworks.length === 0
            ? <p style={{ color: 'var(--gray-400)', fontSize: '0.97rem' }}>No active homework</p>
            : homeworks.map(hw => (
              <div key={hw._id} className="list-row"><strong translate="no">{hw.subject} — {hw.title}</strong><small>Due: {fmtDate(hw.dueDate)}</small></div>
            ))
          }
        </Card>

        <Card title="Recent Notices">
          {notices.length === 0
            ? <p style={{ color: 'var(--gray-400)', fontSize: '0.97rem' }}>No notices</p>
            : notices.map(n => (
              <div key={n._id} className="list-row"><strong translate="no">{n.title}</strong><small>{fmtDate(n.publishDate)}</small></div>
            ))
          }
        </Card>
      </div>
    </div>
  );
}
