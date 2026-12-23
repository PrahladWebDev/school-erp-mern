import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { classAPI } from '../../api';
import { openSession } from '../../utils/session';

let known = null; // asked once; the top bar and the menu both show it

export default function SessionPicker({ className = '' }) {
  const school = useSelector(s => s.auth.school);
  const [list, setList] = useState(known || []);
  const now = school?.realYear || school?.currentAcademicYear;
  useEffect(() => {
    if (known) return;
    classAPI.getSessions().then(r => { known = r.data.data.sessions; setList(known); }).catch(() => {});
  }, []);
  if (!now) return null;
  const years = [...new Set([now, ...list, school.currentAcademicYear])].sort().reverse();
  return (
    <label className={`session-pick ${className}`}><span>Session</span>
      <select value={school.currentAcademicYear} onChange={e => openSession(e.target.value, now)} aria-label="Session" title="Session">
        {years.map(y => <option key={y} value={y}>{y}</option>)}
      </select>
    </label>
  );
}
