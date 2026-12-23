import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { dashboardAPI } from '../../api';
import { Card, PageLoader } from '../../components/common';
import { ROLE_LABELS } from '../../utils/roles';
import { inr, fmtDate, errMsg } from '../../utils/helpers';

export default function OfficeDashboard() {
  const { user } = useSelector(s => s.auth);
  const [data, setData] = useState(null);
  useEffect(() => { dashboardAPI.getOffice().then(r => setData(r.data.data)).catch(err => { toast.error(errMsg(err)); setData({ cards: [], notices: [] }); }); }, []);
  if (!data) return <PageLoader />;
  return (
    <div>
      <div className="page-header"><div className="page-header-left"><h1 translate="no">{user.name}</h1><p>{ROLE_LABELS[user.role]}</p></div></div>
      <div className="grid-4 mb-4">{data.cards.map(c => (
        <Link key={c.label} to={c.to} className="stat-card" style={{ textDecoration: 'none', color: 'inherit' }}><div className="stat-info"><div className="stat-value">{c.money ? inr(c.value) : c.value}</div><div className="stat-label">{c.label}</div></div></Link>
      ))}</div>
      <Card title="Notices" action={<Link to="/admin/notices" className="btn btn-ghost btn-sm">View all</Link>}>
        {!data.notices.length ? <p style={{ color: 'var(--gray-500)', margin: 0 }}>No notices yet.</p> : data.notices.map(n => (
          <div key={n._id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--gray-100)' }}><span translate="no">{n.title}</span><span style={{ color: 'var(--gray-500)', fontSize: '0.92rem', whiteSpace: 'nowrap' }}>{fmtDate(n.publishDate)}</span></div>
        ))}
      </Card>
    </div>
  );
}
