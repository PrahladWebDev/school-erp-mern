import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { publicAPI, media } from '../../api';
import { PageLoader } from '../../components/common';
import { Field } from '../../components/common/forms';
import { errMsg, todayStr } from '../../utils/helpers';

const BLANK = { studentName: '', dateOfBirth: '', gender: '', classSought: '', previousSchool: '', guardianName: '', relation: 'father', mobile: '', email: '', address: '', website: '' };

// Public admission form: /apply/SCHOOLCODE
export default function ApplyPage() {
  const { code } = useParams();
  const [info, setInfo] = useState(undefined);
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(null);
  const set = (k) => (v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => { publicAPI.getSchool(code).then(r => setInfo(r.data.data)).catch(() => setInfo(null)); }, [code]);

  const submit = async (e) => {
    e.preventDefault();
    if (!/^[6-9]\d{9}$/.test(form.mobile)) return toast.error('Enter a valid 10-digit mobile number');
    setSaving(true);
    try { const { data } = await publicAPI.apply(code, form); setDone(data.data.enquiryNumber); window.scrollTo(0, 0); }
    catch (err) { toast.error(errMsg(err, 'Could not send the form')); }
    finally { setSaving(false); }
  };

  if (info === undefined) return <PageLoader />;
  const { school, open } = info || {};
  return (
    <div style={{ minHeight: '100vh', background: 'var(--gray-100)', padding: '32px 16px' }}>
      <div className="card" style={{ maxWidth: 720, margin: '0 auto', padding: 28 }}>
        {!school ? <p style={{ margin: 0 }}>This admission link is not valid. Please check it with the school.</p> : <>
          <div style={{ textAlign: 'center', marginBottom: 24 }}>
            {school.logo?.url && <img src={media(school.logo.url)} alt="" style={{ height: 64, marginBottom: 8 }} />}
            <h1 style={{ fontSize: '1.5rem' }}>{school.name}</h1>
            <p style={{ color: 'var(--gray-500)', fontSize: '0.97rem' }}>{['line1', 'village', 'district', 'state', 'pincode'].map(k => school.address?.[k]).filter(Boolean).join(', ')}{school.phone && <><br />Phone: {school.phone}</>}</p>
          </div>
          {done ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <h2 style={{ fontSize: '1.2rem' }}>Application received</h2>
              <p>Your application number is <strong>{done}</strong>. Please note it down. The school will call you on {form.mobile}.</p>
            </div>
          ) : !open ? <div className="note note-info">Online admissions are closed right now. Please contact the school.</div> : (
            <form onSubmit={submit}>
              <h2 style={{ fontSize: '1.1rem', marginBottom: 14 }}>Admission application, {school.currentAcademicYear}</h2>
              <div className="form-grid">
                <Field label="Student's full name" required value={form.studentName} onChange={set('studentName')} />
                <Field label="Class wanted" required value={form.classSought} onChange={set('classSought')} placeholder="Class 5" />
                <Field label="Date of birth" required type="date" max={todayStr()} value={form.dateOfBirth} onChange={set('dateOfBirth')} />
                <Field label="Gender" required value={form.gender} onChange={set('gender')} options={[{ value: '', label: 'Select' }, { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }, { value: 'other', label: 'Other' }]} />
                <Field label="Parent's name" required value={form.guardianName} onChange={set('guardianName')} />
                <Field label="Relation" value={form.relation} onChange={set('relation')} options={[{ value: 'father', label: 'Father' }, { value: 'mother', label: 'Mother' }, { value: 'guardian', label: 'Guardian' }]} />
                <Field label="Mobile number" required type="tel" maxLength={10} value={form.mobile} onChange={set('mobile')} />
                <Field label="Email" type="email" value={form.email} onChange={set('email')} />
                <Field label="Previous school" full value={form.previousSchool} onChange={set('previousSchool')} />
                <Field label="Address" full value={form.address} onChange={set('address')} />
              </div>
              {/* Bots fill this in; people never see it */}
              <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={e => set('website')(e.target.value)} style={{ position: 'absolute', left: -9999 }} />
              <p style={{ fontSize: '0.92rem', color: 'var(--gray-500)' }}>By sending this form you allow the school to use these details for the admission. <Link to="/privacy" target="_blank" style={{ textDecoration: 'underline' }}>Privacy Policy</Link></p>
              <button className="btn btn-primary btn-lg w-full" style={{ justifyContent: 'center' }} disabled={saving}>{saving ? 'Sending...' : 'Send Application'}</button>
            </form>
          )}
        </>}
      </div>
    </div>
  );
}
