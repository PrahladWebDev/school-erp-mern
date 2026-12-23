import React, { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { sessionDay } from '../../utils/session';
import toast from 'react-hot-toast';
import { attendanceAPI } from '../../api';
import { Card, PageLoader, Avatar } from '../../components/common';
import { todayStr, titleCase, errMsg } from '../../utils/helpers';

const OPTIONS = [['present', 'Present'], ['absent', 'Absent'], ['late', 'Late'], ['half_day', 'Half day'], ['leave', 'Leave']];

export default function StaffAttendancePage() {
  const school = useSelector(s => s.auth.school);
  const [date, setDate] = useState(sessionDay(school));
  const [data, setData] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setData(null);
    attendanceAPI.getStaff(date).then(r => setData(r.data.data)).catch(err => { toast.error(errMsg(err)); setData({ staff: [] }); });
  }, [date]);
  useEffect(() => { load(); }, [load]);

  const set = (id, patch) => setData(d => ({ ...d, staff: d.staff.map(s => (s.teacherId === id ? { ...s, ...patch } : s)) }));
  const save = async () => {
    const records = data.staff.filter(s => s.status).map(({ teacherId, status, checkIn, checkOut, remarks }) => ({ teacherId, status, checkIn, checkOut, remarks }));
    if (!records.length) return toast.error('Mark at least one staff member');
    setSaving(true);
    try { const { data: r } = await attendanceAPI.markTeacher({ date, records }); toast.success(r.message); load(); }
    catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Staff Attendance</h1><p>Payroll can use this to deduct for absence</p></div>
        <input className="form-input" style={{ width: 170 }} type="date" aria-label="Date" max={todayStr()} value={date} onChange={e => e.target.value && setDate(e.target.value)} />
      </div>
      {!data ? <PageLoader /> : data.holiday ? <div className="note note-info">Holiday: {data.holiday}</div> : (
        <Card title={school?.oldSession ? 'Staff attendance' : data.marked ? 'Already marked. You can change it below.' : 'Not marked yet'} action={
          <div className="row-actions">
            <button className="edit-only btn btn-ghost btn-sm" onClick={() => setData(d => ({ ...d, staff: d.staff.map(s => (s.status ? s : { ...s, status: 'present' })) }))}>Mark the rest present</button>
            <button className="edit-only btn btn-primary btn-sm" disabled={saving} onClick={save}>{saving ? 'Saving...' : 'Save'}</button>
          </div>}>
          <fieldset className="plain" disabled={!!school?.oldSession}><div className="table-wrapper"><table>
            <thead><tr><th>Staff</th><th>Status</th><th>In</th><th>Out</th><th>Remarks</th></tr></thead>
            <tbody>{data.staff.map(s => (
              <tr key={s.teacherId}>
                <td><div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Avatar src={s.photo?.url} name={s.name} size="sm" /><div><strong>{s.name}</strong><div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{s.employeeId} · {titleCase(s.designation)}</div></div></div></td>
                <td><div className="seg">{OPTIONS.map(([v, l]) => <button key={v} type="button" aria-pressed={s.status === v} className={s.status === v ? 'on' : ''} onClick={() => set(s.teacherId, { status: v })}>{l}</button>)}</div></td>
                <td><input className="form-input" type="time" aria-label="Check in" value={s.checkIn} onChange={e => set(s.teacherId, { checkIn: e.target.value })} /></td>
                <td><input className="form-input" type="time" aria-label="Check out" value={s.checkOut} onChange={e => set(s.teacherId, { checkOut: e.target.value })} /></td>
                <td><input className="form-input" aria-label="Remarks" value={s.remarks} onChange={e => set(s.teacherId, { remarks: e.target.value })} /></td>
              </tr>
            ))}</tbody>
          </table></div></fieldset>
          {!data.staff.length && <p style={{ textAlign: 'center', padding: 24, color: 'var(--gray-500)' }}>No active staff.</p>}
        </Card>
      )}
    </div>
  );
}
