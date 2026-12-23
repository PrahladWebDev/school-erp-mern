import React, { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, Link } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import toast from 'react-hot-toast';
import { loginUser, clearError } from '../../store/slices/authSlice';
import AuthShell from '../../components/common/AuthShell';
import DemoLogins from '../../components/common/DemoLogins';
import { homePath } from '../../utils/roles';

// The demo list shows only when REACT_APP_SHOW_DEMO=true. Before a real school
// uses this site, remove that line from .env.production and set SEED_DEMO=false
// in backend/.env.
const SHOW_DEMO = process.env.REACT_APP_SHOW_DEMO === 'true';

export default function LoginPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { loading, error, isAuthenticated, user } = useSelector(s => s.auth);
  const [form, setForm] = useState({ email: '', password: '' });
  const [show, setShow] = useState(false);

  useEffect(() => { if (isAuthenticated && user) navigate(homePath(user.role), { replace: true }); }, [isAuthenticated, user, navigate]);
  useEffect(() => { if (error) { toast.error(error); dispatch(clearError()); } }, [error, dispatch]);

  // Fill the form so the visitor sees what is used, then log in
  const demoLogin = ({ email, password }) => {
    setForm({ email, password });
    dispatch(loginUser({ email, password }));
  };
  const submit = (e) => {
    e.preventDefault();
    if (!form.email || !form.password) return toast.error('Email and password are required');
    dispatch(loginUser(form));
  };

  return (
    <AuthShell title="Log in to your school" text="Use the email and password your school gave you." side={SHOW_DEMO && <DemoLogins disabled={loading} onPick={demoLogin} />}>
      <form onSubmit={submit}>
        <div className="form-group">
          <label className="form-label" htmlFor="email">Email</label>
          <input id="email" className="form-input" type="email" value={form.email} autoComplete="email" required onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="password">Password</label>
          <div className="pw-field">
            <input id="password" className="form-input" type={show ? 'text' : 'password'} value={form.password} autoComplete="current-password" required onChange={e => setForm(f => ({ ...f, password: e.target.value }))} />
            <button type="button" onClick={() => setShow(v => !v)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={19} /> : <Eye size={19} />}</button>
          </div>
        </div>
        <button type="submit" className="btn btn-primary btn-lg w-full" disabled={loading}>{loading ? 'Logging in...' : 'Log in'}</button>
        <p className="auth-link"><Link to="/forgot-password">Forgot password?</Link></p>
      </form>
    </AuthShell>
  );
}
