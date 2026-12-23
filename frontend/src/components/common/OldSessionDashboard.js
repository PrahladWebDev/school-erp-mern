import React from 'react';
import { useNavigate } from 'react-router-dom';
import { StatCard, Card } from './index';
import { inr } from '../../utils/helpers';

const pct = (n) => (n === null || n === undefined ? '—' : `${n}%`);

// How one finished session went: shown instead of "today" when an old session is open
export default function OldSessionDashboard({ data }) {
  const navigate = useNavigate();
  const go = (to, text) => <button className="btn btn-ghost btn-sm" onClick={() => navigate(to)}>{text}</button>;
  return (
    <div>
      <div className="page-header"><div className="page-header-left"><h1>{`Session ${data.year}`}</h1><p>{`${data.newAdmissions} new admissions, ${data.exams} exams held`}</p></div></div>
      <div className="grid-4 mb-5">
        <StatCard icon="👨‍🎓" label="Students" value={data.students} />
        <StatCard icon="✅" label="Average attendance" value={pct(data.attendance)} color="var(--info)" bg="var(--info-bg)" />
        <StatCard icon="🏆" label="Exams passed" value={pct(data.passed)} color="var(--success)" bg="var(--success-bg)" />
        <StatCard icon="⏰" label="Fees still due" value={inr(data.due)} color="var(--danger)" bg="var(--danger-bg)" />
      </div>
      <Card title="Money" className="mb-4" action={go('/admin/accounting', 'Accounting')}>
        <div className="key"><div><span>Fees collected</span><b>{inr(data.collected)}</b></div><div><span>Expenses</span><b>{inr(data.expenses)}</b></div><div><span>Balance</span><b>{inr(data.collected - data.expenses)}</b></div></div>
      </Card>
      <Card title="Class by class">
        <div className="table-wrapper"><table>
          <thead><tr><th>Class</th><th>Students</th><th>Attendance</th><th>Passed</th><th>Fees collected</th><th>Fees due</th><th /></tr></thead>
          <tbody>{data.classes.map(c => (
            <tr key={c._id}><td><strong>{c.name}</strong></td><td>{c.students}</td><td>{pct(c.attendance)}</td><td>{pct(c.passed)}</td><td>{inr(c.collected)}</td><td>{inr(c.due)}</td>
              <td>{go(`/admin/students?classId=${c._id}`, 'Students')}</td></tr>
          ))}</tbody>
        </table></div>
      </Card>
    </div>
  );
}
