import React, { useEffect, useMemo, useState } from 'react';
import { publicAPI, media } from '../../api';
import { Icon } from './Icon';
import { ROLE_LABELS } from '../../utils/roles';

const ORDER = ['school_admin', 'teacher', 'parent', 'student', 'accountant', 'librarian', 'receptionist', 'transport_manager', 'super_admin'];
const ICONS = { super_admin: '🛡️', school_admin: '🏫', teacher: '👩‍🏫', accountant: '💰', librarian: '📖', receptionist: '🛎️', transport_manager: '🚌', parent: '👪', student: '🎓' };
const PAGE = 30;

/**
 * Every demo account, straight from the database. One click fills the form and
 * logs in. The server lists only accounts made by the seeder, never real users.
 */
export default function DemoLogins({ onPick, disabled }) {
  const [data, setData] = useState(null);
  const [school, setSchool] = useState('');
  const [role, setRole] = useState('');
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    publicAPI.getDemoLogins().then(r => {
      setData(r.data.data);
      setSchool(r.data.data.schools[0]?._id || '');
    }).catch(() => {}); // no demo data: the normal form is enough
  }, []);
  useEffect(() => { setShown(PAGE); }, [school, role, search]);

  // The super admin belongs to no school, so it shows with all of them
  const here = useMemo(() => (data?.logins || []).filter(l => !l.schoolId || l.schoolId === school), [data, school]);
  const roles = ORDER.filter(r => here.some(l => l.role === r));
  const q = search.trim().toLowerCase();
  // Without a filter: one of each role first, so every role is one click away
  const list = useMemo(() => {
    if (role || q) return here.filter(l => (!role || l.role === role) && (!q || `${l.name} ${l.email}`.toLowerCase().includes(q)));
    const first = ORDER.map(r => here.find(l => l.role === r)).filter(Boolean);
    return [...first, ...here.filter(l => !first.includes(l))];
  }, [here, role, q]);

  if (!data?.logins.length) return null;
  return (
    <section className="demo-logins" aria-label="Demo logins">
      <h2>Try a demo school</h2>
      <p>Tap any person to log in as them.</p>
      <div className="demo-tools">
        <select className="form-select" aria-label="School" value={school} onChange={e => { setSchool(e.target.value); setRole(''); }}>
          {data.schools.map(s => <option key={s._id} value={s._id} translate="no">{s.name}</option>)}
        </select>
        <input className="form-input" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or email" aria-label="Search demo logins" />
      </div>
      <div className="seg">
        <button type="button" className={!role ? 'on' : ''} onClick={() => setRole('')}>All</button>
        {roles.map(r => <button type="button" key={r} className={role === r ? 'on' : ''} onClick={() => setRole(r)}>{ROLE_LABELS[r]} ({here.filter(l => l.role === r).length})</button>)}
      </div>
      <div className="demo-list">
        {list.slice(0, shown).map(l => (
          <button type="button" key={l.email} className="demo-row" disabled={disabled} onClick={() => onPick(l)}>
            {l.photo ? <img className="demo-icon" src={media(l.photo)} alt="" loading="lazy" /> : <span className="demo-icon"><Icon e={ICONS[l.role]} size={19} /></span>}
            <span className="demo-text">
              <strong translate="no">{l.name}</strong>
              <small translate="no">{l.email}</small>
              <small translate="no">{l.password}</small>
            </span>
            <span className="demo-role">{ROLE_LABELS[l.role]}</span>
          </button>
        ))}
        {!list.length && <p>No account found</p>}
        {list.length > shown && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShown(n => n + 100)}>Show more</button>}
      </div>
    </section>
  );
}
