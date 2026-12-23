import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { authAPI } from '../../api';
import AuthShell from '../../components/common/AuthShell';
import toast from 'react-hot-toast';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email) return toast.error('Email is required');
    setLoading(true);
    try {
      await authAPI.forgotPassword({ email });
      setSent(true);
      
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send reset email');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Forgot password" text={sent ? '' : 'Enter your login email to get a reset link.'}>
      {sent ? <>
        <p style={{ marginBottom: 20 }}>If <strong>{email}</strong> is registered, a reset link is on its way. It works for 30 minutes. Students and parents without an email can ask the school office for a new password.</p>
        <Link to="/login" className="btn btn-primary btn-lg w-full">Back to Login</Link>
      </> : (
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="email">Email</label>
            <input id="email" className="form-input" type="email" value={email} onChange={e => setEmail(e.target.value)} required />
          </div>
          <button type="submit" className="btn btn-primary btn-lg w-full" disabled={loading}>{loading ? 'Sending...' : 'Send Reset Link'}</button>
          <p className="auth-link"><Link to="/login">Back to Login</Link></p>
        </form>
      )}
    </AuthShell>
  );
}
