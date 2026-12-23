import React, { useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useNavigate } from 'react-router-dom';
import { dashboardAPI } from '../../api';
import { Card, StatCard, PageLoader } from '../../components/common';
import { fmtDate } from '../../utils/helpers';
import toast from 'react-hot-toast';

export default function StudentDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    dashboardAPI.getStudent()
      .then(r => setData(r.data.data))
      .catch(() => toast.error('Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageLoader message="Loading dashboard..." />;
  const { pendingFees = 0, pendingFeeAmount = 0, homeworks = [], results = [], notices = [] } = data || {};

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <h1>Student Dashboard</h1>
          <p>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</p>
        </div>
      </div>

      <div className="grid-4 mb-5">
        <StatCard icon="💰" label="Pending Fee" value={`₹${Number(pendingFeeAmount).toLocaleString('en-IN')}`} color="var(--danger)" bg="var(--danger-bg)" />
        <StatCard icon="📚" label="Active Homework" value={homeworks.length} />
        <StatCard icon="📝" label="Recent Results" value={results.length} color="var(--success)" bg="var(--success-bg)" />
        <StatCard icon="📢" label="Notices" value={notices.length} color="var(--info)" bg="var(--info-bg)" />
      </div>

      <div className="grid-2">
        <Card title="Upcoming Homework" action={<button className="btn btn-ghost btn-sm" onClick={() => navigate('/student/homework')}>View All</button>}>
          {homeworks.length === 0
            ? <p style={{ color: 'var(--gray-400)', fontSize: '0.97rem' }}>No pending homework <Icon e="🎉" size={16} /></p>
            : homeworks.slice(0, 5).map(hw => (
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

      {pendingFees > 0 && (
        <Card title="Fee Alert" className="mt-4">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <p style={{ color: 'var(--danger)', fontWeight: 600 }}>You have {pendingFees} pending fee payment(s).</p>
              <p style={{ fontSize: '0.97rem', color: 'var(--gray-500)' }}>Total due: ₹{Number(pendingFeeAmount).toLocaleString('en-IN')}</p>
            </div>
            <button className="btn btn-danger" onClick={() => navigate('/student/fees')}>View Fees</button>
          </div>
        </Card>
      )}
    </div>
  );
}
