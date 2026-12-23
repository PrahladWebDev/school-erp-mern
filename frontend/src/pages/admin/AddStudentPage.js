import React, { useEffect, useRef, useState } from 'react';
import { Icon, withIcon } from '../../components/common/Icon';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { studentAPI, classAPI, enquiryAPI, media } from '../../api';
import { Card, PageLoader } from '../../components/common';
import { CredentialsModal } from '../../components/common/forms';
import { todayStr, dateInput, errMsg } from '../../utils/helpers';
import toast from 'react-hot-toast';

// Admission form. With an :id in the address it edits that student instead.
export default function AddStudentPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const enquiryId = searchParams.get('enquiry');
  const [loading, setLoading] = useState(!!(id || enquiryId));
  const { school, user } = useSelector(s => s.auth);
  // The receptionist admits students but cannot open the student page
  const after = (studentId) => (user?.role === 'school_admin' ? `/admin/students/${studentId}` : '/admin/admissions');
  const [classes, setClasses] = useState([]);
  const [saving, setSaving] = useState(false);
  const [credsModal, setCredsModal] = useState(null);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const photoRef = useRef();
  const [form, setForm] = useState({
    firstName:'', lastName:'', gender:'', dateOfBirth:'', bloodGroup:'Unknown',
    aadharNumber:'', mobileNumber:'', email:'',
    class:'', section:'', academicYear: '', rollNumber:'',
    category:'General', religion:'', admissionDate: todayStr(), caste:'', motherTongue:'', admissionNumber:'',
    previousSchool:{ name:'', class:'' },
    guardians:[{ relation:'father', name:'', mobile:'', email:'', occupation:'' }],
    address:{ current:{ line1:'', village:'', taluka:'', district:'', state:'', pincode:'' }, sameAsCurrent:true },
    emergencyContact:{ name:'', relation:'', mobile:'' },
  });

  const year = school?.currentAcademicYear;
  useEffect(() => {
    if (!year) return;
    if (!id) {
      setForm(f => ({ ...f, academicYear: year }));
      classAPI.getAll({ academicYear: year }).then(r => setClasses(r.data.data.classes || [])).catch(() => toast.error('Failed to load classes'));
      return;
    }
    studentAPI.getById(id).then(async ({ data }) => {
      const s = data.data.student;
      const { data: c } = await classAPI.getAll({ academicYear: s.academicYear });
      setClasses(c.data.classes || []);
      setPhotoPreview(s.photo?.url || null);
      setForm(f => {
        const next = { ...f };
        Object.keys(f).forEach(k => { if (typeof f[k] === 'string' && s[k] !== undefined && s[k] !== null) next[k] = s[k]; });
        return {
          ...next, class: s.class?._id || '', dateOfBirth: dateInput(s.dateOfBirth), admissionDate: dateInput(s.admissionDate),
          guardians: s.guardians?.length ? s.guardians.map(({ userId, ...g }) => g) : f.guardians,
          previousSchool: { ...f.previousSchool, ...s.previousSchool },
          emergencyContact: { ...f.emergencyContact, ...s.emergencyContact },
          address: { ...f.address, current: { ...f.address.current, ...s.address?.current } }
        };
      });
      setLoading(false);
    }).catch(err => { toast.error(errMsg(err, 'Failed to load student')); navigate('/admin/students'); });
  }, [year, id, navigate]);

  // Opened from an admission enquiry: copy its details in
  useEffect(() => {
    if (!enquiryId || id) return;
    enquiryAPI.getById(enquiryId).then(({ data }) => {
      const q = data.data.enquiry;
      const [firstName, ...rest] = q.studentName.trim().split(/\s+/);
      setForm(f => ({
        ...f, firstName, lastName: rest.join(' '), gender: q.gender || '', dateOfBirth: dateInput(q.dateOfBirth),
        previousSchool: { ...f.previousSchool, name: q.previousSchool || '' },
        guardians: [{ relation: q.relation || 'father', name: q.guardianName, mobile: q.mobile, email: q.email || '', occupation: '' }],
        address: { ...f.address, current: { ...f.address.current, line1: q.address || '' } }
      }));
    }).catch(() => toast.error('Failed to load the enquiry')).finally(() => setLoading(false));
  }, [enquiryId, id]);

  const set = (key, val) => setForm(f => ({ ...f, [key]: val }));
  const setGuardian = (idx, key, val) => setForm(f => {
    const g = [...f.guardians]; g[idx] = { ...g[idx], [key]: val }; return { ...f, guardians: g };
  });

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.firstName || !form.gender || !form.dateOfBirth || !form.class) {
      return toast.error('Please fill all required fields');
    }
    setSaving(true);
    try {
      // The server fills in the admission number when it is blank
      const { admissionNumber, ...rest } = form;
      const { data } = id
        ? await studentAPI.update(id, rest)
        : await studentAPI.create({ ...rest, ...(admissionNumber && { admissionNumber }), ...(enquiryId && { enquiryId }) });
      const { student, loginCredentials = [], warnings = [] } = data.data;

      if (photoFile) {
        try {
          const fd = new FormData();
          fd.append('photo', photoFile);
          await studentAPI.uploadPhoto(student._id, fd);
        } catch (photoErr) { warnings.push('Saved, but the photo upload failed. Edit the student to try again.'); }
      }

      toast.success(id ? 'Student updated' : `Student admitted! Admission No: ${student.admissionNumber}`);
      if (loginCredentials.length || warnings.length) setCredsModal({ creds: loginCredentials, warnings, studentId: student._id });
      else navigate(after(student._id));
    } catch (err) { toast.error(errMsg(err, 'Failed to save student')); }
    finally { setSaving(false); }
  };

  const field = (label, key, type='text', required=false, placeholder='') => (
    <div className="form-group">
      <label className="form-label">{label}{required && <span className="required"> *</span>}</label>
      <input className="form-input" type={type} placeholder={placeholder} required={required}
        value={form[key] || ''} onChange={e => set(key, e.target.value)} />
    </div>
  );

  if (loading) return <PageLoader />;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>{id ? 'Edit Student' : 'Admit New Student'}</h1></div>
        <button className="btn btn-ghost" onClick={() => navigate(-1)}>← Back</button>
      </div>

      <form onSubmit={handleSubmit}>
        <div style={{ display:'flex', flexDirection:'column', gap:20 }}>

          {/* Photo Upload */}
          <Card title="Student Photo">
            <div style={{ display:'flex', alignItems:'center', gap:20 }}>
              <div
                onClick={() => photoRef.current.click()}
                style={{
                  width:100, height:100, borderRadius:'50%', cursor:'pointer',
                  background:'var(--gray-100)', border:'2px dashed var(--gray-300)',
                  display:'flex', alignItems:'center', justifyContent:'center',
                  overflow:'hidden', flexShrink:0
                }}>
                {photoPreview
                  ? <img src={media(photoPreview)} alt="Preview" style={{ width:'100%', height:'100%', objectFit:'cover' }} />
                  : <span style={{ fontSize:32 }}><Icon e="📷" size={16} /></span>}
              </div>
              <div>
                <p style={{ fontWeight:600, marginBottom:4 }}>Upload Student Photo</p>
                <p style={{ fontSize: '0.92rem', color:'var(--gray-500)', marginBottom:8 }}>JPG, PNG or WebP. Large photos are made smaller for you.</p>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => photoRef.current.click()}>
                  {withIcon(photoPreview ? '🔄 Change Photo' : '📤 Choose Photo')}
                </button>
                {photoPreview && (
                  <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft:8, color:'var(--danger)' }}
                    onClick={() => { setPhotoFile(null); setPhotoPreview(null); photoRef.current.value = ''; }}>
                    <Icon e="✕" size={16} /> Remove
                  </button>
                )}
              </div>
              <input ref={photoRef} type="file" accept="image/jpeg,image/png,image/webp"
                style={{ display:'none' }} onChange={handlePhotoChange} />
            </div>
          </Card>
          <Card title="Personal Information">
            <div className="form-grid-3">
              {field('First Name','firstName','text',true,'Ramesh')}
              {field('Last Name','lastName','text',false,'Patil')}
              <div className="form-group">
                <label className="form-label">Gender <span className="required">*</span></label>
                <select className="form-select" required value={form.gender} onChange={e => set('gender',e.target.value)}>
                  <option value="">Select</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
              {field('Date of Birth','dateOfBirth','date',true)}
              <div className="form-group">
                <label className="form-label">Blood Group</label>
                <select className="form-select" value={form.bloodGroup} onChange={e => set('bloodGroup',e.target.value)}>
                  {['A+','A-','B+','B-','O+','O-','AB+','AB-','Unknown'].map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Category</label>
                <select className="form-select" value={form.category} onChange={e => set('category',e.target.value)}>
                  {['General','OBC','SC','ST','NT','Other'].map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {field('Aadhaar Number','aadharNumber','text',false,'12-digit number')}
              {field('Mobile Number','mobileNumber','tel',false,'Student mobile')}
              {field('Email','email','email',false,'student@email.com')}
              {field('Religion','religion')}
              {field('Mother Tongue','motherTongue')}
            </div>
          </Card>

          {/* Academic */}
          <Card title="Academic Details">
            <div className="form-grid-3">
              <div className="form-group">
                <label className="form-label">Class <span className="required">*</span></label>
                <select className="form-select" required value={form.class} onChange={e => setForm(f => ({ ...f, class: e.target.value, section: '' }))}>
                  <option value="">Select Class</option>
                  {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Section</label>
                <select className="form-select" value={form.section} onChange={e => set('section',e.target.value)}>
                  <option value="">Select Section</option>
                  {(classes.find(c => c._id === form.class)?.sections || []).map(s =>
                    <option key={s} value={s}>Section {s}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Academic Year</label>
                <input className="form-input" value={form.academicYear} readOnly title="Change the session in School Settings" />
              </div>
              {field('Roll Number','rollNumber','text',false,'Auto-assigned if empty')}
              {!id && field('Admission Number','admissionNumber','text',false,'Auto-generated if empty')}
              {field('Admission Date','admissionDate','date')}
              {[['name','Previous School'],['class','Previous Class']].map(([k,l]) => (
                <div key={k} className="form-group">
                  <label className="form-label">{l}</label>
                  <input className="form-input" value={form.previousSchool[k] || ''} onChange={e => set('previousSchool', { ...form.previousSchool, [k]: e.target.value })} />
                </div>
              ))}
            </div>
          </Card>

          {/* Guardian */}
          <Card title="Parent / Guardian Information">
            {form.guardians.map((g, i) => (
              <div key={i} style={{ padding:'12px 0', borderBottom: i < form.guardians.length-1 ? '1px dashed var(--gray-200)':'' }}>
                <div style={{ fontWeight:600, fontSize: '0.97rem', marginBottom:10, textTransform:'capitalize', color:'var(--primary)' }}>
                  {g.relation}
                </div>
                <div className="form-grid-3">
                  <div className="form-group">
                    <label className="form-label">Relation <span className="required">*</span></label>
                    <select className="form-select" value={g.relation} onChange={e => setGuardian(i,'relation',e.target.value)}>
                      <option value="father">Father</option>
                      <option value="mother">Mother</option>
                      <option value="guardian">Guardian</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Full Name <span className="required">*</span></label>
                    <input className="form-input" value={g.name} onChange={e => setGuardian(i,'name',e.target.value)} placeholder="Parent name" required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Mobile</label>
                    <input className="form-input" type="tel" value={g.mobile || ''} maxLength={10} onChange={e => setGuardian(i,'mobile',e.target.value)} placeholder="10-digit mobile" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Occupation</label>
                    <input className="form-input" value={g.occupation || ''} onChange={e => setGuardian(i,'occupation',e.target.value)} placeholder="Farmer / Teacher..." />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Email</label>
                    <input className="form-input" type="email" value={g.email || ''} onChange={e => setGuardian(i,'email',e.target.value)} placeholder="Used as the parent login" />
                  </div>
                  {form.guardians.length > 1 && (
                    <div className="form-group" style={{ alignSelf:'end' }}>
                      <button type="button" className="btn btn-ghost btn-sm" style={{ color:'var(--danger)' }}
                        onClick={() => setForm(f => ({ ...f, guardians: f.guardians.filter((_, j) => j !== i) }))}>Remove</button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            <button type="button" className="btn btn-ghost btn-sm mt-4"
              onClick={() => setForm(f => ({ ...f, guardians:[...f.guardians, { relation:'mother', name:'', mobile:'', occupation:'' }] }))}>
              + Add Guardian
            </button>
          </Card>

          {/* Address */}
          <Card title="Address">
            <div className="form-grid-3">
              {['line1','village','taluka','district','state','pincode'].map(k => (
                <div key={k} className="form-group">
                  <label className="form-label" style={{ textTransform:'capitalize' }}>{k.replace('line1','Address Line')}</label>
                  <input className="form-input"
                    value={form.address.current[k] || ''}
                    onChange={e => setForm(f => ({ ...f, address:{ ...f.address, current:{ ...f.address.current, [k]:e.target.value } } }))} />
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div style={{ display:'flex', gap:12, justifyContent:'flex-end', marginTop:24 }}>
          <button type="button" className="btn btn-ghost" onClick={() => navigate(-1)}>Cancel</button>
          <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
            {withIcon(saving ? 'Saving...' : id ? 'Save Changes' : '👨‍🎓 Admit Student')}
          </button>
        </div>
      </form>

      <CredentialsModal creds={credsModal?.creds} warnings={credsModal?.warnings} title={id ? 'Student updated' : '✅ Student admitted'}
        onClose={() => navigate(after(credsModal.studentId))} />
    </div>
  );
}
