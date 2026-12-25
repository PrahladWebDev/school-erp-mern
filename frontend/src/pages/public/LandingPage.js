import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Brand } from '../../components/common/AuthShell';
import LangSwitch from '../../components/common/LangSwitch';
import PolicyLinks from '../../components/common/PolicyLinks';
import { Icon } from '../../components/common/Icon';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const START = [['Aarav Sharma', 'PPPP'], ['Diya Verma', 'PPAP'], ['Imran Khan', 'PPPP'], ['Kavya Joshi', 'PLPP'], ['Rohan Yadav', 'PPPA'], ['Sneha Gupta', 'PPPP']];
const NEXT = { '': 'P', P: 'A', A: 'L', L: 'P' };

// A page of the attendance register. Today's column can be marked by tapping.
function Register() {
  const [today, setToday] = useState(['P', 'P', '', '', '', '']);
  const mark = (i) => setToday(t => t.map((v, k) => (k === i ? NEXT[v] : v)));
  const left = today.filter(v => !v).length;
  const absent = today.filter(v => v === 'A').length;
  return (
    <div className="reg">
      <div className="reg-head"><div>Class 5 A</div><span>Attendance register</span></div>
      <table>
        <thead><tr><th>Name</th>{DAYS.map((d, i) => <th key={d} className={i === 4 ? 'now' : ''}>{d}</th>)}</tr></thead>
        <tbody>{START.map(([name, marks], i) => (
          <tr key={name}>
            <td translate="no">{name}</td>
            {[...marks].map((m, k) => <td key={k} className={m} translate="no">{m}</td>)}
            <td className="now"><button type="button" className={today[i]} translate="no" onClick={() => mark(i)} aria-label={`${name}: ${{ P: 'present', A: 'absent', L: 'late' }[today[i]] || 'not marked'}`}>{today[i] || '·'}</button></td>
          </tr>
        ))}</tbody>
      </table>
      <div className="reg-foot" aria-live="polite">
        <div>{left ? 'Tap Friday to mark it' : absent ? 'Saved. Parents of absent children are told.' : 'Saved. Everyone is here.'}</div>
        <span>{`${6 - left - absent} of 6 present`}</span>
      </div>
    </div>
  );
}

const DAY = [
  ['7:10', 'Bus', 'Each route shows its stops, the driver\'s number and which children get on.'],
  ['8:00', 'Attendance', 'Scan ID cards at the gate, or mark the class on a phone. Parents of absent children get a notification.'],
  ['10:00', 'Fee counter', 'Take several fees on one receipt. Late fees, concessions and dues are worked out for you.'],
  ['11:30', 'Early pickup', 'A child leaves only after the parent shares an OTP. The gate pass prints with it.'],
  ['12:30', 'Library', 'Issue and take back books. The fine for late returns is added automatically.'],
  ['2:00', 'Homework', 'Teachers post it once. Students and parents see it the same afternoon.'],
  ['4:00', 'Office', 'Day book, salaries, expenses and tomorrow\'s admission follow-ups in one place.']
];
const PEOPLE = [
  ['🏫', 'School admin', 'Sees the whole school: students, staff, exams, fees and reports.'],
  ['👩‍🏫', 'Teachers', 'Attendance, homework, marks, timetable and their own leave.'],
  ['👪', 'Parents', 'Attendance, fees, results and complaints for each child, from one login.'],
  ['🎓', 'Students', 'Timetable, homework, admit cards and report cards.'],
  ['💰', 'Accountant', 'Fee collection, expenses and salaries.'],
  ['🛎️', 'Receptionist', 'Admissions, visitors, gate passes and the helpdesk.'],
  ['📖', 'Librarian', 'Books, issues, returns and fines.'],
  ['🚌', 'Transport manager', 'Routes, stops and seats.']
];

export default function LandingPage() {
  return (
    <div className="lp">
      <div className="lp-hero">
        <header className="lp-wrap lp-nav"><Brand /><div><LangSwitch /><Link to="/login" className="btn btn-accent">Log in</Link></div></header>
        <section className="lp-wrap lp-hero-grid">
          <div>
            <h1>The school register, open on every phone</h1>
            <p>Teachers mark attendance, the office collects fees, and parents see it on their own phone. In Hindi and English.</p>
            <div className="lp-cta"><Link to="/login" className="btn btn-accent btn-lg">Try a demo school</Link><a href="#day" className="btn btn-line btn-lg">See a school day</a></div>
          </div>
          <Register />
        </section>
      </div>

      <section id="day" className="lp-section lp-wrap">
        <h2>One school day, start to finish</h2>
        <ol className="lp-day">{DAY.map(([time, title, text]) => <li key={time}><time>{time}</time><strong>{title}</strong><p>{text}</p></li>)}</ol>
      </section>

      <section className="lp-section lp-people"><div className="lp-wrap">
        <h2>Everyone gets their own login</h2>
        <dl>{PEOPLE.map(([icon, who, what]) => <div key={who}><Icon e={icon} size={30} /><dt>{who}</dt><dd>{what}</dd></div>)}</dl>
      </div></section>

      <section className="lp-end"><div className="lp-wrap"><h2>Open a demo school and look around</h2><Link to="/login" className="btn btn-lg">Try a demo school</Link></div></section>
      <footer className="lp-wrap lp-foot"><Brand /><PolicyLinks /><span>© {new Date().getFullYear()} School ERP</span></footer>
    </div>
  );
}
