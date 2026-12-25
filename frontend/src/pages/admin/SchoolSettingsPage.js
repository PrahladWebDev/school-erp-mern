import React, { useEffect, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { schoolAPI, authAPI, API_BASE, media } from '../../api';
import { Card, PageLoader } from '../../components/common';
import { Field } from '../../components/common/forms';
import PaymentSettingsCard from '../../components/common/PaymentSettingsCard';
import { nextYear } from '../../utils/helpers';
import { fetchMe } from '../../store/slices/authSlice';
import toast from 'react-hot-toast';

const thisSession = () => {
  const d = new Date();
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-${y + 1}`;
};

export default function SchoolSettingsPage() {
  const { school } = useSelector(s => s.auth);
  const dispatch = useDispatch();
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [deviceKey, setDeviceKey] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  useEffect(() => {
    schoolAPI.getMySchool()
      .then(r => {
        const s = r.data.data.school;
        setForm({
          name: s.name || '', shortName: s.shortName || '', type: s.type || 'primary',
          board: s.board || 'State Board', medium: s.medium || 'Hindi',
          phone: s.phone || '', email: s.email || '', website: s.website || '',
          currentAcademicYear: s.currentAcademicYear || '', academicStartMonth: String(s.academicStartMonth || 4),
          principalName: s.principalName || '', affiliationNumber: s.affiliationNumber || '', udiseCode: s.udiseCode || '',
          onlineAdmissionsOpen: s.onlineAdmissionsOpen ? 'yes' : 'no',
          lateAfter: s.lateAfter || '',
          libraryLoanDays: s.libraryLoanDays ?? 14, libraryFinePerDay: s.libraryFinePerDay ?? 2,
          'fee.dueDay': s.feeSettings?.dueDay ?? 10, 'fee.lateFeeType': s.feeSettings?.lateFeeType || 'none',
          'fee.lateFeeAmount': s.feeSettings?.lateFeeAmount ?? 0, 'fee.lateFeeMax': s.feeSettings?.lateFeeMax ?? 0, 'fee.graceDays': s.feeSettings?.graceDays ?? 0,
          primaryColor: s.primaryColor || '#1a56db',
          'address.line1': s.address?.line1 || '', 'address.village': s.address?.village || '',
          'address.district': s.address?.district || '', 'address.state': s.address?.state || '',
          'address.pincode': s.address?.pincode || '',
        });
      })
      .catch(() => toast.error('Failed to load settings'))
      .finally(() => setLoading(false));
  }, []);

  const set = (key, val) => setForm(f => ({ ...f, [key]: val }));

  const handleSave = async () => {
    if (form.currentAcademicYear !== school?.currentAcademicYear &&
      !window.confirm(`Switch the whole school from ${school?.currentAcademicYear} to ${form.currentAcademicYear}? Copy the classes and promote students as well.`)) return;
    setSaving(true);
    const payload = { ...form };
    payload.onlineAdmissionsOpen = form.onlineAdmissionsOpen === 'yes';
    payload.academicStartMonth = Number(form.academicStartMonth);
    payload.feeSettings = Object.fromEntries(['dueDay', 'lateFeeType', 'lateFeeAmount', 'lateFeeMax', 'graceDays']
      .map(k => [k, k === 'lateFeeType' ? form[`fee.${k}`] : Number(form[`fee.${k}`]) || (k === 'dueDay' ? 10 : 0)]));
    Object.keys(payload).filter(k => k.startsWith('fee.')).forEach(k => delete payload[k]);
    // Reconstruct nested address
    payload.address = {
      line1: form['address.line1'], village: form['address.village'],
      district: form['address.district'], state: form['address.state'], pincode: form['address.pincode']
    };
    ['address.line1', 'address.village', 'address.district', 'address.state', 'address.pincode'].forEach(k => delete payload[k]);
    try {
      await schoolAPI.updateSchool(payload);
      toast.success('Settings saved!');
      dispatch(fetchMe());
    } catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
    finally { setSaving(false); }
  };

  const handleChangePw = async () => {
    if (!pwForm.currentPassword || !pwForm.newPassword) return toast.error('Fill all fields');
    if (pwForm.newPassword !== pwForm.confirmPassword) return toast.error('Passwords do not match');
    setChangingPw(true);
    try {
      await authAPI.changePassword({ currentPassword: pwForm.currentPassword, newPassword: pwForm.newPassword });
      toast.success('Password changed!');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
    finally { setChangingPw(false); }
  };

  const uploadLogo = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const fd = new FormData(); fd.append('logo', file);
    setSaving(true);
    try { await schoolAPI.uploadLogo(fd); toast.success('Logo updated'); dispatch(fetchMe()); }
    catch (err) { toast.error(err.response?.data?.message || 'The logo could not be uploaded'); } finally { setSaving(false); }
  };

  const makeDeviceKey = async () => {
    if (!window.confirm('Create a new machine key? The old key stops working.')) return;
    try { setDeviceKey((await schoolAPI.createDeviceKey()).data.data.key); } catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
  };

  if (loading) return <PageLoader />;

  // A function call, not a <Component/>: a component made here is new on every
  // key press, which made each field lose focus after one letter
  const F = ({ label, k, type = 'text', options, col, hint, ...rest }) => (
    <Field key={k} label={label} type={type} options={options} full={!!col} hint={hint} value={form[k]} onChange={v => set(k, v)} {...rest} />
  );

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>School Settings</h1></div>
        <button className="btn btn-primary" onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</button>
      </div>

      <Card title="Basic Information">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
          {school?.logo?.url ? <img src={media(school.logo.url)} alt="School logo" style={{ width: 64, height: 64, borderRadius: 8, objectFit: 'contain', border: '1px solid var(--gray-200)' }} /> : null}
          <div><label className="btn btn-outline btn-sm">{school?.logo?.url ? 'Change logo' : 'Upload logo'}<input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={saving} onChange={uploadLogo} /></label>
            <div style={{ fontSize: '0.9rem', color: 'var(--gray-500)', marginTop: 4 }}>Printed on receipts, ID cards and report cards</div></div>
        </div>
        <div className="form-grid">
          {F({ label: 'School Name', k: 'name', col: '1/-1' })}
          {F({ label: 'Short Name', k: 'shortName' })}
          {F({ label: 'Type', k: 'type', options: [{value:'primary',label:'Primary'},{value:'secondary',label:'Secondary'},{value:'higher_secondary',label:'Higher Secondary'},{value:'coaching',label:'Coaching'},{value:'college',label:'College'},{value:'other',label:'Other'}] })}
          {F({ label: 'Board', k: 'board', options: ['CBSE','ICSE','State Board','IB','NIOS','Other'] })}
          {F({ label: 'Medium', k: 'medium' })}
          {F({ label: 'Phone', k: 'phone' })}
          {F({ label: 'Email', k: 'email', type: 'email' })}
          {F({ label: 'Website', k: 'website', col: '1/-1' })}
        </div>
      </Card>

      <Card title="Academic Session" className="mt-4">
        <div className="form-grid">
          {F({ label: 'Current academic year', k: 'currentAcademicYear', options: [...new Set([school?.currentAcademicYear, nextYear(school?.currentAcademicYear), form.currentAcademicYear, thisSession()])].filter(Boolean).sort(), hint: 'New admissions, fees and exams use this year' })}
          {F({ label: 'Session starts in', k: 'academicStartMonth', options: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m, i) => ({ value: String(i + 1), label: m })) })}
          {F({ label: 'Online admission form', k: 'onlineAdmissionsOpen', options: [{ value: 'no', label: 'Closed' }, { value: 'yes', label: 'Open' }], hint: `Link: ${window.location.origin}/apply/${school?.schoolCode}` })}
          {F({ label: 'Principal (printed on certificates)', k: 'principalName' })}
          {F({ label: 'Affiliation number', k: 'affiliationNumber' })}
          {F({ label: 'UDISE code', k: 'udiseCode' })}
        </div>
      </Card>

      <Card title="Fees & Library" className="mt-4">
        <div className="form-grid">
          {F({ label: 'Instalments fall due on day', k: 'fee.dueDay', type: 'number', min: 1, max: 28 })}
          {F({ label: 'Late fee', k: 'fee.lateFeeType', options: [{ value: 'none', label: 'No late fee' }, { value: 'flat', label: 'Fixed amount' }, { value: 'per_day', label: 'Amount per day' }] })}
          {form['fee.lateFeeType'] !== 'none' && F({ label: 'Late fee amount (₹)', k: 'fee.lateFeeAmount', type: 'number', min: 0 })}
          {form['fee.lateFeeType'] !== 'none' && F({ label: 'Grace days', k: 'fee.graceDays', type: 'number', min: 0 })}
          {form['fee.lateFeeType'] === 'per_day' && F({ label: 'Maximum late fee per instalment (₹)', k: 'fee.lateFeeMax', type: 'number', min: 0, hint: '0 = no limit' })}
          {F({ label: 'Library loan days', k: 'libraryLoanDays', type: 'number', min: 1 })}
          {F({ label: 'Library fine per day (₹)', k: 'libraryFinePerDay', type: 'number', min: 0 })}
        </div>
      </Card>

      <PaymentSettingsCard />

      <Card title="Attendance by Card or Machine" className="mt-4">
        <div className="form-grid">
          {F({ label: 'Mark late after', k: 'lateAfter', type: 'time', hint: 'Scans after this time count as late. Leave blank to turn off.' })}
        </div>
        <p style={{ fontSize: '0.95rem', color: 'var(--gray-500)' }}>To connect a biometric or RFID machine, give its vendor this address and key. The machine sends the admission number or employee ID as "code".</p>
        <code style={{ display: 'block', overflowWrap: 'anywhere', fontSize: '0.92rem' }}>POST {API_BASE}/public/devices/{school?.schoolCode}/attendance</code>
        {deviceKey && <div className="note note-warning mt-4"><span>Copy this key now. It is not shown again.</span><br /><code style={{ overflowWrap: 'anywhere' }}>x-device-key: {deviceKey}</code></div>}
        <button className="btn btn-outline mt-4" onClick={makeDeviceKey}>Create Machine Key</button>
      </Card>

      <Card title="Address" className="mt-4">
        <div className="form-grid">
          {F({ label: 'Address Line 1', k: 'address.line1', col: '1/-1' })}
          {F({ label: 'Village', k: 'address.village' })}
          {F({ label: 'District', k: 'address.district' })}
          {F({ label: 'State', k: 'address.state' })}
          {F({ label: 'Pincode', k: 'address.pincode' })}
        </div>
      </Card>

      <Card title="Change Password" className="mt-4">
        <div className="form-grid">
          <div className="form-group" style={{ gridColumn: '1/-1' }}><label className="form-label">Current Password</label>
            <input className="form-input" type="password" value={pwForm.currentPassword} onChange={e => setPwForm(f => ({ ...f, currentPassword: e.target.value }))} />
          </div>
          <div className="form-group"><label className="form-label">New Password</label>
            <input className="form-input" type="password" value={pwForm.newPassword} onChange={e => setPwForm(f => ({ ...f, newPassword: e.target.value }))} />
          </div>
          <div className="form-group"><label className="form-label">Confirm Password</label>
            <input className="form-input" type="password" value={pwForm.confirmPassword} onChange={e => setPwForm(f => ({ ...f, confirmPassword: e.target.value }))} />
          </div>
        </div>
        <button className="btn btn-primary mt-4" onClick={handleChangePw} disabled={changingPw}>{changingPw ? 'Changing...' : 'Change Password'}</button>
      </Card>
    </div>
  );
}
